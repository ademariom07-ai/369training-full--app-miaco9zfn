-- SQL 80, 81 e 82: pacotes do profissional, pacote do aluno, avaliação por aula e do mês, e pontos. Tudo é desfeito no final.
do $test$
declare pro uuid := gen_random_uuid(); stu uuid := gen_random_uuid(); other uuid := gen_random_uuid(); ap1 uuid; ap2 uuid; ap3 uuid; k1 uuid; k2 uuid; k3 uuid;
 r record; n integer; checks integer := 0; m date;
begin
  begin
    insert into auth.users(id, email, raw_user_meta_data) values (pro,'pro80@x.com','{"full_name":"Lais Trevizam"}'),(stu,'stu80@x.com','{"full_name":"Ana Lima"}'),(other,'o80@x.com','{"full_name":"Outro Aluno"}');
    update public.profiles set role = 'profissional', approved = true where id = pro;
    update wellness_private.app_settings set value = '2020-01-01T00:00:00Z' where key = 'planos_lancamento';
    insert into wellness_private.plan_choices(user_id, tier) values (pro, 'basico'), (stu, 'basico');
    insert into public.student_professional_links(student_id, professional_id, state, accepted_at, requested_at) values (stu, pro, 'active', now() - interval '20 days', now() - interval '20 days');
    m := wellness_private.month_sp();
    -- Aula 1 concluída (ontem ou há pouco, dentro do mês), aula 2 confirmada que já passou, aula 3 no futuro.
    insert into public.appointments(professional_id, student_id, service_name, mode, starts_at, ends_at, price_cents, deposit_percent, deposit_cents, status, origin)
     values (pro, stu, 'Aula individual', 'presencial', greatest(now() - interval '2 hours', m::timestamp at time zone 'America/Sao_Paulo' + interval '1 minute'), now() - interval '1 hour', 0, 0, 0, 'concluido', 'aluno') returning id into ap1;
    insert into public.appointments(professional_id, student_id, service_name, mode, starts_at, ends_at, price_cents, deposit_percent, deposit_cents, status, origin)
     values (pro, stu, 'Aula online', 'online', now() - interval '3 hours', now() - interval '2 hours', 0, 0, 0, 'confirmado', 'aluno') returning id into ap2;
    insert into public.appointments(professional_id, student_id, service_name, mode, starts_at, ends_at, price_cents, deposit_percent, deposit_cents, status, origin)
     values (pro, stu, 'Aula futura', 'presencial', now() + interval '1 day', now() + interval '1 day 1 hour', 0, 0, 0, 'confirmado', 'aluno') returning id into ap3;

    set local role authenticated;
    -- Profissional define o pacote; aluno de outro profissional não.
    perform set_config('request.jwt.claims', json_build_object('sub', pro, 'role','authenticated','is_anonymous',false)::text, true);
    -- O profissional cria os próprios pacotes (nome, tipo, preço, aulas por mês).
    k1 := public.save_pro_package(null, 'Semipresencial Plus', 'semipresencial', 39000, 8, 'Terças presenciais e treino pelo app', true);
    k2 := public.save_pro_package(null, 'Só planilha', 'offline', 9900, 12, null, true);
    k3 := public.save_pro_package(null, 'Antigo', 'online', null, null, null, false);
    if (select sessions_month from public.list_my_packages() where package_id = k2) is not null then raise exception 'offline sessions'; end if; checks := checks + 1;
    begin perform public.save_pro_package(null, 'X', 'online', 1000, null, null, true); raise exception 'nome curto';
    exception when invalid_parameter_value then checks := checks + 1; end;
    begin perform public.save_pro_package(null, 'Híbrido', 'hibrido', 1000, null, null, true); raise exception 'tipo inválido';
    exception when invalid_parameter_value then checks := checks + 1; end;
    -- Escolhe o pacote para o aluno e liga a mensalidade com o preço; aluno de outro profissional não.
    perform public.assign_coaching_package(stu, k1, 'Terças às 7h', 10);
    if (select amount_cents from public.pro_coaching_fees() where student_id = stu) <> 39000 then raise exception 'fee'; end if; checks := checks + 1;
    begin perform public.assign_coaching_package(other, k1, null, null); raise exception 'pacote de quem não é aluno';
    exception when insufficient_privilege then checks := checks + 1; end;
    select * into r from public.coaching_package(stu);
    if r.modality <> 'semipresencial' or r.package_name <> 'Semipresencial Plus' or r.price_cents <> 39000 or r.note <> 'Terças às 7h' or r.sessions_month <> 8 or r.sessions_done <> 1 or r.sessions_reviewed <> 0 or not r.month_review_open then raise exception 'pro view %', r; end if; checks := checks + 1;

    -- Aluno vê o pacote e as avaliações pendentes (as duas aulas que já passaram; a futura não).
    perform set_config('request.jwt.claims', json_build_object('sub', stu, 'role','authenticated','is_anonymous',false)::text, true);
    select * into r from public.coaching_package(null);
    if r.professional_id <> pro or r.professional_name <> 'Lais Trevizam' or r.modality <> 'semipresencial' then raise exception 'student view %', r; end if; checks := checks + 1;
    -- Vitrine: o aluno vê só os pacotes ativos.
    if (select count(*) from public.pro_packages_of(pro)) <> 2 or exists (select 1 from public.pro_packages_of(pro) where package_id = k3) then raise exception 'vitrine'; end if; checks := checks + 1;
    begin perform public.save_pro_package(null, 'Do aluno', 'online', 1000, null, null, true); raise exception 'aluno cria pacote';
    exception when insufficient_privilege then checks := checks + 1; end;
    if (select count(*) from public.my_pending_reviews() where kind = 'aula') <> 2 or exists (select 1 from public.my_pending_reviews() where ref = ap3) then raise exception 'pending'; end if; checks := checks + 1;
    begin perform public.review_session(ap3, true, 5, null); raise exception 'aula futura';
    exception when insufficient_privilege then checks := checks + 1; end;
    begin perform public.review_session(ap1, true, 7, null); raise exception 'nota 7';
    exception when invalid_parameter_value then checks := checks + 1; end;
    perform public.review_session(ap1, true, 5, 'Aula ótima');
    begin perform public.review_session(ap1, true, 4, null); raise exception 'duas vezes';
    exception when invalid_parameter_value then checks := checks + 1; end;
    perform public.review_session(ap2, false, null, 'Ela não apareceu');
    if exists (select 1 from public.my_pending_reviews() where kind = 'aula') then raise exception 'still pending'; end if; checks := checks + 1;
    -- Avaliação do mês (pacote semipresencial): uma vez só.
    perform public.review_coaching_month(pro, 4, null);
    begin perform public.review_coaching_month(pro, 5, null); raise exception 'mês duas vezes';
    exception when invalid_parameter_value then checks := checks + 1; end;
    if (select month_review_open from public.coaching_package(null)) then raise exception 'month still open'; end if; checks := checks + 1;
    begin perform 1 from public.session_reviews; raise exception 'table open';
    exception when insufficient_privilege then checks := checks + 1; end;
    -- Outro aluno não avalia a aula da Ana nem o mês da Lais.
    perform set_config('request.jwt.claims', json_build_object('sub', other, 'role','authenticated','is_anonymous',false)::text, true);
    begin perform public.review_coaching_month(pro, 5, null); raise exception 'outro aluno mês';
    exception when insufficient_privilege then checks := checks + 1; end;
    reset role;

    -- As notas entram na nota pública (2 avaliações: aula 5 e mês 4); "não aconteceu" não entra.
    if (select count(*) from public.reviews v where v.reviewee_id = pro) <> 2 then raise exception 'reviews'; end if; checks := checks + 1;
    if (select happened from public.session_reviews where appointment_id = ap2) or (select rating from public.session_reviews where appointment_id = ap2) is not null then raise exception 'nao aconteceu'; end if; checks := checks + 1;
    -- Pontos: profissional = aula concluída e avaliada (1) + mês (1) = 2; a aula 2 não conta (não concluída e "não aconteceu").
    select * into r from wellness_private.points_of(pro, m);
    if r.services <> 2 then raise exception 'pro points %', r; end if; checks := checks + 1;
    select * into r from wellness_private.points_of(stu, m);
    if r.services <> 2 then raise exception 'student points %', r; end if; checks := checks + 1;
    -- Pacote offline não guarda aulas por mês; tirar o pacote apaga.
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', pro, 'role','authenticated','is_anonymous',false)::text, true);
    -- SQL 82: painel do profissional.
    select * into r from public.pro_coaching_overview() where student_id = stu;
    if r.package_name <> 'Semipresencial Plus' or r.sessions_done <> 1 or r.sessions_reviewed <> 1 or r.to_close <> 1 or r.missed_reported <> 1
     or r.awaiting_review <> 0 or r.month_rating <> 4 or r.month_review_due or r.last_rating <> 5 then raise exception 'overview %', r; end if; checks := checks + 1;
    select * into r from public.pro_sessions_to_close();
    if r.appointment_id <> ap2 or r.status <> 'confirmado' or r.review_happened or r.review_comment <> 'Ela não apareceu' or (select count(*) from public.pro_sessions_to_close()) <> 1 then raise exception 'to close %', r; end if; checks := checks + 1;
    -- Editar o pacote atualiza quem está nele; tirar o pacote apaga.
    perform public.save_pro_package(k1, 'Semipresencial Plus', 'online', 41000, 4, null, true);
    select * into r from public.coaching_package(stu);
    if r.modality <> 'online' or r.sessions_month <> 4 or r.price_cents <> 41000 then raise exception 'sync %', r; end if; checks := checks + 1;
    perform public.assign_coaching_package(stu, null, null, null);
    if (select modality from public.coaching_package(stu)) is not null then raise exception 'delete'; end if; checks := checks + 1;
    perform set_config('request.jwt.claims', json_build_object('sub', stu, 'role','authenticated','is_anonymous',false)::text, true);
    begin perform 1 from public.pro_coaching_overview(); raise exception 'aluno vê painel';
    exception when insufficient_privilege then checks := checks + 1; end;
    reset role;

    if checks <> 27 then raise exception 'unexpected check count %', checks; end if;
    raise sqlstate 'W3690' using message = '27 package/review checks passed; rolling back fixtures';
  exception when sqlstate 'W3690' then null;
  end;
end $test$;
