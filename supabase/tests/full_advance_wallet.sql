-- SQL 63: parceiro sem Mercado Pago recebe o sinal pelo app via 369 (na carteira); devoluções no cancelamento; ponto extra.
do $test$
declare ze uuid := gen_random_uuid(); a1 uuid := gen_random_uuid(); svc uuid; ap uuid; ap2 uuid; o record; r record; checks integer := 0;
 d date := (now() at time zone 'America/Sao_Paulo')::date + 5;
begin
  begin
    insert into auth.users(id, email, raw_user_meta_data) values (ze,'z@x.com','{"full_name":"Zé"}'),(a1,'ana@x.com','{"full_name":"Ana"}');
    update public.profiles set role = 'profissional', approved = true where id = ze;
    update wellness_private.app_settings set value = 'gratis' where key = 'teste_plano_parceiro';
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', ze, 'role','authenticated','is_anonymous',false)::text, true);
    svc := public.save_service(null, 'Aula', null, 60, 10000, 30, 'presencial', true);
    perform public.save_agenda_settings(true, 2, 24, null);
    perform public.save_agenda_day(d, (select array_agg(h::smallint) from generate_series(6,22) h), true);
    perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role','authenticated','is_anonymous',false)::text, true);
    select * into r from public.book_appointment(ze, svc, d, 10, null); ap := r.appointment_id;
    select * into r from public.my_payment_options() where appointment_id = ap;
    if r.can_pay_online or not r.booking_due or r.advance_cents <> 3000 then raise exception 'options %', r; end if; checks := checks + 1;
    reset role;
    -- Sinal todo pago à 369: R$ 1 fica, R$ 29 na carteira do Zé; horário confirmado.
    select * into o from public.booking_worker_order(ap, a1);
    if o.amount_cents <> 3000 or o.title not like 'Sinal%' then raise exception 'order %', o; end if; checks := checks + 1;
    perform public.plan_worker_result(o.order_id, 'mercadopago', 'mp-s1', 'pago', 3000);
    if (select status from public.appointments where id = ap) <> 'confirmado' then raise exception 'confirm'; end if; checks := checks + 1;
    if wellness_private.wallet_balance(ze) <> 2900 then raise exception 'credit ze %', wellness_private.wallet_balance(ze); end if; checks := checks + 1;
    -- Zé cancela: aluno recebe os R$ 30, sai R$ 29 do Zé.
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', ze, 'role','authenticated','is_anonymous',false)::text, true);
    perform public.pro_set_appointment(ap, 'cancelado', null);
    reset role;
    if wellness_private.wallet_balance(ze) <> 0 or wellness_private.wallet_balance(a1) <> 3000 then raise exception 'pro cancel'; end if; checks := checks + 1;
    -- Aluno cancela no prazo: volta o sinal menos a reserva.
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role','authenticated','is_anonymous',false)::text, true);
    select * into r from public.book_appointment(ze, svc, d, 14, null); ap2 := r.appointment_id;
    reset role;
    select * into o from public.booking_worker_order(ap2, a1);
    perform public.plan_worker_result(o.order_id, 'mercadopago', 'mp-s2', 'pago', 3000);
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role','authenticated','is_anonymous',false)::text, true);
    perform public.cancel_my_appointment(ap2, null);
    reset role;
    if wellness_private.wallet_balance(ze) <> 0 or wellness_private.wallet_balance(a1) <> 5900 then raise exception 'student cancel % %', wellness_private.wallet_balance(ze), wellness_private.wallet_balance(a1); end if; checks := checks + 1;
    -- Ponto extra: aula concluída com sinal pago pela 369.
    update public.appointments set status = 'concluido', starts_at = now() - interval '2 hours', ends_at = now() - interval '1 hour' where id = ap2;
    if (select bonus from wellness_private.points_of(a1, wellness_private.month_sp())) <> 1 then raise exception 'bonus'; end if; checks := checks + 1;
    if checks <> 7 then raise exception 'unexpected check count %', checks; end if;
    raise sqlstate 'W3690' using message = '7 full advance checks passed; rolling back fixtures';
  exception when sqlstate 'W3690' then null;
  end;
end $test$;
