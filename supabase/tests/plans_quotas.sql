-- Planos e cotas: plano em vigor (teste, vínculo, escolha, assinatura, cortesia), cota de IA com créditos, pedidos pagos
-- conferidos, taxa por serviço no sinal e permissões. Tudo é desfeito no final.
do $test$
declare pro uuid := gen_random_uuid(); a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); adm uuid := gen_random_uuid();
 r record; oid uuid; n integer; checks integer := 0; svc uuid; ap uuid;
begin
  begin
    insert into auth.users(id, email, raw_user_meta_data) values (pro,'p@x.com','{"full_name":"Paula"}'),(a1,'ana@x.com','{"full_name":"Ana"}'),(a2,'b@x.com','{"full_name":"Bia"}'),(adm,'adm@x.com','{"full_name":"Adm"}');
    update public.profiles set role = 'profissional', approved = true where id = pro;
    update public.profiles set role = 'admin' where id = adm;
    -- Em teste: aluno no básico, parceiro no pro.
    select * into r from wellness_private.effective_plan(a1);
    if r.tier <> 'basico' or r.source <> 'teste' or r.audience <> 'aluno' then raise exception 'trial aluno %', r; end if; checks := checks + 1;
    select * into r from wellness_private.effective_plan(pro);
    if r.tier <> 'pro' or r.source <> 'teste' then raise exception 'trial pro %', r; end if; checks := checks + 1;
    -- Fim do teste: aluno sem vínculo vai para o grátis (cota 0).
    update public.profiles set created_at = now() - interval '60 days' where id in (a1, a2, pro);
    update wellness_private.app_settings set value = '2020-01-01T00:00:00Z' where key = 'planos_lancamento';
    select * into r from wellness_private.effective_plan(a1);
    if r.tier <> 'gratis' then raise exception 'after trial %', r; end if; checks := checks + 1;
    if (select ok from public.ai_worker_take(a1)) then raise exception 'free quota'; end if; checks := checks + 1;
    -- Parceiro escolhe o premium; o aluno vinculado passa a usar o premium sem pagar.
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', pro, 'role','authenticated','is_anonymous',false)::text, true);
    perform public.choose_partner_plan('premium');
    select * into r from public.my_plan();
    if r.tier <> 'premium' or r.ai_quota <> 90 or r.fee_per_service_cents <> 300 or r.chosen_tier <> 'premium' then raise exception 'my plan %', r; end if; checks := checks + 1;
    begin perform public.choose_partner_plan('pro_parceiro'); raise exception 'pro parceiro free';
    exception when invalid_parameter_value then checks := checks + 1; end;
    -- Aluno não escolhe plano de parceiro nem vê os planos de parceiro.
    perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role','authenticated','is_anonymous',false)::text, true);
    begin perform public.choose_partner_plan('basico'); raise exception 'student chose';
    exception when insufficient_privilege then checks := checks + 1; end;
    if exists (select 1 from public.list_plans() where audience = 'parceiro') or (select count(*) from public.list_plans()) <> 4 then raise exception 'list'; end if; checks := checks + 1;
    reset role;
    insert into public.student_professional_links(student_id, professional_id, state, accepted_at) values (a1, pro, 'active', now());
    select * into r from wellness_private.effective_plan(a1);
    if r.tier <> 'premium' or r.source <> 'vinculo' then raise exception 'link %', r; end if; checks := checks + 1;
    -- Cota: 30 usos no mês, depois créditos, depois bloqueia.
    for n in 1..30 loop if not (select ok from public.ai_worker_take(a1)) then raise exception 'take %', n; end if; end loop;
    if (select ok from public.ai_worker_take(a1)) then raise exception 'over quota'; end if; checks := checks + 1;
    perform public.ai_worker_refund(a1);
    select * into r from public.ai_worker_take(a1);
    if not r.ok or r.credits <> 0 then raise exception 'refund credit %', r; end if; checks := checks + 1;
    -- Pedido de créditos: valor menor não libera; valor certo libera; repetir não duplica.
    select * into r from public.plan_worker_order(a2, 'creditos', null, null, 5);
    oid := r.order_id;
    if r.amount_cents <> 500 or r.payer_email <> 'b@x.com' then raise exception 'credit order %', r; end if; checks := checks + 1;
    if public.plan_worker_result(oid, 'mercadopago', 'mp-1', 'pago', 100) = 'pago' then raise exception 'partial'; end if; checks := checks + 1;
    perform public.plan_worker_result(oid, 'mercadopago', 'mp-1', 'pago', 500);
    perform public.plan_worker_result(oid, 'mercadopago', 'mp-1', 'pago', 500);
    if (select balance from wellness_private.ai_credits where user_id = a2) <> 5 then raise exception 'credits'; end if; checks := checks + 1;
    -- Assinatura anual do Pro: plano em vigor por 365 dias; renovar soma ao fim.
    select * into r from public.plan_worker_order(a2, 'plano', 'pro', 'anual', null);
    if r.amount_cents <> 20000 then raise exception 'annual %', r; end if;
    perform public.plan_worker_result(r.order_id, 'mercadopago', 'mp-2', 'pago', 20000);
    select * into r from wellness_private.effective_plan(a2);
    if r.tier <> 'pro' or r.source <> 'assinatura' or r.valid_until < now() + interval '364 days' then raise exception 'sub %', r; end if; checks := checks + 1;
    select * into r from public.plan_worker_order(a2, 'plano', 'pro', 'mensal', null);
    perform public.plan_worker_result(r.order_id, 'mercadopago', 'mp-3', 'pago', 2000);
    if (select valid_until from wellness_private.effective_plan(a2)) < now() + interval '394 days' then raise exception 'renewal stack'; end if; checks := checks + 1;
    -- Plano de outro tipo de conta ou admin: não cria pedido.
    if exists (select 1 from public.plan_worker_order(a2, 'plano', 'pro_parceiro', 'mensal', null)) or exists (select 1 from public.plan_worker_order(adm, 'creditos', null, null, 1)) then raise exception 'bad order'; end if; checks := checks + 1;
    -- Admin: edita plano, cortesia por e-mail; app não chama as funções da Edge Function.
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role','authenticated','is_anonymous',false)::text, true);
    perform public.admin_save_plan('aluno', 'basico', 'Básico', 'x', 1, 1500, 15000, 0, null, 12, array['conteudos_compra'], true);
    if (select price_month_cents from public.list_plans() where audience = 'aluno' and tier = 'basico') <> 1500 then raise exception 'save'; end if; checks := checks + 1;
    begin perform public.admin_save_plan('aluno', 'basico', 'Básico', 'x', 1, 1500, 15000, 0, null, 12, array['voar'], true); raise exception 'bad feature';
    exception when invalid_parameter_value then checks := checks + 1; end;
    if public.admin_grant('B@X.com', null, null, 3) <> 'Bia' then raise exception 'grant'; end if; checks := checks + 1;
    begin perform public.ai_worker_take(a1); raise exception 'worker exposed';
    exception when insufficient_privilege then checks := checks + 1; end;
    perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role','authenticated','is_anonymous',false)::text, true);
    begin perform public.admin_grant('b@x.com', 'premium', 30, null); raise exception 'student admin';
    exception when insufficient_privilege then checks := checks + 1; end;
    if (select ai_credits from public.my_plan()) <> 8 or (select count(*) from public.my_orders()) <> 4 then raise exception 'my orders'; end if; checks := checks + 1;
    reset role;
    -- Taxa por serviço do premium (R$ 3) no sinal.
    insert into public.pro_services(professional_id, name, duration_min, price_cents, deposit_percent) values (pro, 'Aula', 60, 10000, 50) returning id into svc;
    insert into public.appointments(professional_id, student_id, service_id, service_name, mode, starts_at, ends_at, price_cents, deposit_percent, deposit_cents, status, origin)
     values (pro, a1, svc, 'Aula', 'presencial', now() + interval '2 days', now() + interval '2 days 1 hour', 10000, 50, 5000, 'aguardando_sinal', 'aluno') returning id into ap;
    if (select fee_cents from public.pay_worker_checkout_info(ap, a1)) <> 300 then raise exception 'fee'; end if; checks := checks + 1;
    if checks <> 24 then raise exception 'unexpected check count %', checks; end if;
    raise sqlstate 'W3690' using message = '24 plan checks passed; rolling back fixtures';
  exception when sqlstate 'W3690' then null;
  end;
end $test$;
-- SQL 52: o Básico do parceiro tem agenda.
do $t$ begin
 if not exists (select 1 from public.plan_catalog where audience = 'parceiro' and tier = 'basico' and 'agenda' = any(features)) then raise exception 'basic agenda'; end if;
end $t$;
