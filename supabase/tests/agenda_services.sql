-- Agenda com serviços: dia liberado 00-23 com bloqueios, horários que cabem o serviço, agendamento do aluno (sinal),
-- conflito, confirmação, agendamento pelo parceiro, só meus alunos e cancelamento. Tudo é desfeito no final.
do $test$
declare pro uuid := gen_random_uuid(); a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); svc uuid; svc90 uuid; ap uuid; ap2 uuid; r record; n integer; hs smallint[];
 d date := (now() at time zone 'America/Sao_Paulo')::date + 3; checks integer := 0;
begin
  begin
    insert into auth.users(id, raw_user_meta_data) values (pro,'{"full_name":"Paula"}'),(a1,'{"full_name":"Ana"}'),(a2,'{"full_name":"Bia"}');
    update public.profiles set role = 'profissional', approved = true where id = pro;
    insert into public.student_professional_links(student_id, professional_id, state, accepted_at) values (a1, pro, 'active', now());
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', pro, 'role','authenticated','is_anonymous',false)::text, true);
    svc := public.save_service(null, 'Aula individual', 'Treino acompanhado', 60, 15000, 50, 'presencial', true);
    svc90 := public.save_service(null, 'Avaliação completa', null, 90, 20000, 0, 'ambos', true);
    begin perform public.save_service(null, 'Errado', null, 50, 100, 10, 'presencial', true); raise exception 'bad duration';
    exception when invalid_parameter_value then checks := checks + 1; end;
    perform public.save_agenda_settings(true, 2, 24, 'PIX: chave@exemplo.com');
    -- Liberar dia: todos os horários de 00 a 23; depois bloqueia 12h.
    perform public.save_agenda_day(d, (select array_agg(h::smallint) from generate_series(0,23) h), true);
    if (select cardinality(available_hours) from public.pro_agenda_days(d, d)) <> 24 then raise exception 'full day'; end if; checks := checks + 1;
    perform public.save_agenda_day(d, (select array_agg(h::smallint) from generate_series(0,23) h where h <> 12), true);
    begin perform public.save_agenda_day(d, array[24]::smallint[], true); raise exception 'hour 24';
    exception when invalid_parameter_value then checks := checks + 1; end;
    -- Aluno (sem vínculo, agenda pública): vê serviços e horários.
    perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role','authenticated','is_anonymous',false)::text, true);
    if (select count(*) from public.bookable_services(pro) where can_book) <> 2 then raise exception 'services'; end if; checks := checks + 1;
    select hours into hs from public.bookable_slots(pro, svc, d) where day = d;
    if 12 = any(hs) or not (11 = any(hs)) or cardinality(hs) <> 23 then raise exception 'slots 60 %', hs; end if; checks := checks + 1;
    select hours into hs from public.bookable_slots(pro, svc90, d) where day = d;
    if 11 = any(hs) or 23 = any(hs) or not (13 = any(hs)) then raise exception 'slots 90 %', hs; end if; checks := checks + 1;
    select * into r from public.book_appointment(pro, svc, d, 10, 'Primeira aula');
    ap := r.appointment_id;
    if r.status <> 'aguardando_sinal' or r.deposit_cents <> 7500 then raise exception 'deposit %', r; end if; checks := checks + 1;
    begin perform public.book_appointment(pro, svc, d, 10, null); raise exception 'double booking';
    exception when serialization_failure then checks := checks + 1; end;
    -- O de 90 min não pode começar às 9h (encosta nas 10h).
    begin perform public.book_appointment(pro, svc90, d, 9, null); raise exception 'overlap 90';
    exception when serialization_failure then checks := checks + 1; end;
    -- Parceiro vê, confirma o sinal; não pode marcar "concluído" antes da hora.
    perform set_config('request.jwt.claims', json_build_object('sub', pro, 'role','authenticated','is_anonymous',false)::text, true);
    if (select student_name from public.pro_appointments(d, d) where appointment_id = ap) <> 'Bia' then raise exception 'pro sees'; end if; checks := checks + 1;
    perform public.pro_set_appointment(ap, 'confirmado', null);
    begin perform public.pro_set_appointment(ap, 'concluido', null); raise exception 'early done';
    exception when invalid_parameter_value then checks := checks + 1; end;
    -- Parceiro agenda o próprio aluno em horário não liberado (12h, bloqueado para o público) — fica confirmado.
    ap2 := public.pro_book_appointment(a1, svc, d, 12, 'Reposição', 'isis');
    if (select status from public.pro_appointments(d, d) where appointment_id = ap2) <> 'confirmado' then raise exception 'pro book'; end if; checks := checks + 1;
    begin perform public.pro_book_appointment(a2, svc, d, 15, null, 'profissional'); raise exception 'unlinked';
    exception when insufficient_privilege then checks := checks + 1; end;
    -- Só meus alunos: a Bia (sem vínculo) não vê mais horários; a Ana (com vínculo) vê.
    perform public.save_agenda_settings(false, 2, 24, null);
    perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role','authenticated','is_anonymous',false)::text, true);
    begin perform public.bookable_slots(pro, svc, d); raise exception 'private';
    exception when insufficient_privilege then checks := checks + 1; end;
    perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role','authenticated','is_anonymous',false)::text, true);
    select count(*) into n from public.bookable_slots(pro, svc, d); if n < 1 then raise exception 'linked slots'; end if; checks := checks + 1;
    -- A Ana vê o agendamento que o parceiro fez e cancela.
    if (select professional_name from public.my_appointments() where appointment_id = ap2) <> 'Paula' then raise exception 'my appointments'; end if; checks := checks + 1;
    perform public.cancel_my_appointment(ap2, 'Viagem');
    begin perform public.cancel_my_appointment(ap, null); raise exception 'cancel other';
    exception when insufficient_privilege then checks := checks + 1; end;
    -- Aluno não acessa a agenda do parceiro.
    begin perform public.pro_agenda_days(d, d); raise exception 'student agenda';
    exception when insufficient_privilege then checks := checks + 1; end;
    reset role;
    if (select status from public.appointments where id = ap2) <> 'cancelado' then raise exception 'cancelled'; end if; checks := checks + 1;
    if checks <> 19 then raise exception 'unexpected check count %', checks; end if;
    raise sqlstate 'W3690' using message = '19 agenda checks passed; rolling back fixtures';
  exception when sqlstate 'W3690' then null;
  end;
end $test$;
