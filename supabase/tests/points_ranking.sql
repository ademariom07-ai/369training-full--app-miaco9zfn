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
    -- SQL 80: a aula só vale ponto com a avaliação do aluno (session_reviews). Ana avaliou a mais recente.
    insert into public.session_reviews(appointment_id, student_id, professional_id, happened, rating)
     select a.id, a1, p1, true, 5 from public.appointments a where a.student_id = a1 and a.status = 'concluido' order by a.starts_at desc limit 1;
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
    -- Fórmula GAISER: plano × serviços × max(1, indicações) + nota (5 sem avaliação) + meses de casa + 1.
    select * into r from wellness_private.points_of(p1, m);
    if r.services <> 1 or r.referrals <> 2 or r.rating <> 5 or r.months <> 4 or r.points <> 1 * 1 * 2 + 5 + 4 then raise exception 'p1 %', r; end if; checks := checks + 1;
    select * into r from wellness_private.points_of(p2, m);
    if r.tier <> 'pro_parceiro' or r.services <> 150 or r.rating <> 5 or r.points <> 2 * 150 + 5 + r.months then raise exception 'p2 %', r; end if; checks := checks + 1;
    select * into r from wellness_private.points_of(a1, m);
    if r.tier <> 'basico' or r.services <> 1 or r.points <> 1 * 1 + 5 + r.months then raise exception 'a1 %', r; end if; checks := checks + 1;
    select * into r from wellness_private.points_of(a2, m);
    if r.tier <> 'pro' or r.services <> 20 or r.points <> 2 * 20 + 5 + r.months then raise exception 'a2 %', r; end if; checks := checks + 1;
    select * into r from wellness_private.points_of(n1, m);
    if r.services <> 0 or r.months <> 1 or r.points <> 6 then raise exception 'novo começa com 6 %', r; end if; checks := checks + 1;
    -- Teto de indicações: com teto 1, a Paula multiplica por 1.
    update wellness_private.app_settings set value = '1' where key = 'pontos_teto_indicacoes';
    if (select points from wellness_private.points_of(p1, m)) <> 1 + 5 + 4 then raise exception 'teto'; end if; checks := checks + 1;
    update wellness_private.app_settings set value = '0' where key = 'pontos_teto_indicacoes';
    -- Divisão do exemplo GAISER: R$ 10.000, 100 pessoas → 1º R$ 727,27, 20º R$ 72,73, 21º R$ 45,45, 100º R$ 4,55; total exato.
    if (select sum(cents) from wellness_private.cashback_split(1000000, 100)) <> 1000000
     or (select cents from wellness_private.cashback_split(1000000, 100) where place = 1) not between 72720 and 72735
     or (select cents from wellness_private.cashback_split(1000000, 100) where place = 20) <> 7273
     or (select cents from wellness_private.cashback_split(1000000, 100) where place = 21) <> 4545
     or (select cents from wellness_private.cashback_split(1000000, 100) where place = 100) <> 455
     or (select count(*) from wellness_private.cashback_split(1000000, 100) where grp = 'topo') <> 20
     or (select cents from wellness_private.cashback_split(500, 1)) <> 500 then raise exception 'split'; end if; checks := checks + 1;
    -- Meus pontos e ranking único (nome curto). Receita do mês: R$ 20 da Bia; 10% = R$ 2,00 de cashback estimado; 7 pessoas: 1 no topo (R$ 1,60), 6 no resto (R$ 0,40).
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role','authenticated','is_anonymous',false)::text, true);
    select * into r from public.my_points() where not closed;
    if r.place <> 2 or r.audience <> 'aluno' or r.participants <> 7 or r.cashback_status <> 'estimado' or r.grp <> 'rede' or r.cashback_cents <> 12 then raise exception 'my points %', r; end if; checks := checks + 1;
    select * into r from public.points_ranking(null) limit 1;
    -- SQL 78: os outros aparecem sem nome (nº de inscrição + iniciais); o próprio nome aparece.
    if r.me or r.name is not null or r.initials <> 'R.F.' or r.member_no is null or r.my_pro or r.place <> 1 or r.cashback_cents <> 160 then raise exception 'ranking %', r; end if; checks := checks + 1;
    if (select name from public.points_ranking(null) where me) <> 'Bia S.' or (select count(*) from public.points_ranking(null) where name is not null) <> 1
     or public.my_member_no() <> (select member_no from public.points_ranking(null) where me) then raise exception 'ranking me'; end if; checks := checks + 1;
    -- Aluna vinculada vê o nome da sua profissional (e só ele, além do dela).
    perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role','authenticated','is_anonymous',false)::text, true);
    if (select name from public.points_ranking(null) where my_pro) <> 'Paula P.' or (select count(*) from public.points_ranking(null) where name is not null) <> 2
     or (select name from public.points_ranking(null) where me) <> 'Ana L.' then raise exception 'ranking pro'; end if; checks := checks + 1;
    -- SQL 79: a profissional vê o nome da aluna dela (marcada como aluna), não o dos outros.
    perform set_config('request.jwt.claims', json_build_object('sub', p1, 'role','authenticated','is_anonymous',false)::text, true);
    if (select name from public.points_ranking(null) where my_student) <> 'Ana L.' or (select count(*) from public.points_ranking(null) where name is not null) <> 2
     or (select name from public.points_ranking(null) where me) <> 'Paula P.' or exists (select 1 from public.points_ranking(null) where my_pro) then raise exception 'ranking alunos'; end if; checks := checks + 1;
    perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role','authenticated','is_anonymous',false)::text, true);
    if (select sum(cashback_cents) from public.points_ranking(null)) <> 200 then raise exception 'ranking total'; end if; checks := checks + 1;
    begin perform public.admin_points(null); raise exception 'student admin';
    exception when insufficient_privilege then checks := checks + 1; end;
    begin perform public.admin_set_cashback_total(m, 1); raise exception 'student total';
    exception when insufficient_privilege then checks := checks + 1; end;
    begin perform 1 from public.points_history; raise exception 'table open';
    exception when insufficient_privilege then checks := checks + 1; end;
    -- Admin vê a rede inteira, fecha meses passados (uma vez só), ajusta o total e confirma.
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role','authenticated','is_anonymous',false)::text, true);
    select * into r from public.admin_points(null) limit 1;
    if r.user_id <> p2 or r.place <> 1 or r.name <> 'Rui Fixo' or r.audience <> 'parceiro' then raise exception 'admin %', r; end if; checks := checks + 1;
    begin perform public.admin_close_points(m); raise exception 'close current';
    exception when invalid_parameter_value then checks := checks + 1; end;
    n := public.admin_close_points((m - interval '1 month')::date);
    if n <> 7 or public.admin_close_points((m - interval '1 month')::date) <> 0 then raise exception 'close %', n; end if; checks := checks + 1;
    select * into r from public.admin_cashback_months() limit 1;
    if r.month <> (m - interval '1 month')::date or r.status <> 'previa' or r.total_cents <> 0 or r.people <> 7 then raise exception 'months %', r; end if; checks := checks + 1;
    perform public.admin_set_cashback_total((m - interval '1 month')::date, 100000);
    if (select sum(cashback_cents) from public.admin_points((m - interval '1 month')::date)) <> 100000
     or (select user_id from public.admin_points((m - interval '1 month')::date) where place = 1) <> p2 then raise exception 'total'; end if; checks := checks + 1;
    if public.admin_confirm_cashback((m - interval '1 month')::date) < 1 then raise exception 'confirm'; end if;
    begin perform public.admin_set_cashback_total((m - interval '1 month')::date, 5); raise exception 'changed after confirm';
    exception when invalid_parameter_value then checks := checks + 1; end;
    begin perform public.admin_recalculate_points((m - interval '1 month')::date); raise exception 'recalc confirmed';
    exception when invalid_parameter_value then checks := checks + 1; end;
    perform set_config('request.jwt.claims', json_build_object('sub', p2, 'role','authenticated','is_anonymous',false)::text, true);
    select * into r from public.my_points() where closed;
    if r.place <> 1 or r.cashback_status <> 'confirmado' or r.cashback_cents < 10000 then raise exception 'my history %', r; end if; checks := checks + 1;
    reset role;
    if checks <> 28 then raise exception 'unexpected check count %', checks; end if;
    raise sqlstate 'W3690' using message = '28 points checks passed; rolling back fixtures';
  exception when sqlstate 'W3690' then null;
  end;
end $test$;
