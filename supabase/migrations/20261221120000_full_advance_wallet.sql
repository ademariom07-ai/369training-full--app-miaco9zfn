-- SQL 63. Sinal inteiro pelo app também com o parceiro SEM Mercado Pago (rodar depois do 61 e do 62).
--  * O aluno paga o sinal todo por Pix ou cartão à 369. A 369 fica com R$ 1 (a reserva, dentro do preço) e o resto vai para a
--    CARTEIRA do parceiro, que saca por Pix. O horário confirma sozinho.
--  * Parceiro cancela: tudo o que o aluno pagou volta para a carteira do aluno e sai da carteira do parceiro.
--  * Aluno cancela dentro do prazo do parceiro ("cancelar sem perder o sinal até X horas"): o sinal volta para a carteira do aluno
--    (menos a reserva de R$ 1) e sai da do parceiro. Fora do prazo, o parceiro fica com o sinal.
--  * Sinal pago pelo app dessa forma também vale +1 ponto ao aluno quando a aula é concluída.

alter table public.platform_orders add column if not exists fee_cents integer check (fee_cents is null or fee_cents >= 0);

-- Quanto o aluno pagou e quanto disso é da 369 (pedido de agendamento: fee_cents; pedidos antigos, só reserva: o valor todo).
create or replace function wellness_private.appointment_paid(p_appointment uuid) returns table (paid_cents bigint, fee_cents bigint)
 language sql stable security definer set search_path = '' as $fn$
 select coalesce((select sum(p.amount_cents) from public.payments p where p.appointment_id = p_appointment and p.status = 'pago'), 0)::bigint
  + coalesce((select sum(o.amount_cents) from public.platform_orders o where o.appointment_id = p_appointment and o.kind = 'agendamento' and o.status = 'pago'), 0)::bigint,
  coalesce((select sum(p.fee_cents) from public.payments p where p.appointment_id = p_appointment and p.status = 'pago'), 0)::bigint
  + coalesce((select sum(coalesce(o.fee_cents, o.amount_cents)) from public.platform_orders o where o.appointment_id = p_appointment and o.kind = 'agendamento' and o.status = 'pago'), 0)::bigint
$fn$;
revoke all on function wellness_private.appointment_paid(uuid) from public, anon, authenticated;

-- Quanto o aluno ainda paga pelo app à 369: o sinal todo (parceiro sem Mercado Pago) ou só a reserva (sinal até R$ 1).
-- Parceiro com Mercado Pago e sinal acima da reserva: 0 (paga o sinal direto ao parceiro).
create or replace function wellness_private.advance_due(x public.appointments) returns integer
 language plpgsql stable security definer set search_path = '' as $fn$
declare s record; online boolean := wellness_private.pro_online_provider(x.professional_id) is not null;
begin
 if x.status <> 'aguardando_sinal' or x.starts_at <= now() then return 0; end if;
 select * into s from wellness_private.appointment_paid(x.id);
 if online and x.deposit_cents > x.booking_fee_cents then return 0; end if;
 return greatest(0, greatest(x.deposit_cents, x.booking_fee_cents) - s.paid_cents, x.booking_fee_cents - s.fee_cents)::int;
end $fn$;
revoke all on function wellness_private.advance_due(public.appointments) from public, anon, authenticated;

-- Pedido do sinal/reserva pago à 369.
create or replace function public.booking_worker_order(p_appointment uuid, p_student uuid)
 returns table (order_id uuid, amount_cents integer, title text, payer_email text)
 language plpgsql security definer set search_path = '' as $fn$
declare x public.appointments; s record; due integer; fee integer; oid uuid;
begin
 select * into x from public.appointments a where a.id = p_appointment and a.student_id = p_student for update;
 if not found then return; end if;
 due := wellness_private.advance_due(x);
 if due <= 0 then return; end if;
 select * into s from wellness_private.appointment_paid(x.id);
 fee := least(due, greatest(0, x.booking_fee_cents - s.fee_cents))::int;
 update public.platform_orders set status = 'cancelado', updated_at = now() where appointment_id = x.id and kind = 'agendamento' and status = 'pendente';
 insert into public.platform_orders (user_id, kind, amount_cents, fee_cents, provider, appointment_id) values (p_student, 'agendamento', due, fee, 'mercadopago', x.id) returning id into oid;
 return query select oid, due, case when due > fee then 'Sinal — ' else 'Reserva — ' end || x.service_name, (select to_jsonb(u)->>'email' from auth.users u where u.id = p_student);
end $fn$;
revoke all on function public.booking_worker_order(uuid,uuid) from public, anon, authenticated;
grant execute on function public.booking_worker_order(uuid,uuid) to service_role;

-- ALUNO: opções de pagamento. booking_due = há valor a pagar à 369 (advance_cents).
drop function if exists public.my_payment_options();
drop function if exists wellness_private.my_payment_options();
create function wellness_private.my_payment_options()
 returns table (appointment_id uuid, can_pay_online boolean, paid boolean, pending_url text, can_pay_full boolean, full_cents integer, paid_cents integer,
  booking_fee_cents integer, booking_due boolean, partner_online boolean, advance_cents integer)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 return query select x.id,
  x.status = 'aguardando_sinal' and x.deposit_cents > s.paid_cents and x.deposit_cents > x.booking_fee_cents and x.starts_at > now()
   and wellness_private.pro_online_provider(x.professional_id) is not null,
  x.deposit_cents > 0 and s.paid_cents >= x.deposit_cents,
  (select p.checkout_url from public.payments p where p.appointment_id = x.id and p.status = 'pendente' and p.created_at > now() - interval '30 minutes' order by p.created_at desc limit 1),
  wellness_private.can_pay_full(x), greatest(0, x.price_cents - s.paid_cents)::int, s.paid_cents::int,
  x.booking_fee_cents, wellness_private.advance_due(x) > 0,
  wellness_private.pro_online_provider(x.professional_id) is not null, wellness_private.advance_due(x)
  from public.appointments x cross join lateral wellness_private.appointment_paid(x.id) s
  where x.student_id = actor and x.price_cents > 0 and x.starts_at > now() - interval '30 days';
end $fn$;
create function public.my_payment_options()
 returns table (appointment_id uuid, can_pay_online boolean, paid boolean, pending_url text, can_pay_full boolean, full_cents integer, paid_cents integer,
  booking_fee_cents integer, booking_due boolean, partner_online boolean, advance_cents integer)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.my_payment_options()$$;
revoke all on function wellness_private.my_payment_options(), public.my_payment_options() from public, anon, authenticated;
grant execute on function wellness_private.my_payment_options(), public.my_payment_options() to authenticated;

-- Aluno cancela: dentro do prazo, o sinal pago pela 369 volta (menos a reserva) e sai da carteira do parceiro.
create or replace function wellness_private.cancel_my_appointment(p_id uuid, p_reason text) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); x public.appointments; v_reason text := nullif(btrim(coalesce(p_reason,'')), ''); hrs integer; repasse bigint; quando text;
begin
 select * into x from public.appointments a where a.id = p_id and a.student_id = actor for update;
 if not found then raise exception using errcode = '42501', message = 'Agendamento indisponível.'; end if;
 if x.status not in ('aguardando_sinal','confirmado') or x.starts_at <= now() or char_length(coalesce(v_reason,'')) > 300 then
  raise exception using errcode = '22023', message = 'Este agendamento não pode mais ser cancelado.'; end if;
 update public.appointments set status = 'cancelado', cancel_reason = v_reason, cancelled_by = actor, updated_at = now() where id = p_id;
 quando := to_char(x.starts_at at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24"h"');
 hrs := coalesce((select s.cancel_hours from public.pro_agenda_settings s where s.professional_id = x.professional_id), 24);
 if x.starts_at - now() >= make_interval(hours => hrs) then
  repasse := coalesce((select sum(o.amount_cents - coalesce(o.fee_cents, o.amount_cents)) from public.platform_orders o where o.appointment_id = x.id and o.kind = 'agendamento' and o.status = 'pago'), 0);
  if repasse > 0 then
   perform wellness_private.wallet_add(actor, 'credito', repasse, 'Sinal devolvido: ' || x.service_name || ' (' || quando || ') cancelada no prazo', 'reserva:' || x.id, x.id, null);
   perform wellness_private.wallet_add(x.professional_id, 'credito', -repasse, 'Sinal devolvido ao aluno: ' || x.service_name || ' (' || quando || ') cancelada no prazo', 'estorno_sinal:' || x.id, x.id, null);
  end if;
 end if;
 perform wellness_private.push_enqueue(x.professional_id, 'agenda', 'Agendamento cancelado pelo aluno',
  x.service_name || ' em ' || quando || coalesce('. ' || v_reason, '.'), '/acesso#agenda');
end $fn$;

create or replace function wellness_private.pro_set_appointment(p_id uuid, p_status text, p_reason text) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_partner(); x public.appointments; v_reason text := nullif(btrim(coalesce(p_reason,'')), ''); s record; due bigint; quando text; reserva bigint; repasse bigint;
begin
 select * into x from public.appointments a where a.id = p_id and a.professional_id = actor for update;
 if not found then raise exception using errcode = '42501', message = 'Agendamento indisponível.'; end if;
 if char_length(coalesce(v_reason,'')) > 300 or not (
  (x.status = 'aguardando_sinal' and p_status in ('confirmado','cancelado')) or
  (x.status = 'confirmado' and (p_status = 'cancelado' or (p_status in ('concluido','faltou') and x.starts_at <= now())))) then
  raise exception using errcode = '22023', message = 'Mudança não permitida para este agendamento.'; end if;
 update public.appointments set status = p_status, updated_at = now(),
  cancel_reason = case when p_status = 'cancelado' then v_reason else cancel_reason end, cancelled_by = case when p_status = 'cancelado' then actor else cancelled_by end
  where id = p_id;
 quando := to_char(x.starts_at at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24"h"');
 if p_status = 'concluido' then
  select * into s from wellness_private.appointment_paid(x.id);
  due := wellness_private.service_fee_for(actor) - s.fee_cents;
  if due > 0 then
   perform wellness_private.wallet_add(actor, 'tarifa', -due, 'Tarifa 369: ' || x.service_name || ' (' || quando || ')', 'tarifa:' || x.id, x.id, null);
  end if;
 end if;
 if p_status = 'cancelado' then
  -- Tudo o que o aluno pagou à 369 volta para a carteira dele; a parte que tinha ido para a carteira do parceiro sai dela.
  reserva := coalesce((select sum(o.amount_cents) from public.platform_orders o where o.appointment_id = x.id and o.kind = 'agendamento' and o.status = 'pago'), 0);
  repasse := coalesce((select sum(o.amount_cents - coalesce(o.fee_cents, o.amount_cents)) from public.platform_orders o where o.appointment_id = x.id and o.kind = 'agendamento' and o.status = 'pago'), 0);
  if reserva > 0 then
   perform wellness_private.wallet_add(x.student_id, 'credito', reserva, 'Devolvido: ' || x.service_name || ' (' || quando || ') cancelada pelo profissional', 'reserva:' || x.id, x.id, null);
  end if;
  if repasse > 0 then
   perform wellness_private.wallet_add(actor, 'credito', -repasse, 'Sinal devolvido ao aluno: ' || x.service_name || ' (' || quando || ') cancelada por você', 'estorno_sinal:' || x.id, x.id, null);
  end if;
 end if;
 if p_status in ('confirmado','cancelado') then
  perform wellness_private.push_enqueue(x.student_id, 'agenda', case when p_status = 'confirmado' then 'Agendamento confirmado' else 'Agendamento cancelado' end,
   x.service_name || ' em ' || quando || case when p_status = 'cancelado' and v_reason is not null then '. ' || v_reason else '.' end, '/acesso#agenda');
 end if;
end $fn$;

create or replace function public.plan_worker_result(p_order uuid, p_provider text, p_payment_id text, p_status text, p_amount_cents integer) returns text
 language plpgsql security definer set search_path = '' as $fn$
declare o public.platform_orders; start_at timestamptz; x public.appointments; ready boolean; quando text; who text; s record;
begin
 select * into o from public.platform_orders z where z.id = p_order for update;
 if not found or p_status not in ('pago','recusado','cancelado','estornado','pendente') then return 'ignorado'; end if;
 if o.status = 'pago' and p_status <> 'estornado' then return 'pago'; end if;
 if p_status = 'pago' and p_amount_cents >= o.amount_cents then
  if o.kind = 'plano' then
   start_at := greatest(now(), coalesce((select max(z.ends_at) from public.platform_orders z where z.user_id = o.user_id and z.kind = 'plano' and z.status = 'pago' and z.tier = o.tier and z.ends_at > now()), now()));
   update public.platform_orders set status = 'pago', provider = p_provider, provider_payment_id = p_payment_id, paid_at = now(), updated_at = now(),
    starts_at = start_at, ends_at = start_at + make_interval(days => o.days) where id = o.id;
   perform wellness_private.push_enqueue(o.user_id, 'plano', 'Plano ativado', 'Seu plano foi ativado. Aproveite!', '/acesso#plano');
  elsif o.kind = 'creditos' then
   update public.platform_orders set status = 'pago', provider = p_provider, provider_payment_id = p_payment_id, paid_at = now(), updated_at = now() where id = o.id;
   insert into wellness_private.ai_credits (user_id, balance) values (o.user_id, o.credits) on conflict (user_id) do update set balance = wellness_private.ai_credits.balance + excluded.balance;
  else
   update public.platform_orders set status = 'pago', provider = p_provider, provider_payment_id = p_payment_id, paid_at = now(), updated_at = now() where id = o.id;
   select * into x from public.appointments a where a.id = o.appointment_id for update;
   if found then
    -- Sinal pago pela 369: a parte do parceiro vai para a carteira dele.
    if o.amount_cents - coalesce(o.fee_cents, o.amount_cents) > 0 then
     perform wellness_private.wallet_add(x.professional_id, 'credito', o.amount_cents - coalesce(o.fee_cents, o.amount_cents),
      'Sinal recebido pelo app: ' || x.service_name || ' (' || to_char(x.starts_at at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24"h"') || ')', 'sinal:' || o.id, x.id, null);
    end if;
    quando := to_char(x.starts_at at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24"h"');
    who := coalesce((select p.display_name from public.profiles p where p.id = x.student_id), 'Aluno');
    ready := x.status = 'aguardando_sinal' and wellness_private.appointment_ready(x.id);
    if ready then
     update public.appointments set status = 'confirmado', updated_at = now() where id = x.id;
     perform wellness_private.push_enqueue(x.student_id, 'agenda', 'Horário confirmado', x.service_name || ' em ' || quando || '.', '/acesso#agenda');
     perform wellness_private.push_enqueue(x.professional_id, 'agenda', 'Novo horário confirmado', who || ' pagou ' || case when o.amount_cents > coalesce(o.fee_cents, o.amount_cents) then 'o sinal' else 'a reserva' end || ' de ' || x.service_name || ' (' || quando || ')'
      || case when o.amount_cents > coalesce(o.fee_cents, o.amount_cents) then '. O valor está na sua Carteira.' else '.' end, '/acesso#agenda');
    elsif x.status = 'aguardando_sinal' then
     select * into s from wellness_private.appointment_paid(x.id);
     perform wellness_private.push_enqueue(x.professional_id, 'agenda', 'Reserva paga', who || ' pagou a reserva de ' || x.service_name || ' (' || quando || '). Falta o restante do sinal: R$ '
      || replace(to_char(greatest(0, x.deposit_cents - s.paid_cents) / 100.0, 'FM999999990.00'), '.', ',') || '. Confirme quando receber.', '/acesso#agenda');
    end if;
   end if;
  end if;
  return 'pago';
 end if;
 if p_status in ('estornado','recusado','cancelado') then
  update public.platform_orders set status = p_status, provider_payment_id = coalesce(provider_payment_id, p_payment_id), updated_at = now(),
   ends_at = case when p_status = 'estornado' then least(ends_at, now()) else ends_at end where id = o.id;
  if p_status = 'estornado' and o.status = 'pago' and o.kind = 'creditos' then
   update wellness_private.ai_credits set balance = greatest(balance - o.credits, 0) where user_id = o.user_id;
  end if;
 end if;
 return case when p_status = 'pago' then 'valor_incorreto' else p_status end;
end $fn$;
revoke all on function public.plan_worker_result(uuid,text,text,text,integer) from public, anon, authenticated;
grant execute on function public.plan_worker_result(uuid,text,text,text,integer) to service_role;

create or replace function wellness_private.points_of(p_user uuid, p_month date)
 returns table (audience text, tier text, coefficient numeric, services numeric, referrals integer, rating numeric, months integer, points numeric, bonus numeric)
 language plpgsql stable security definer set search_path = '' as $fn$
declare e record; c public.plan_catalog; m0 timestamptz; m1 timestamptz; created timestamptz; svc numeric := 0; refs integer; rat numeric; mon integer; pro uuid; bon numeric := 0;
 cap integer := coalesce(nullif(wellness_private.setting('pontos_teto_indicacoes', '0'), '')::int, 0); mult integer;
begin
 select * into e from wellness_private.effective_plan(p_user);
 if e.audience is null or e.source = 'admin' then return; end if;
 select * into c from public.plan_catalog x where x.audience = e.audience and x.tier = e.tier;
 m0 := p_month::timestamp at time zone 'America/Sao_Paulo';
 m1 := (p_month + interval '1 month')::timestamp at time zone 'America/Sao_Paulo';
 select p.created_at into created from public.profiles p where p.id = p_user;
 rat := coalesce((select s.average from wellness_private.review_stats(p_user) s), 5);
 mon := greatest(0, (extract(year from age(least(m1, now()), created)) * 12 + extract(month from age(least(m1, now()), created)))::int) + 1;
 refs := (select count(*)::int from public.referrals r where r.referrer_id = p_user and r.created_at >= m0 and r.created_at < m1);
 mult := greatest(1, case when cap > 0 then least(refs, cap) else refs end);
 if e.tier <> 'gratis' then
  if e.audience = 'parceiro' then
   svc := coalesce(c.fixed_services, (select count(*) from public.appointments a where a.professional_id = p_user and a.status = 'concluido'
    and a.starts_at >= m0 and a.starts_at < m1
    and exists (select 1 from public.reviews v where v.reviewer_id = a.student_id and v.reviewee_id = p_user and not v.hidden and v.created_at >= a.starts_at)));
  else
   select l.professional_id into pro from public.student_professional_links l where l.student_id = p_user and l.state = 'active';
   if pro is not null then
    svc := (select count(*) from public.appointments a where a.student_id = p_user and a.professional_id = pro and a.status = 'concluido' and a.starts_at >= m0 and a.starts_at < m1);
   else
    svc := floor((coalesce((select sum(o.amount_cents) from public.platform_orders o where o.user_id = p_user and o.status = 'pago' and o.provider <> 'admin' and o.kind in ('plano','creditos') and o.paid_at >= m0 and o.paid_at < m1), 0)
     + coalesce((select sum(k.price_cents) from public.content_grants g join public.professional_contents k on k.id = g.content_id
        where g.user_id = p_user and k.price_cents > 0 and g.created_at >= m0 and g.created_at < m1), 0)) / 100.0);
   end if;
  end if;
 end if;
 -- Aluno: +1 por aula concluída no mês que ele pagou pelo app (Pix ou cartão: ao parceiro ou o sinal pela 369; só a reserva de R$ 1 não conta).
 if e.audience = 'aluno' then
  bon := (select count(*) from public.appointments a where a.student_id = p_user and a.status = 'concluido' and a.starts_at >= m0 and a.starts_at < m1
   and (exists (select 1 from public.payments y where y.appointment_id = a.id and y.status = 'pago')
    or exists (select 1 from public.platform_orders o where o.appointment_id = a.id and o.kind = 'agendamento' and o.status = 'pago' and o.amount_cents > coalesce(o.fee_cents, o.amount_cents))));
 end if;
 return query select e.audience, e.tier, coalesce(c.coefficient, 0), svc, refs, rat, mon,
  round(coalesce(c.coefficient, 0) * svc * mult + rat + mon + bon, 2), bon;
end $fn$;
revoke all on function wellness_private.points_of(uuid, date) from public, anon, authenticated;

notify pgrst, 'reload schema';
