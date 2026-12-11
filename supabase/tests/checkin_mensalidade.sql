-- SQL 74: check-in automático e mensalidade recorrente. Tudo é desfeito no final.
do $test$
declare pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid(); st uuid := gen_random_uuid(); checks integer := 0; r record; f1 uuid; ch uuid; n integer;
 today date := wellness_private.today_sp(); dow integer := extract(dow from wellness_private.today_sp())::int; dd integer := least(extract(day from wellness_private.today_sp())::int, 28);
 q jsonb := '[{"id":"peso","label":"Peso hoje","type":"numero","unit":"kg"},{"id":"sono","label":"Sono","type":"escala"},{"id":"dieta","label":"Seguiu a dieta?","type":"sim_nao"},{"id":"obs","label":"Comentário","type":"texto"}]';
begin
  begin
    -- Períodos: semanal, quinzenal e mensal (o primeiro só abre depois do início).
    if wellness_private.checkin_period('semanal', 1, 1, '2026-12-09', '2026-12-20') <> '2026-12-14' then raise exception 'semanal'; end if; checks := checks + 1;
    if wellness_private.checkin_period('semanal', 1, 1, '2026-12-09', '2026-12-10') is not null then raise exception 'antes do início'; end if; checks := checks + 1;
    if wellness_private.checkin_period('quinzenal', 1, 1, '2026-12-09', '2026-12-27') <> '2026-12-14' or wellness_private.checkin_period('quinzenal', 1, 1, '2026-12-09', '2026-12-28') <> '2026-12-28' then raise exception 'quinzenal'; end if; checks := checks + 1;
    if wellness_private.checkin_period('mensal', 1, 5, '2026-12-09', '2026-12-20') is not null or wellness_private.checkin_period('mensal', 1, 5, '2026-12-09', '2027-01-10') <> '2027-01-05' then raise exception 'mensal'; end if; checks := checks + 1;
    if wellness_private.valid_checkin_questions('[{"id":"a","label":"A","type":"escala"},{"id":"a","label":"B","type":"texto"}]') then raise exception 'id repetido'; end if; checks := checks + 1;
    if wellness_private.brl(123456) <> 'R$ 1.234,56' or wellness_private.brl(1000) <> 'R$ 10,00' then raise exception 'brl %', wellness_private.brl(123456); end if; checks := checks + 1;

    insert into auth.users(id, raw_user_meta_data) values (pa,'{"full_name":"Ana Personal"}'),(pb,'{"full_name":"Beto Personal"}'),(st,'{"full_name":"Sara Aluna"}');
    update public.profiles set role='profissional', approved=true where id in (pa,pb);
    insert into public.student_professional_links(student_id, professional_id, state, accepted_at) values (st, pa, 'active', now());
    set local role authenticated;
    -- Profissional cria o check-in (abre hoje); outro profissional não pode usar a aluna.
    perform set_config('request.jwt.claims', json_build_object('sub', pa, 'role','authenticated','is_anonymous',false)::text, true);
    f1 := public.save_checkin_form(null, 'Check-in semanal', q, 'semanal', dow, 1, true, array[st]);
    select * into r from public.my_checkin_forms(); if r.students <> array[st] or r.every <> 'semanal' then raise exception 'form %', r; end if; checks := checks + 1;
    perform set_config('request.jwt.claims', json_build_object('sub', pb, 'role','authenticated','is_anonymous',false)::text, true);
    begin perform public.save_checkin_form(null, 'Intruso', q, 'semanal', dow, 1, true, array[st]); raise exception 'outsider form';
    exception when insufficient_privilege then checks := checks + 1; end;
    -- Aluna vê o pendente, erra a nota, responde e não responde duas vezes.
    perform set_config('request.jwt.claims', json_build_object('sub', st, 'role','authenticated','is_anonymous',false)::text, true);
    select * into r from public.my_pending_checkins(); if r.form_id <> f1 or r.period_start <> today or r.professional_name <> 'Ana Personal' then raise exception 'pending %', r; end if; checks := checks + 1;
    begin perform public.answer_checkin(f1, '{"sono":11}'); raise exception 'nota 11';
    exception when invalid_parameter_value then checks := checks + 1; end;
    perform public.answer_checkin(f1, '{"peso":72.5,"sono":7,"dieta":true,"obs":"  Joelho ok  ","extra":"ignorado"}');
    select count(*) into n from public.my_pending_checkins(); if n <> 0 then raise exception 'still pending'; end if; checks := checks + 1;
    begin perform public.answer_checkin(f1, '{"sono":8}'); raise exception 'twice';
    exception when unique_violation then checks := checks + 1; end;
    select * into r from public.list_checkin_answers(null, 5); if r.answers <> '{"peso":72.5,"sono":7,"dieta":true,"obs":"Joelho ok"}'::jsonb then raise exception 'answers %', r.answers; end if; checks := checks + 1;
    -- Profissional vê no painel (1 não vista) e, ao abrir, fica vista.
    perform set_config('request.jwt.claims', json_build_object('sub', pa, 'role','authenticated','is_anonymous',false)::text, true);
    select * into r from public.pro_checkin_overview(); if not r.answered or r.unseen <> 1 or r.student_name <> 'Sara Aluna' then raise exception 'overview %', r; end if; checks := checks + 1;
    perform public.list_checkin_answers(st, 10);
    select * into r from public.pro_checkin_overview(); if r.unseen <> 0 then raise exception 'seen'; end if; checks := checks + 1;

    -- Mensalidade: vence hoje (ou dia 28), a cobrança do mês aparece sozinha.
    perform public.save_coaching_fee(st, 25000, dd, today - 10, true, 'Consultoria online');
    select * into r from public.pro_coaching_fees(); if r.amount_cents <> 25000 or r.open_cents <> 25000 or r.receives_online then raise exception 'fee %', r; end if; checks := checks + 1;
    perform set_config('request.jwt.claims', json_build_object('sub', st, 'role','authenticated','is_anonymous',false)::text, true);
    select count(*) into n from public.list_coaching_charges(null); if n <> 1 then raise exception 'charges %', n; end if; checks := checks + 1;
    select * into r from public.list_coaching_charges(null); ch := r.id; if r.status <> 'aberta' or r.can_pay_online or r.mine then raise exception 'charge %', r; end if; checks := checks + 1;
    begin perform public.save_coaching_fee(st, 1000, 5, null, true, null); raise exception 'student fee';
    exception when insufficient_privilege then checks := checks + 1; end;
    begin perform 1 from public.coaching_charges; raise exception 'direct read';
    exception when insufficient_privilege then checks := checks + 1; end;
    reset role;
    -- A 369 não cobra tarifa sobre a mensalidade.
    select * into r from public.fee_worker_checkout_info(ch, st); if r.fee_cents <> 0 or r.amount_cents <> 25000 then raise exception 'fee cut %', r; end if; checks := checks + 1;
    -- Resultado do Mercado Pago: outro profissional ou valor menor não confirmam; o certo confirma.
    perform public.fee_worker_result(ch, '123', 'pago', 25000, pb);
    perform public.fee_worker_result(ch, '123', 'pago', 100, pa);
    if (select status from public.coaching_charges where id = ch) <> 'aberta' then raise exception 'confirmou indevido'; end if; checks := checks + 1;
    perform public.fee_worker_result(ch, '123', 'pago', 25000, pa);
    if (select status || paid_via from public.coaching_charges where id = ch) <> 'pagomercadopago' then raise exception 'not paid'; end if; checks := checks + 1;
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', pa, 'role','authenticated','is_anonymous',false)::text, true);
    begin perform public.set_coaching_charge(ch, 'reabrir'); raise exception 'reopen mp';
    exception when invalid_parameter_value then checks := checks + 1; end;
    reset role;
    perform wellness_private.routine_automations(); checks := checks + 1;
    if checks <> 25 then raise exception 'unexpected check count %', checks; end if;
    raise sqlstate 'W3690' using message = '25 checkin/mensalidade checks passed; rolling back fixtures';
  exception when sqlstate 'W3690' then null;
  end;
end $test$;
