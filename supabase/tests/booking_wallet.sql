-- SQL 61: reserva de R$ 1 no agendamento (paga à 369), tarifa restante na conclusão saindo da carteira do parceiro,
-- devolução da reserva quando o parceiro cancela, saque por Pix e ponto extra por aula paga no app. Tudo é desfeito no final.
do $test$
declare pro uuid := gen_random_uuid(); pp uuid := gen_random_uuid(); a1 uuid := gen_random_uuid(); adm uuid := gen_random_uuid();
 svc uuid; svc0 uuid; svcp uuid; ap uuid; ap2 uuid; ap3 uuid; st text; o record; r record; pay uuid; checks integer := 0;
 d date := (now() at time zone 'America/Sao_Paulo')::date + 3;
begin
  begin
    insert into auth.users(id, email, raw_user_meta_data) values (pro,'p@x.com','{"full_name":"Paula"}'),(pp,'pp@x.com','{"full_name":"Pedro"}'),(a1,'ana@x.com','{"full_name":"Ana"}'),(adm,'adm@x.com','{"full_name":"Adm"}');
    update public.profiles set role = 'profissional', approved = true where id in (pro, pp);
    update public.profiles set role = 'admin' where id = adm;
    update wellness_private.app_settings set value = 'gratis' where key = 'teste_plano_parceiro';
    insert into wellness_private.plan_choices(user_id, tier) values (pro, 'premium');
    -- Pedro tem Pro Parceiro pago (sem reserva).
    insert into public.platform_orders(user_id, kind, tier, period, days, amount_cents, status, provider, paid_at, starts_at, ends_at)
     values (pp, 'plano', 'pro_parceiro', 'mensal', 30, 14900, 'pago', 'admin', now(), now(), now() + interval '30 days');
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', pro, 'role','authenticated','is_anonymous',false)::text, true);
    svc := public.save_service(null, 'Aula', null, 60, 10000, 0, 'presencial', true);
    svc0 := public.save_service(null, 'Grátis', null, 60, 0, 0, 'presencial', true);
    perform public.save_agenda_settings(true, 2, 24, 'PIX: chave');
    perform public.save_agenda_day(d, (select array_agg(h::smallint) from generate_series(6,22) h), true);
    perform set_config('request.jwt.claims', json_build_object('sub', pp, 'role','authenticated','is_anonymous',false)::text, true);
    svcp := public.save_service(null, 'Aula PP', null, 60, 10000, 0, 'presencial', true);
    perform public.save_agenda_settings(true, 2, 24, 'PIX: chave');
    perform public.save_agenda_day(d, (select array_agg(h::smallint) from generate_series(6,22) h), true);
    -- Aluno agenda aula de R$ 100 sem sinal: fica aguardando a reserva de R$ 1.
    perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role','authenticated','is_anonymous',false)::text, true);
    select * into r from public.book_appointment(pro, svc, d, 10, null); ap := r.appointment_id;
    if r.status <> 'aguardando_sinal' then raise exception 'reserva status %', r; end if; checks := checks + 1;
    select * into r from public.my_payment_options() where appointment_id = ap;
    if r.booking_fee_cents <> 100 or not r.booking_due or r.partner_online then raise exception 'options %', r; end if; checks := checks + 1;
    -- Aula grátis e parceiro Pro Parceiro: sem reserva, confirmada na hora.
    select * into r from public.book_appointment(pro, svc0, d, 12, null);
    if r.status <> 'confirmado' then raise exception 'free %', r; end if; checks := checks + 1;
    select * into r from public.book_appointment(pp, svcp, d, 10, null); ap3 := r.appointment_id;
    if r.status <> 'confirmado' or (select booking_fee_cents from public.my_payment_options() where appointment_id = ap3) <> 0 then raise exception 'pro parceiro %', r; end if; checks := checks + 1;
    -- Sinal menor que R$ 1 (1% de R$ 50) com parceiro conectado: paga só a reserva, que já cobre o sinal.
    reset role;
    perform public.pay_worker_save_account(pro, 'mercadopago', '1', 'APP_USR-t', 'TG-r', 15552000);
    insert into public.appointments(professional_id, student_id, service_id, service_name, mode, starts_at, ends_at, price_cents, deposit_percent, deposit_cents, status, origin, booking_fee_cents)
     values (pro, a1, svc, 'Mini', 'presencial', now() + interval '5 days', now() + interval '5 days 1 hour', 5000, 1, 50, 'aguardando_sinal', 'aluno', 100) returning id into ap2;
    if exists (select 1 from public.pay_worker_checkout_info(ap2, a1)) then raise exception 'mini sinal checkout'; end if; checks := checks + 1;
    select * into o from public.booking_worker_order(ap2, a1);
    perform public.plan_worker_result(o.order_id, 'mercadopago', 'mp-mini', 'pago', 100);
    if (select status from public.appointments where id = ap2) <> 'confirmado' then raise exception 'mini confirm'; end if; checks := checks + 1;
    delete from public.appointments where id = ap2;
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role','authenticated','is_anonymous',false)::text, true);
    begin perform public.request_payout(1000, 'chave'); raise exception 'payout no balance';
    exception when invalid_parameter_value then checks := checks + 1; end;
    reset role;
    -- Pedido da reserva: só o próprio aluno; pago confirma o horário.
    if exists (select 1 from public.booking_worker_order(ap, pro)) then raise exception 'other user order'; end if; checks := checks + 1;
    select * into o from public.booking_worker_order(ap, a1);
    if o.amount_cents <> 100 or o.payer_email <> 'ana@x.com' then raise exception 'order %', o; end if; checks := checks + 1;
    st := public.plan_worker_result(o.order_id, 'mercadopago', 'mp-r1', 'pago', 100);
    if st <> 'pago' or (select status from public.appointments where id = ap) <> 'confirmado' then raise exception 'reserva paga %', st; end if; checks := checks + 1;
    if exists (select 1 from public.booking_worker_order(ap, a1)) then raise exception 'order twice'; end if; checks := checks + 1;
    -- Conclusão (Premium, tarifa R$ 3): R$ 1 já veio na reserva, R$ 2 saem da carteira do parceiro.
    update public.appointments set starts_at = now() - interval '2 hours', ends_at = now() - interval '1 hour' where id = ap;
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', pro, 'role','authenticated','is_anonymous',false)::text, true);
    select * into r from public.pro_appointments(d - 5, d) where appointment_id = ap;
    if not r.booking_paid or r.paid_cents <> 100 then raise exception 'pro view %', r; end if; checks := checks + 1;
    perform public.pro_set_appointment(ap, 'concluido', null);
    select * into r from public.my_wallet();
    if r.balance_cents <> -200 then raise exception 'tarifa %', r; end if; checks := checks + 1;
    reset role;
    -- Parceiro cancela outra aula com reserva paga: o R$ 1 volta para a carteira do aluno.
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role','authenticated','is_anonymous',false)::text, true);
    select * into r from public.book_appointment(pro, svc, d, 15, null); ap2 := r.appointment_id;
    reset role;
    select * into o from public.booking_worker_order(ap2, a1);
    perform public.plan_worker_result(o.order_id, 'mercadopago', 'mp-r2', 'pago', 100);
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', pro, 'role','authenticated','is_anonymous',false)::text, true);
    perform public.pro_set_appointment(ap2, 'cancelado', 'Imprevisto');
    perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role','authenticated','is_anonymous',false)::text, true);
    if (select balance_cents from public.my_wallet()) <> 100 then raise exception 'credito'; end if; checks := checks + 1;
    if (select count(*) from public.my_wallet_entries()) <> 1 then raise exception 'entries'; end if; checks := checks + 1;
    reset role;
    -- Saque: admin dá R$ 20 de ajuste; aluno pede R$ 15; recusado devolve; pago fica pago.
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role','authenticated','is_anonymous',false)::text, true);
    perform public.admin_wallet_adjust(a1, 2000, 'Teste');
    perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role','authenticated','is_anonymous',false)::text, true);
    begin perform public.admin_wallet_adjust(a1, 2000, 'Eu mesmo'); raise exception 'student adjust';
    exception when insufficient_privilege then checks := checks + 1; end;
    pay := public.request_payout(1500, 'ana@pix');
    if (select balance_cents from public.my_wallet()) <> 600 then raise exception 'saque debit'; end if; checks := checks + 1;
    begin perform public.request_payout(500, 'ana@pix'); raise exception 'two payouts';
    exception when invalid_parameter_value then checks := checks + 1; end;
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role','authenticated','is_anonymous',false)::text, true);
    if (select count(*) from public.admin_payouts('pendente')) <> 1 then raise exception 'admin list'; end if; checks := checks + 1;
    perform public.admin_decide_payout(pay, false, 'Chave inválida');
    begin perform public.admin_decide_payout(pay, true, null); raise exception 'decide twice';
    exception when invalid_parameter_value then checks := checks + 1; end;
    perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role','authenticated','is_anonymous',false)::text, true);
    if (select balance_cents from public.my_wallet()) <> 2100 then raise exception 'devolvido'; end if; checks := checks + 1;
    pay := public.request_payout(2100, 'ana@pix');
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role','authenticated','is_anonymous',false)::text, true);
    perform public.admin_decide_payout(pay, true, null);
    perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role','authenticated','is_anonymous',false)::text, true);
    if (select balance_cents from public.my_wallet()) <> 0 or (select status from public.my_payouts() where payout_id = pay) <> 'pago' then raise exception 'pago'; end if; checks := checks + 1;
    -- O app não grava na carteira direto.
    begin insert into public.wallet_ledger(user_id, kind, amount_cents, description) values (a1, 'ajuste', 99999, 'hack'); raise exception 'direct insert';
    exception when insufficient_privilege then checks := checks + 1; end;
    reset role;
    -- Ponto extra: aula concluída paga pelo app (Pix/cartão ao parceiro) vale +1 para o aluno.
    if (select bonus from wellness_private.points_of(a1, wellness_private.month_sp())) <> 0 then raise exception 'bonus 0'; end if; checks := checks + 1;
    insert into public.payments(appointment_id, professional_id, student_id, provider, amount_cents, status, provider_payment_id, paid_at)
     values (ap, pro, a1, 'mercadopago', 9900, 'pago', 'mp-a1', now());
    select * into r from wellness_private.points_of(a1, wellness_private.month_sp());
    if r.bonus <> 1 then raise exception 'bonus %', r; end if; checks := checks + 1;
    if checks <> 25 then raise exception 'unexpected check count %', checks; end if;
    raise sqlstate 'W3690' using message = '25 booking/wallet checks passed; rolling back fixtures';
  exception when sqlstate 'W3690' then null;
  end;
end $test$;
