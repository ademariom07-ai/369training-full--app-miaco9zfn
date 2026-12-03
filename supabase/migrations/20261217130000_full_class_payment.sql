-- SQL 59. Aula inteira paga online, com a taxa da 369 descontada (split do Mercado Pago).
--  * O aluno pode pagar a aula inteira (ou o que falta, se já pagou o sinal) pelo app, em Pix ou cartão.
--  * A taxa da 369 é a taxa por serviço do plano do parceiro (cobrada uma vez por aula: se já foi no sinal, não cobra de novo).
--    Sem taxa no plano, vale a comissão em % do admin.
--  * O dinheiro cai direto na conta do parceiro, já sem a taxa. O parceiro vê o extrato: pago, taxa 369 e líquido.

alter table public.payments add column if not exists kind text not null default 'sinal' check (kind in ('sinal','aula'));

-- Quanto o aluno já pagou (e quanto de taxa já foi cobrado) num agendamento.
create or replace function wellness_private.appointment_paid(p_appointment uuid) returns table (paid_cents bigint, fee_cents bigint)
 language sql stable security definer set search_path = '' as $fn$
 select coalesce(sum(p.amount_cents), 0)::bigint, coalesce(sum(p.fee_cents), 0)::bigint from public.payments p where p.appointment_id = p_appointment and p.status = 'pago'
$fn$;
revoke all on function wellness_private.appointment_paid(uuid) from public, anon, authenticated;

-- Pode pagar a aula online? (parceiro recebe online, aula não cancelada, até 7 dias depois do horário, falta pagar)
create or replace function wellness_private.can_pay_full(x public.appointments) returns boolean
 language sql stable security definer set search_path = '' as $fn$
 select x.status in ('aguardando_sinal','confirmado','concluido') and x.price_cents > 0 and x.starts_at > now() - interval '7 days'
  and wellness_private.pro_online_provider(x.professional_id) is not null
  and (select s.paid_cents from wellness_private.appointment_paid(x.id) s) < x.price_cents
$fn$;
revoke all on function wellness_private.can_pay_full(public.appointments) from public, anon, authenticated;

-- ALUNO: opções de pagamento de cada agendamento.
drop function if exists public.my_payment_options();
drop function if exists wellness_private.my_payment_options();
create function wellness_private.my_payment_options()
 returns table (appointment_id uuid, can_pay_online boolean, paid boolean, pending_url text, can_pay_full boolean, full_cents integer, paid_cents integer)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 return query select x.id,
  x.status = 'aguardando_sinal' and x.deposit_cents > 0 and x.starts_at > now() and wellness_private.pro_online_provider(x.professional_id) is not null,
  x.deposit_cents > 0 and s.paid_cents >= x.deposit_cents,
  (select p.checkout_url from public.payments p where p.appointment_id = x.id and p.status = 'pendente' and p.created_at > now() - interval '30 minutes' order by p.created_at desc limit 1),
  wellness_private.can_pay_full(x), greatest(0, x.price_cents - s.paid_cents)::int, s.paid_cents::int
  from public.appointments x cross join lateral wellness_private.appointment_paid(x.id) s
  where x.student_id = actor and x.price_cents > 0 and x.starts_at > now() - interval '30 days';
end $fn$;
create function public.my_payment_options()
 returns table (appointment_id uuid, can_pay_online boolean, paid boolean, pending_url text, can_pay_full boolean, full_cents integer, paid_cents integer)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.my_payment_options()$$;
revoke all on function wellness_private.my_payment_options(), public.my_payment_options() from public, anon, authenticated;
grant execute on function wellness_private.my_payment_options(), public.my_payment_options() to authenticated;

-- PARCEIRO: extrato dos pagamentos online do mês (valor pago, taxa da 369 e o que caiu na conta).
create or replace function wellness_private.my_payment_statement(p_month date)
 returns table (payment_id uuid, paid_at timestamptz, student_name text, service_name text, starts_at timestamptz, kind text, status text,
  amount_cents integer, fee_cents integer, net_cents integer)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_partner(); m date := date_trunc('month', coalesce(p_month, wellness_private.month_sp()))::date;
begin
 return query select p.id, p.paid_at, coalesce(s.display_name, 'Aluno'), a.service_name, a.starts_at, p.kind, p.status, p.amount_cents, p.fee_cents, p.amount_cents - p.fee_cents
  from public.payments p join public.appointments a on a.id = p.appointment_id left join public.profiles s on s.id = p.student_id
  where p.professional_id = actor and p.status in ('pago','estornado') and p.paid_at is not null
   and p.paid_at >= m::timestamp at time zone 'America/Sao_Paulo' and p.paid_at < (m + interval '1 month')::timestamp at time zone 'America/Sao_Paulo'
  order by p.paid_at desc limit 500;
end $fn$;
create or replace function public.my_payment_statement(p_month date)
 returns table (payment_id uuid, paid_at timestamptz, student_name text, service_name text, starts_at timestamptz, kind text, status text,
  amount_cents integer, fee_cents integer, net_cents integer)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.my_payment_statement(p_month)$$;
revoke all on function wellness_private.my_payment_statement(date), public.my_payment_statement(date) from public, anon, authenticated;
grant execute on function wellness_private.my_payment_statement(date), public.my_payment_statement(date) to authenticated;

-- EDGE FUNCTION "pagamentos" (só service_role) ------------------------------------------------------------------
-- Dados para cobrar a aula inteira (ou o que falta).
create or replace function public.pay_worker_full_info(p_appointment uuid, p_student uuid)
 returns table (professional_id uuid, provider text, service_name text, professional_name text, starts_at timestamptz, amount_cents integer, fee_cents integer, student_email text)
 language plpgsql stable security definer set search_path = '' as $fn$
declare x public.appointments; s record; per integer; pct integer := coalesce((select v.value::int from wellness_private.app_settings v where v.key = 'comissao_sinal_percent'), 0); due integer;
begin
 select * into x from public.appointments a where a.id = p_appointment and a.student_id = p_student;
 if not found or not wellness_private.can_pay_full(x) then return; end if;
 select * into s from wellness_private.appointment_paid(x.id);
 due := x.price_cents - s.paid_cents;
 select c.fee_per_service_cents into per from wellness_private.effective_plan(x.professional_id) e join public.plan_catalog c on c.audience = e.audience and c.tier = e.tier;
 return query select x.professional_id, wellness_private.pro_online_provider(x.professional_id), x.service_name,
  (select p.display_name from public.profiles p where p.id = x.professional_id), x.starts_at, due,
  case when coalesce(per, 0) > 0 then greatest(0, per - s.fee_cents)::int else round(due * pct / 100.0)::int end,
  (select to_jsonb(u)->>'email' from auth.users u where u.id = p_student);
end $fn$;

drop function if exists public.pay_worker_save_checkout(uuid,text,integer,integer,text,text);
create or replace function public.pay_worker_save_checkout(p_appointment uuid, p_provider text, p_amount integer, p_fee integer, p_checkout_id text, p_url text, p_kind text default 'sinal') returns uuid
 language plpgsql security definer set search_path = '' as $fn$
declare x public.appointments; result uuid;
begin
 select * into x from public.appointments a where a.id = p_appointment;
 if not found or coalesce(p_kind, 'sinal') not in ('sinal','aula') then return null; end if;
 update public.payments set status = 'cancelado', updated_at = now() where appointment_id = x.id and status = 'pendente';
 insert into public.payments (appointment_id, professional_id, student_id, provider, amount_cents, fee_cents, checkout_id, checkout_url, kind)
  values (x.id, x.professional_id, x.student_id, p_provider, p_amount, greatest(0, p_fee), left(p_checkout_id, 120), p_url, coalesce(p_kind, 'sinal')) returning id into result;
 return result;
end $fn$;

-- Resultado conferido no provedor. Com o sinal coberto, o agendamento confirma; aula paga avisa os dois.
create or replace function public.pay_worker_result(p_appointment uuid, p_provider text, p_payment_id text, p_status text, p_amount_cents integer) returns text
 language plpgsql security definer set search_path = '' as $fn$
declare x public.appointments; pay public.payments; total bigint; was text; who text; quando text;
begin
 select * into x from public.appointments a where a.id = p_appointment for update;
 if not found or p_status not in ('pago','recusado','cancelado','estornado','pendente') then return 'ignorado'; end if;
 select * into pay from public.payments p where p.provider = p_provider and p.provider_payment_id = p_payment_id;
 if not found then
  select * into pay from public.payments p where p.appointment_id = x.id and p.provider = p_provider and p.provider_payment_id is null order by p.created_at desc limit 1;
  if not found then
   insert into public.payments (appointment_id, professional_id, student_id, provider, amount_cents, status, provider_payment_id)
    values (x.id, x.professional_id, x.student_id, p_provider, greatest(p_amount_cents, 1), 'pendente', p_payment_id) returning * into pay;
  end if;
 end if;
 was := pay.status;
 update public.payments set provider_payment_id = p_payment_id, status = p_status, amount_cents = greatest(p_amount_cents, 1),
  paid_at = case when p_status = 'pago' then coalesce(paid_at, now()) else paid_at end, updated_at = now() where id = pay.id;
 if p_status <> 'pago' or was = 'pago' then return p_status; end if;
 select s.paid_cents into total from wellness_private.appointment_paid(x.id) s;
 who := coalesce((select p.display_name from public.profiles p where p.id = x.student_id), 'Aluno');
 quando := to_char(x.starts_at at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24"h"');
 if x.status = 'aguardando_sinal' and total >= x.deposit_cents then
  update public.appointments set status = 'confirmado', updated_at = now() where id = x.id;
 end if;
 if pay.kind = 'aula' then
  perform wellness_private.push_enqueue(x.student_id, 'agenda', 'Aula paga', x.service_name || ' em ' || quando || ' está paga' || case when x.status = 'aguardando_sinal' then ' e confirmada.' else '.' end, '/acesso#agenda');
  perform wellness_private.push_enqueue(x.professional_id, 'agenda', 'Pagamento recebido', who || ' pagou ' || x.service_name || ' (' || quando || '). Veja o extrato na agenda.', '/acesso#agenda');
 elsif x.status = 'aguardando_sinal' and total >= x.deposit_cents then
  perform wellness_private.push_enqueue(x.student_id, 'agenda', 'Sinal pago: horário confirmado', x.service_name || ' em ' || quando || '.', '/acesso#agenda');
  perform wellness_private.push_enqueue(x.professional_id, 'agenda', 'Sinal recebido', who || ' pagou o sinal de ' || x.service_name || ' (' || quando || ').', '/acesso#agenda');
 end if;
 return case when x.status = 'aguardando_sinal' and total >= x.deposit_cents then 'confirmado' else p_status end;
end $fn$;

revoke all on function public.pay_worker_full_info(uuid,uuid), public.pay_worker_save_checkout(uuid,text,integer,integer,text,text,text),
 public.pay_worker_result(uuid,text,text,text,integer) from public, anon, authenticated;
grant execute on function public.pay_worker_full_info(uuid,uuid), public.pay_worker_save_checkout(uuid,text,integer,integer,text,text,text),
 public.pay_worker_result(uuid,text,text,text,integer) to service_role;

notify pgrst, 'reload schema';
