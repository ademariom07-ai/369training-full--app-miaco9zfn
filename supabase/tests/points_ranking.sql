-- Pontos mensais, ranking e indicações. Tudo é desfeito no final.
do $test$
declare p1 uuid := gen_random_uuid(); p2 uuid := gen_random_uuid(); a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); a3 uuid := gen_random_uuid();
 n1 uuid := gen_random_uuid(); n2 uuid := gen_random_uuid(); adm uuid := gen_random_uuid();
 r record; code text; n integer; checks integer := 0; m date;
begin
  begin
    insert into auth.users(id, email, raw_user_meta_data) values (p1,'p1@x.com','{"full_name":"Paula Personal"}'),(p2,'p2@x.com','{"full_name":"Rui Fixo"}'),
     (a1,'a1@x.com','{"full_name":"Ana Lima"}'),(a2,'a2@x.com','{"full_name":"Bia Souza"}'),(a3,'a3@x.com','{"full_name":"Caio"}'),
     (n1,'n1@x.com','{"full_name":"Novo Um"}'),(n2,'n2@x.com','{"full_name":"Novo Dois"}'),(adm,'adm@x.com','{"full_name":"Adm"}');
    update public.profiles set role = 'profissional', approved = true where id in (p1, p2);
    update public.profiles set role = 'admin' where id = adm;
    update public.profiles set created_at = now() - interval '100 days' where id in (p1, p2, a1, a2, a3);
    update wellness_private.app_settings set value = '2020-01-01T00:00:00Z' where key = 'planos_lancamento';
    m := wellness_private.month_sp();
    -- Paula: Básico (coef. 1). Rui: Pro Parceiro (150 serviços fixos, coef. 2). Ana vinculada à Paula. Bia pagou R$ 20 no Pro. Caio no grátis.
    insert into wellness_private.plan_choices(user_id, tier) values (p1, 'basico');
    insert into public.platform_orders(user_id, kind, audience, tier, period, amount_cents, provider, status, starts_at, ends_at, paid_at)
     values (p2, 'plano', 'parceiro', 'pro_parceiro', 'cortesia', 0, 'admin', 'pago', now() - interval '1 day', now() + interval '30 days', now()),
            (a2, 'plano', 'aluno', 'pro', 'mensal', 2000, 'mercadopago', 'pago', now() - interval '1 minute', now() + interval '30 days', now());
    insert into public.student_professional_links(student_id, professional_id, state, accepted_at, requested_at) values (a1, p1, 'active', now() - interval '20 days', now() - interval '20 days');
    -- Duas aulas concluídas da Ana com a Paula; ela avaliou depois da primeira (nota 5).
    insert into public.appointments(professional_id, student_id, service_name, mode, starts_at, ends_at, price_cents, deposit_percent, deposit_cents, status, origin)
     values (p1, a1, 'Treino', 'presencial', now() - interval '2 minutes', now() - interval '1 minute', 0, 0, 0, 'concluido', 'aluno'),
            (p1, a1, 'Treino', 'presencial', now() - interval '3 minutes', now() - interval '2 minutes', 0, 0, 0, 'concluido', 'aluno'),
            (p1, a1, 'Treino', 'presencial', now() - interval '4 minutes', now() - interval '3 minutes', 0, 0, 0, 'cancelado', 'aluno');
    insert into public.reviews(reviewer_id, reviewee_id, direction, rating, created_at) values (a1, p1, 'aluno_profissional', 5, now() - interval '150 seconds');
    -- Indicações: dois novos entram pelo código da Paula.
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', p1, 'role','authenticated','is_anonymous',false)::text, true);
    select * into r from public.my_referral();
    code := r.code;
    if code !~ '^[A-Z0-9]{7}$' or r.total <> 0 or (select my_referral.code from public.my_referral()) <> code then raise exception 'code %', r; end if; checks := checks + 1;
    if public.claim_referral(code) then raise exception 'self claim'; end if; checks := checks + 1;
    perform set_config('request.jwt.claims', json_build_object('sub', n1, 'role','authenticated','is_anonymous',false)::text, true);
    if not public.claim_referral(lower(code)) or public.claim_referral(code) then raise exception 'claim n1'; end if; checks := checks + 1;
    perform set_config('request.jwt.claims', json_build_object('sub', n2, 'role','authenticated','is_anonymous',false)::text, true);
    perform public.claim_referral(code);
    perform set_config('request.jwt.claims', json_build_object('sub', a3, 'role','authenticated','is_anonymous',false)::text, true);
    if public.claim_referral(code) then raise exception 'old account claimed'; end if; checks := checks + 1;
    reset role;
    -- Paula: 1 serviço (só a aula avaliada) × (2/9 + 1) + nota 5 + meses.
    select * into r from wellness_private.points_of(p1, m);
    if r.services <> 1 or r.referrals <> 2 or r.rating <> 5 or r.months < 3 or abs(r.points - round(1 * 1 * (2 / 9.0 + 1) + 5 + r.months, 2)) > 0.01 then raise exception 'p1 %', r; end if; checks := checks + 1;
    select * into r from wellness_private.points_of(p2, m);
    if r.tier <> 'pro_parceiro' or r.services <> 150 or r.points <> 2 * 150 + r.months then raise exception 'p2 %', r; end if; checks := checks + 1;
    select * into r from wellness_private.points_of(a1, m);
    if r.tier <> 'basico' or r.services <> 2 or r.points <> 1 * 2 + r.months then raise exception 'a1 %', r; end if; checks := checks + 1;
    select * into r from wellness_private.points_of(a2, m);
    if r.tier <> 'pro' or r.services <> 20 or r.points <> 2 * 20 + r.months then raise exception 'a2 %', r; end if; checks := checks + 1;
    select * into r from wellness_private.points_of(a3, m);
    if r.tier <> 'gratis' or r.points <> r.months then raise exception 'a3 %', r; end if; checks := checks + 1;
    -- Meus pontos e ranking (nome curto).
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role','authenticated','is_anonymous',false)::text, true);
    select * into r from public.my_points() where not closed;
    if r.place <> 1 or r.audience <> 'aluno' or r.participants < 3 then raise exception 'my points %', r; end if; checks := checks + 1;
    select * into r from public.points_ranking('aluno', null) limit 1;
    if not r.me or r.name <> 'Bia S.' or r.place <> 1 then raise exception 'ranking %', r; end if; checks := checks + 1;
    begin perform public.admin_points('aluno', null); raise exception 'student admin';
    exception when insufficient_privilege then checks := checks + 1; end;
    begin perform 1 from public.points_history; raise exception 'table open';
    exception when insufficient_privilege then checks := checks + 1; end;
    -- Admin vê os componentes e fecha meses passados (uma vez só).
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role','authenticated','is_anonymous',false)::text, true);
    select * into r from public.admin_points('parceiro', null) limit 1;
    if r.user_id <> p2 or r.place <> 1 or r.name <> 'Rui Fixo' then raise exception 'admin %', r; end if; checks := checks + 1;
    begin perform public.admin_close_points(m); raise exception 'close current';
    exception when invalid_parameter_value then checks := checks + 1; end;
    n := public.admin_close_points((m - interval '1 month')::date);
    if n < 7 or public.admin_close_points((m - interval '1 month')::date) <> 0 then raise exception 'close %', n; end if; checks := checks + 1;
    -- No mês passado ninguém tinha serviço; o Rui (Pro Parceiro) segue com os 150 fixos e fica em 1º.
    if (select place from public.points_ranking('parceiro', (m - interval '1 month')::date) where name = 'Rui F.') <> 1 then raise exception 'history rank'; end if; checks := checks + 1;
    perform set_config('request.jwt.claims', json_build_object('sub', p2, 'role','authenticated','is_anonymous',false)::text, true);
    if (select count(*) from public.my_points() where closed and place = 1) <> 1 then raise exception 'my history'; end if; checks := checks + 1;
    reset role;
    if checks <> 18 then raise exception 'unexpected check count %', checks; end if;
    raise sqlstate 'W3690' using message = '18 points checks passed; rolling back fixtures';
  exception when sqlstate 'W3690' then null;
  end;
end $test$;
