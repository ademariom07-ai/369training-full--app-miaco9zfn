-- Pagamento do sinal: conexão do parceiro (código de uso único), checkout só do próprio aluno, confirmação pelo resultado
-- conferido, comissão do admin e segredos fora do alcance do app. Tudo é desfeito no final.
do $test$
declare pro uuid := gen_random_uuid(); a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); adm uuid := gen_random_uuid(); svc uuid; ap uuid; st text; r record; n integer; checks integer := 0;
begin
  begin
    insert into auth.users(id, email, raw_user_meta_data) values (pro,'p@x.com','{"full_name":"Paula"}'),(a1,'ana@x.com','{"full_name":"Ana"}'),(a2,'b@x.com','{"full_name":"Bia"}'),(adm,'adm@x.com','{"full_name":"Adm"}');
    update public.profiles set role = 'profissional', approved = true where id = pro;
    update public.profiles set role = 'admin' where id = adm;
    insert into public.pro_services(professional_id, name, duration_min, price_cents, deposit_percent) values (pro, 'Aula', 60, 15000, 50) returning id into svc;
    insert into public.appointments(professional_id, student_id, service_id, service_name, mode, starts_at, ends_at, price_cents, deposit_percent, deposit_cents, status, origin)
     values (pro, a1, svc, 'Aula', 'presencial', now() + interval '2 days', now() + interval '2 days 1 hour', 15000, 50, 7500, 'aguardando_sinal', 'aluno') returning id into ap;
    -- Sem conta conectada: aluno não paga online.
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role','authenticated','is_anonymous',false)::text, true);
    if (select can_pay_online from public.my_payment_options() where appointment_id = ap) then raise exception 'online before connect'; end if; checks := checks + 1;
    reset role;
    -- Conexão: código só para parceiro aprovado, uso único.
    if public.pay_worker_new_state(a1, 'mercadopago') is not null then raise exception 'student state'; end if; checks := checks + 1;
    st := public.pay_worker_new_state(pro, 'mercadopago');
    if char_length(st) <> 64 then raise exception 'state'; end if; checks := checks + 1;
    select * into r from public.pay_worker_take_state(st);
    if r.professional_id <> pro then raise exception 'take'; end if;
    if exists (select 1 from public.pay_worker_take_state(st)) then raise exception 'reuse'; end if; checks := checks + 1;
    perform public.pay_worker_save_account(pro, 'mercadopago', '123456', 'APP_USR-token', 'TG-refresh', 15552000);
    -- Admin define comissão de 10%.
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role','authenticated','is_anonymous',false)::text, true);
    begin perform public.admin_set_payment_fee(50); raise exception 'fee 50';
    exception when invalid_parameter_value then checks := checks + 1; end;
    perform public.admin_set_payment_fee(10);
    perform set_config('request.jwt.claims', json_build_object('sub', pro, 'role','authenticated','is_anonymous',false)::text, true);
    select * into r from public.my_payment_account();
    if r.status <> 'conectado' or r.fee_percent <> 10 then raise exception 'account %', r; end if; checks := checks + 1;
    perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role','authenticated','is_anonymous',false)::text, true);
    if not (select can_pay_online from public.my_payment_options() where appointment_id = ap) then raise exception 'online'; end if; checks := checks + 1;
    -- O app não lê segredos nem as funções da Edge Function.
    begin perform public.pay_worker_secret(pro); raise exception 'secret exposed';
    exception when insufficient_privilege then checks := checks + 1; end;
    reset role;
    -- Checkout: só o próprio aluno; comissão calculada (parceiro sem taxa por serviço no plano: vale o %).
    update wellness_private.app_settings set value = 'gratis' where key = 'teste_plano_parceiro';
    if exists (select 1 from public.pay_worker_checkout_info(ap, a2)) then raise exception 'other student'; end if; checks := checks + 1;
    select * into r from public.pay_worker_checkout_info(ap, a1);
    if r.deposit_cents <> 7500 or r.fee_cents <> 750 or r.provider <> 'mercadopago' or r.student_email <> 'ana@x.com' then raise exception 'info %', r; end if; checks := checks + 1;
    perform public.pay_worker_save_checkout(ap, 'mercadopago', 7500, 750, 'pref-1', 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=pref-1');
    -- Valor menor que o sinal não confirma; pago com o valor certo confirma.
    if public.pay_worker_result(ap, 'mercadopago', 'pay-0', 'pago', 100) = 'confirmado' then raise exception 'partial'; end if; checks := checks + 1;
    if public.pay_worker_result(ap, 'mercadopago', 'pay-1', 'pago', 7500) <> 'confirmado' then raise exception 'confirm'; end if; checks := checks + 1;
    if (select status from public.appointments where id = ap) <> 'confirmado' then raise exception 'status'; end if; checks := checks + 1;
    -- Repetir o mesmo aviso não duplica.
    perform public.pay_worker_result(ap, 'mercadopago', 'pay-1', 'pago', 7500);
    if (select count(*) from public.payments where provider_payment_id = 'pay-1') <> 1 then raise exception 'dup'; end if; checks := checks + 1;
    -- Segurança: aviso conferido na conta de OUTRO parceiro não mexe neste agendamento; pagamento de outro agendamento não é reaproveitado.
    if public.pay_worker_result(ap, 'mercadopago', 'pay-x', 'pago', 99999, a2) <> 'ignorado' or exists (select 1 from public.payments where provider_payment_id = 'pay-x') then raise exception 'other pro'; end if; checks := checks + 1;
    -- Aula inteira: paga o que falta (R$ 150 − R$ 76 já pagos); taxa em % sobre o restante.
    select * into r from public.pay_worker_full_info(ap, a1);
    if r.amount_cents <> 7400 or r.fee_cents <> 740 or r.provider <> 'mercadopago' then raise exception 'full info %', r; end if; checks := checks + 1;
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role','authenticated','is_anonymous',false)::text, true);
    select * into r from public.my_payment_options() where appointment_id = ap;
    if not r.can_pay_full or r.full_cents <> 7400 or r.paid_cents <> 7600 or not r.paid then raise exception 'options %', r; end if; checks := checks + 1;
    begin perform public.my_payment_statement(null); raise exception 'student statement';
    exception when insufficient_privilege then checks := checks + 1; end;
    reset role;
    perform public.pay_worker_save_checkout(ap, 'mercadopago', 7400, 740, 'pref-2', 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=pref-2', 'aula');
    perform public.pay_worker_result(ap, 'mercadopago', 'pay-2', 'pago', 7400);
    if (select kind from public.payments where provider_payment_id = 'pay-2') <> 'aula' or exists (select 1 from public.pay_worker_full_info(ap, a1)) then raise exception 'full paid'; end if; checks := checks + 1;
    -- Extrato do parceiro: pago, taxa e líquido (o aviso pay-1 chegou sem checkout salvo, então sem taxa registrada).
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', pro, 'role','authenticated','is_anonymous',false)::text, true);
    select count(*)::int as n, sum(amount_cents) as paid, sum(net_cents) as net into r from public.my_payment_statement(null);
    if r.n <> 3 or r.paid <> 15000 or r.net <> 15000 - 750 - 740 then raise exception 'statement %', r; end if; checks := checks + 1;
    reset role;
    -- Desconectar apaga as chaves.
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', pro, 'role','authenticated','is_anonymous',false)::text, true);
    perform public.disconnect_payment_account();
    reset role;
    if exists (select 1 from public.pay_worker_secret(pro)) then raise exception 'secret kept'; end if; checks := checks + 1;
    if checks <> 21 then raise exception 'unexpected check count %', checks; end if;
    raise sqlstate 'W3690' using message = '21 payment checks passed; rolling back fixtures';
  exception when sqlstate 'W3690' then null;
  end;
end $test$;
