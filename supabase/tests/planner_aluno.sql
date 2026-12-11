-- SQL 77: planner do aluno (calendário, compromissos, feito, lembretes). Tudo é desfeito no final.
do $test$
declare st uuid := gen_random_uuid(); ot uuid := gen_random_uuid(); pr uuid := gen_random_uuid(); checks integer := 0; r record; n integer;
 today date := wellness_private.today_sp(); e1 uuid; e2 uuid; ap uuid := gen_random_uuid(); plan uuid := gen_random_uuid();
 soon text := to_char((now() at time zone 'America/Sao_Paulo') + interval '30 minutes', 'HH24:MI');
 dows text[] := array['dom','seg','ter','qua','qui','sex','sab'];
begin
  begin
    insert into auth.users(id, raw_user_meta_data) values (st,'{"full_name":"Sara"}'),(ot,'{"full_name":"Outro"}'),(pr,'{"full_name":"Pedro Personal"}');
    update public.profiles set role='profissional', approved=true where id = pr;
    insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values (st, 'https://push.example/1', repeat('a', 60), repeat('b', 20));
    -- Atendimento daqui a 1h55 e treino publicado hoje (dia da semana de hoje).
    insert into public.appointments (id, professional_id, student_id, service_name, mode, starts_at, ends_at, price_cents, deposit_percent, deposit_cents, status, origin)
     values (ap, pr, st, 'Avaliação física', 'presencial', now() + interval '115 minutes', now() + interval '175 minutes', 10000, 0, 0, 'confirmado', 'aluno');
    insert into public.routine_plans (id, student_id, author_id, kind, source, status, title, structure, published_at)
     values (plan, st, pr, 'treino', 'profissional', 'publicado', 'Plano', jsonb_build_object('days', jsonb_build_array(jsonb_build_object('key', dows[extract(dow from today)::int + 1], 'name', 'Treino A', 'items', '[]'::jsonb))), now() - interval '1 day');

    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', st, 'role','authenticated','is_anonymous',false)::text, true);
    -- Compromisso de hoje daqui a 30 min com lembrete de 30 min; outro semanal sem horário.
    e1 := public.save_planner_event(null, 'Consulta médica', 'saude', today, soon, 60, 'Levar exames', 'nao', null, array[30, 120]);
    e2 := public.save_planner_event(null, 'Feira', 'alimentacao', today, null, null, null, 'semanal', today + 21, null);
    begin perform public.save_planner_event(null, 'Sem hora', 'pessoal', today, null, null, null, 'nao', null, array[30]); raise exception 'lembrete sem hora';
    exception when invalid_parameter_value then checks := checks + 1; end;
    begin perform public.save_planner_event(null, 'Ruim', 'pessoal', today, '10:00', null, null, 'nao', null, array[45]); raise exception 'lembrete inválido';
    exception when invalid_parameter_value then checks := checks + 1; end;
    begin perform public.save_planner_event(null, 'Ruim', 'pessoal', today, '25:00', null, null, 'nao', null, null); raise exception 'hora inválida';
    exception when invalid_parameter_value then checks := checks + 1; end;

    -- Hoje: compromisso, feira, atendimento e treino (4 itens, nenhum feito).
    select count(*) into n from public.my_planner(today, today) x where not x.done; if n <> 4 then raise exception 'hoje %', n; end if; checks := checks + 1;
    select * into r from public.my_planner(today, today) x where x.source = 'atendimento';
    if r.title <> 'Avaliação física' or r.detail not like 'Pedro Personal|confirmado|%' then raise exception 'atendimento %', r; end if; checks := checks + 1;
    if not exists (select 1 from public.my_planner(today, today) x where x.source = 'treino' and x.title = 'Treino A') then raise exception 'treino'; end if; checks := checks + 1;
    -- Semanal: aparece de 7 em 7 dias até o fim (4 vezes em 28 dias).
    select count(*) into n from public.my_planner(today, today + 28) x where x.ref = e2; if n <> 4 then raise exception 'semanal %', n; end if; checks := checks + 1;
    begin perform public.my_planner(today, today + 90); raise exception 'período grande';
    exception when invalid_parameter_value then checks := checks + 1; end;

    -- Feito: compromisso e atendimento diminuem a contagem; treino conta quando registrado.
    perform public.set_planner_done(e1, today, true);
    perform public.set_planner_done(ap, today, true);
    select count(*) into n from public.my_planner(today, today) x where not x.done; if n <> 2 then raise exception 'feito %', n; end if; checks := checks + 1;
    perform public.set_planner_done(e1, today, false);
    reset role;
    insert into public.routine_logs (plan_id, day_key, done_on) values (plan, dows[extract(dow from today)::int + 1], today);
    set local role authenticated;
    select count(*) into n from public.my_planner(today, today) x where not x.done; if n <> 2 then raise exception 'treino feito %', n; end if; checks := checks + 1;

    -- Outro aluno não vê nem mexe.
    perform set_config('request.jwt.claims', json_build_object('sub', ot, 'role','authenticated','is_anonymous',false)::text, true);
    select count(*) into n from public.my_planner(today, today); if n <> 0 then raise exception 'outro vê %', n; end if;
    begin perform public.set_planner_done(e1, today, true); raise exception 'outro marcou';
    exception when insufficient_privilege then checks := checks + 1; end;
    begin perform public.delete_planner_event(e1); raise exception 'outro apagou';
    exception when insufficient_privilege then checks := checks + 1; end;

    -- Configurações: extra de 2 h nos atendimentos e som.
    perform set_config('request.jwt.claims', json_build_object('sub', st, 'role','authenticated','is_anonymous',false)::text, true);
    begin perform public.save_planner_settings(array[60], 'sino'); raise exception 'extra inválido';
    exception when invalid_parameter_value then checks := checks + 1; end;
    perform public.save_planner_settings(array[120], 'suave');
    perform public.set_planner_done(ap, today, false);
    select * into r from public.my_planner_settings(); if r.sound <> 'suave' or r.appt_reminders <> array[120]::smallint[] then raise exception 'settings %', r; end if; checks := checks + 1;
    reset role;

    -- Lembretes: o de 30 min do compromisso vai agora (uma vez só); o de 2 h já passou e não vai; o atendimento (2 h antes, faltam 1h55) vai.
    n := wellness_private.planner_reminders();
    if n <> 2 then raise exception 'lembretes %', n; end if;
    if not exists (select 1 from public.push_queue q where q.user_id = st and q.kind = 'planner' and q.title = 'Em 30 minutos: Consulta médica') then raise exception 'push compromisso'; end if;
    if not exists (select 1 from public.push_queue q where q.user_id = st and q.kind = 'planner' and q.title = 'Em 2 horas: Avaliação física') then raise exception 'push atendimento'; end if; checks := checks + 1;
    if wellness_private.planner_reminders() <> 0 then raise exception 'repetiu'; end if; checks := checks + 1;

    -- Apagar o compromisso.
    set local role authenticated;
    perform public.delete_planner_event(e1);
    if exists (select 1 from public.my_planner(today, today) x where x.ref = e1) then raise exception 'não apagou'; end if; checks := checks + 1;
    begin perform 1 from public.planner_events; raise exception 'leitura direta';
    exception when insufficient_privilege then checks := checks + 1; end;
    reset role;
    if checks <> 18 then raise exception 'unexpected check count %', checks; end if;
    raise sqlstate 'W3690' using message = '18 planner checks passed; rolling back fixtures';
  exception when sqlstate 'W3690' then null;
  end;
end $test$;
