-- SQL 61. Reserva de R$ 1 por agendamento, carteira (aluno e parceiro), saques por Pix e ponto extra por aula paga no app.
--  * Todo agendamento feito pelo aluno tem um adiantamento mínimo de R$ 1 (Pix ou cartão), pago à 369. Ele faz parte do
--    preço da aula (aula de R$ 100: R$ 1 à 369 + R$ 99 ao parceiro) e é a primeira parte da tarifa por serviço do parceiro.
--    Parceiro no Pro Parceiro (mensalidade fixa): sem adiantamento. Valor em app_settings 'taxa_agendamento_centavos'.
--  * Se o aluno pagar o sinal pelo app (parceiro com Mercado Pago), o R$ 1 já vai junto, no split (não paga duas vezes).
--  * Na conclusão da aula, o que faltar da tarifa do plano do parceiro (Básico R$ 1, Pro R$ 2, Premium R$ 3) sai da
--    CARTEIRA do parceiro (pode ficar negativa; o cashback seguinte cobre).
--  * Parceiro cancela uma aula com reserva paga: o R$ 1 volta como crédito na carteira do aluno.
--  * Carteira: cashback confirmado entra; tarifa sai; saque por Pix (pedido no app, pago pela 369 e marcado pelo admin).
--  * Pontos: aula concluída que o aluno pagou pelo app (Pix/cartão ao parceiro) vale +1 ponto para o aluno.

insert into wellness_private.app_settings (key, value) values ('taxa_agendamento_centavos', '100'), ('saque_minimo_centavos', '1000')
 on conflict (key) do nothing;

-- ===================== Estrutura =====================
alter table public.appointments add column if not exists booking_fee_cents integer not null default 0 check (booking_fee_cents >= 0);

alter table public.platform_orders add column if not exists appointment_id uuid references public.appointments(id) on delete set null;
do $do$ declare c record; begin
 for c in select conname from pg_constraint where conrelid = 'public.platform_orders'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%kind%' loop
  execute format('alter table public.platform_orders drop constraint %I', c.conname);
 end loop;
end $do$;
alter table public.platform_orders add constraint platform_orders_kind_check check (kind in ('plano','creditos','agendamento'));
alter table public.platform_orders add constraint platform_orders_kind_fields check ((kind = 'plano' and tier is not null and period is not null) or (kind = 'creditos' and credits is not null) or kind = 'agendamento');
create index if not exists platform_orders_appointment on public.platform_orders(appointment_id) where appointment_id is not null;

create table if not exists public.wallet_ledger (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles(id) on delete cascade,
 kind text not null check (kind in ('cashback','tarifa','credito','saque','saque_devolvido','ajuste')),
 amount_cents bigint not null check (amount_cents <> 0 and amount_cents between -100000000 and 100000000),
 description text not null check (char_length(description) between 1 and 200),
 ref text check (ref is null or char_length(ref) <= 120),
 appointment_id uuid references public.appointments(id) on delete set null,
 created_by uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default now()
);
create index if not exists wallet_ledger_user on public.wallet_ledger(user_id, created_at desc);
create unique index if not exists wallet_ledger_ref on public.wallet_ledger(user_id, kind, ref) where ref is not null;
alter table public.wallet_ledger enable row level security;
revoke all on public.wallet_ledger from public, anon, authenticated;
grant select, insert on public.wallet_ledger to service_role;

create table if not exists public.wallet_payouts (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles(id) on delete cascade,
 amount_cents bigint not null check (amount_cents > 0),
 pix_key text not null check (char_length(pix_key) between 3 and 140),
 status text not null default 'pendente' check (status in ('pendente','pago','recusado')),
 note text check (note is null or char_length(note) <= 300),
 created_at timestamptz not null default now(), decided_at timestamptz, decided_by uuid references public.profiles(id) on delete set null
);
create index if not exists wallet_payouts_user on public.wallet_payouts(user_id, created_at desc);
create index if not exists wallet_payouts_status on public.wallet_payouts(status, created_at);
alter table public.wallet_payouts enable row level security;
revoke all on public.wallet_payouts from public, anon, authenticated;
grant select, insert, update on public.wallet_payouts to service_role;

alter table public.points_history add column if not exists bonus numeric not null default 0;

-- ===================== Regras de valor =====================
-- Adiantamento do agendamento para este parceiro (0 no Pro Parceiro).
create or replace function wellness_private.booking_fee_for(p_pro uuid) returns integer
 language sql stable security definer set search_path = '' as $fn$
 select case when (select e.tier from wellness_private.effective_plan(p_pro) e) = 'pro_parceiro' then 0
  else greatest(0, wellness_private.setting('taxa_agendamento_centavos', '100')::int) end
$fn$;
-- Tarifa por serviço do plano do parceiro (R$ 1, 2 ou 3; 0 no Pro Parceiro).
create or replace function wellness_private.service_fee_for(p_pro uuid) returns integer
 language sql stable security definer set search_path = '' as $fn$
 select coalesce((select c.fee_per_service_cents from wellness_private.effective_plan(p_pro) e join public.plan_catalog c on c.audience = e.audience and c.tier = e.tier), 0)
$fn$;

-- Quanto o aluno já pagou num agendamento e quanto disso foi tarifa da 369: pagamentos ao parceiro (Mercado Pago)
-- + reserva paga à 369 (que faz parte do preço e é tarifa).
create or replace function wellness_private.appointment_paid(p_appointment uuid) returns table (paid_cents bigint, fee_cents bigint)
 language sql stable security definer set search_path = '' as $fn$
 select coalesce((select sum(p.amount_cents) from public.payments p where p.appointment_id = p_appointment and p.status = 'pago'), 0)::bigint
  + coalesce((select sum(o.amount_cents) from public.platform_orders o where o.appointment_id = p_appointment and o.kind = 'agendamento' and o.status = 'pago'), 0)::bigint,
  coalesce((select sum(p.fee_cents) from public.payments p where p.appointment_id = p_appointment and p.status = 'pago'), 0)::bigint
  + coalesce((select sum(o.amount_cents) from public.platform_orders o where o.appointment_id = p_appointment and o.kind = 'agendamento' and o.status = 'pago'), 0)::bigint
$fn$;
revoke all on function wellness_private.appointment_paid(uuid) from public, anon, authenticated;

-- Pronto para confirmar sozinho: sinal coberto e reserva da 369 paga.
create or replace function wellness_private.appointment_ready(p_appointment uuid) returns boolean
 language sql stable security definer set search_path = '' as $fn$
 select s.paid_cents >= x.deposit_cents and s.fee_cents >= x.booking_fee_cents
 from public.appointments x cross join lateral wellness_private.appointment_paid(x.id) s where x.id = p_appointment
$fn$;
revoke all on function wellness_private.booking_fee_for(uuid), wellness_private.service_fee_for(uuid), wellness_private.appointment_ready(uuid) from public, anon, authenticated;

-- ===================== Carteira =====================
create or replace function wellness_private.wallet_balance(p_user uuid) returns bigint
 language sql stable security definer set search_path = '' as $fn$
 select coalesce(sum(l.amount_cents), 0)::bigint from public.wallet_ledger l where l.user_id = p_user
$fn$;
create or replace function wellness_private.wallet_add(p_user uuid, p_kind text, p_amount bigint, p_description text, p_ref text, p_appointment uuid, p_by uuid)
 returns boolean language plpgsql security definer set search_path = '' as $fn$
begin
 if p_amount is null or p_amount = 0 then return false; end if;
 insert into public.wallet_ledger (user_id, kind, amount_cents, description, ref, appointment_id, created_by)
  values (p_user, p_kind, p_amount, left(p_description, 200), p_ref, p_appointment, p_by) on conflict do nothing;
 return found;
end $fn$;
revoke all on function wellness_private.wallet_balance(uuid), wellness_private.wallet_add(uuid,text,bigint,text,text,uuid,uuid) from public, anon, authenticated;

create or replace function wellness_private.my_wallet()
 returns table (balance_cents bigint, pending_payout_cents bigint, min_payout_cents integer, pix_hint text)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 return query select wellness_private.wallet_balance(actor),
  coalesce((select sum(w.amount_cents) from public.wallet_payouts w where w.user_id = actor and w.status = 'pendente'), 0)::bigint,
  wellness_private.setting('saque_minimo_centavos', '1000')::int,
  (select w.pix_key from public.wallet_payouts w where w.user_id = actor order by w.created_at desc limit 1);
end $fn$;
create or replace function wellness_private.my_wallet_entries()
 returns table (entry_id uuid, created_at timestamptz, kind text, amount_cents bigint, description text)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 return query select l.id, l.created_at, l.kind, l.amount_cents, l.description from public.wallet_ledger l where l.user_id = actor order by l.created_at desc limit 100;
end $fn$;
create or replace function wellness_private.my_payouts()
 returns table (payout_id uuid, created_at timestamptz, amount_cents bigint, pix_key text, status text, note text, decided_at timestamptz)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 return query select w.id, w.created_at, w.amount_cents, w.pix_key, w.status, w.note, w.decided_at from public.wallet_payouts w where w.user_id = actor order by w.created_at desc limit 20;
end $fn$;
-- Pede saque por Pix: o valor sai do saldo na hora (volta se o admin recusar).
create or replace function wellness_private.request_payout(p_amount_cents bigint, p_pix_key text) returns uuid
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); k text := btrim(coalesce(p_pix_key, '')); minimum integer := wellness_private.setting('saque_minimo_centavos', '1000')::int; result uuid;
begin
 if (select p.role from public.profiles p where p.id = actor) = 'admin' then raise exception using errcode = '42501', message = 'Disponível para alunos e parceiros.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(actor::text, 610));
 if char_length(k) not between 3 and 140 then raise exception using errcode = '22023', message = 'Informe a chave Pix.'; end if;
 if p_amount_cents is null or p_amount_cents < minimum then raise exception using errcode = '22023', message = 'O saque mínimo é de R$ ' || replace(to_char(minimum / 100.0, 'FM999990.00'), '.', ',') || '.'; end if;
 if exists (select 1 from public.wallet_payouts w where w.user_id = actor and w.status = 'pendente') then raise exception using errcode = '22023', message = 'Você já tem um saque em análise.'; end if;
 if p_amount_cents > wellness_private.wallet_balance(actor) then raise exception using errcode = '22023', message = 'Saldo insuficiente.'; end if;
 insert into public.wallet_payouts (user_id, amount_cents, pix_key) values (actor, p_amount_cents, k) returning id into result;
 perform wellness_private.wallet_add(actor, 'saque', -p_amount_cents, 'Saque por Pix (em análise)', 'saque:' || result, null, actor);
 return result;
end $fn$;

-- Admin: saques e ajustes.
create or replace function wellness_private.admin_payouts(p_status text)
 returns table (payout_id uuid, user_id uuid, name text, role text, amount_cents bigint, pix_key text, status text, note text, created_at timestamptz, decided_at timestamptz, balance_cents bigint)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 return query select w.id, w.user_id, p.display_name, p.role, w.amount_cents, w.pix_key, w.status, w.note, w.created_at, w.decided_at, wellness_private.wallet_balance(w.user_id)
  from public.wallet_payouts w join public.profiles p on p.id = w.user_id
  where p_status is null or w.status = p_status order by (w.status = 'pendente') desc, w.created_at desc limit 200;
end $fn$;
create or replace function wellness_private.admin_decide_payout(p_id uuid, p_paid boolean, p_note text) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin(); w public.wallet_payouts; v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
 select * into w from public.wallet_payouts x where x.id = p_id for update;
 if not found or w.status <> 'pendente' then raise exception using errcode = '22023', message = 'Este saque já foi decidido.'; end if;
 if char_length(coalesce(v_note, '')) > 300 then raise exception using errcode = '22023', message = 'Observação muito longa.'; end if;
 update public.wallet_payouts set status = case when p_paid then 'pago' else 'recusado' end, note = v_note, decided_at = now(), decided_by = actor where id = p_id;
 if p_paid then
  perform wellness_private.push_enqueue(w.user_id, 'plano', 'Saque pago', 'Enviamos R$ ' || replace(to_char(w.amount_cents / 100.0, 'FM999999990.00'), '.', ',') || ' para a sua chave Pix.', '/acesso#carteira');
 else
  perform wellness_private.wallet_add(w.user_id, 'saque_devolvido', w.amount_cents, 'Saque não realizado: valor devolvido' || coalesce(' (' || v_note || ')', ''), 'saque_devolvido:' || w.id, null, actor);
  perform wellness_private.push_enqueue(w.user_id, 'plano', 'Saque não realizado', 'O valor voltou para a sua carteira.' || coalesce(' ' || v_note, ''), '/acesso#carteira');
 end if;
end $fn$;
create or replace function wellness_private.admin_wallet_adjust(p_user uuid, p_amount_cents bigint, p_note text) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin(); v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
 if p_amount_cents is null or p_amount_cents = 0 or abs(p_amount_cents) > 10000000 or v_note is null or char_length(v_note) > 150 then
  raise exception using errcode = '22023', message = 'Informe o valor e o motivo.'; end if;
 if not exists (select 1 from public.profiles p where p.id = p_user and p.role in ('aluno','profissional')) then raise exception using errcode = '22023', message = 'Conta não encontrada.'; end if;
 perform wellness_private.wallet_add(p_user, 'ajuste', p_amount_cents, 'Ajuste da 369: ' || v_note, null, null, actor);
end $fn$;

-- ===================== Agendamento =====================
create or replace function wellness_private.create_appointment(p_pro uuid, p_student uuid, p_service uuid, p_day date, p_hour integer, p_note text, p_origin text, p_only_released boolean, p_notice integer)
 returns uuid language plpgsql security definer set search_path = '' as $fn$
declare s public.pro_services; starts timestamptz; dep integer; fee integer := 0; result uuid; st text; v_note text := nullif(btrim(coalesce(p_note,'')), '');
begin
 select * into s from public.pro_services x where x.id = p_service and x.professional_id = p_pro and x.active;
 if not found then raise exception using errcode = '22023', message = 'Serviço indisponível.'; end if;
 if p_day is null or p_hour is null or p_hour not between 0 and 23 or char_length(coalesce(v_note,'')) > 300 then raise exception using errcode = '22023', message = 'Horário inválido.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_pro::text, 369));
 if not (p_hour::smallint = any(wellness_private.agenda_free_starts(p_pro, p_day, s.duration_min, p_only_released, p_notice))) then
  raise exception using errcode = '40001', message = 'Este horário não está mais livre. Escolha outro.'; end if;
 starts := (p_day + make_time(p_hour, 0, 0)) at time zone 'America/Sao_Paulo';
 dep := round(s.price_cents * s.deposit_percent / 100.0)::int;
 -- Reserva de R$ 1 (dentro do preço) só quando o próprio aluno agenda e a aula custa pelo menos isso.
 if p_origin = 'aluno' then fee := wellness_private.booking_fee_for(p_pro); if s.price_cents < fee then fee := 0; end if; end if;
 st := case when (dep > 0 or fee > 0) and p_origin = 'aluno' then 'aguardando_sinal' else 'confirmado' end;
 insert into public.appointments (professional_id, student_id, service_id, service_name, mode, starts_at, ends_at, price_cents, deposit_percent, deposit_cents, status, origin, note, booking_fee_cents)
  values (p_pro, p_student, s.id, s.name, s.mode, starts, starts + make_interval(mins => s.duration_min), s.price_cents, s.deposit_percent, dep, st, p_origin, v_note, fee) returning id into result;
 return result;
end $fn$;
revoke all on function wellness_private.create_appointment(uuid,uuid,uuid,date,integer,text,text,boolean,integer) from public, anon, authenticated;

-- Parceiro muda a situação. Concluída: o que faltar da tarifa do plano sai da carteira. Cancelada por ele: a reserva paga volta ao aluno.
create or replace function wellness_private.pro_set_appointment(p_id uuid, p_status text, p_reason text) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_partner(); x public.appointments; v_reason text := nullif(btrim(coalesce(p_reason,'')), ''); s record; due bigint; quando text; reserva bigint;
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
  reserva := coalesce((select sum(o.amount_cents) from public.platform_orders o where o.appointment_id = x.id and o.kind = 'agendamento' and o.status = 'pago'), 0);
  if reserva > 0 then
   perform wellness_private.wallet_add(x.student_id, 'credito', reserva, 'Reserva devolvida: ' || x.service_name || ' (' || quando || ') cancelada pelo profissional', 'reserva:' || x.id, x.id, null);
  end if;
 end if;
 if p_status in ('confirmado','cancelado') then
  perform wellness_private.push_enqueue(x.student_id, 'agenda', case when p_status = 'confirmado' then 'Agendamento confirmado' else 'Agendamento cancelado' end,
   x.service_name || ' em ' || quando || case when p_status = 'cancelado' and v_reason is not null then '. ' || v_reason else '.' end, '/acesso#agenda');
 end if;
end $fn$;

drop function if exists public.pro_appointments(date, date);
drop function if exists wellness_private.pro_appointments(date, date);
create function wellness_private.pro_appointments(p_from date, p_to date)
 returns table (appointment_id uuid, student_id uuid, student_name text, service_name text, mode text, starts_at timestamptz, ends_at timestamptz,
  price_cents integer, deposit_cents integer, status text, origin text, note text, cancel_reason text, booking_fee_cents integer, paid_cents integer, booking_paid boolean)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_partner();
begin
 if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then raise exception using errcode = '22023', message = 'Período inválido.'; end if;
 return query select x.id, x.student_id, p.display_name, x.service_name, x.mode, x.starts_at, x.ends_at, x.price_cents, x.deposit_cents, x.status, x.origin, x.note, x.cancel_reason,
  x.booking_fee_cents, s.paid_cents::int, x.booking_fee_cents > 0 and s.fee_cents >= x.booking_fee_cents
  from public.appointments x join public.profiles p on p.id = x.student_id cross join lateral wellness_private.appointment_paid(x.id) s
  where x.professional_id = actor and x.starts_at >= (p_from::timestamp at time zone 'America/Sao_Paulo') and x.starts_at < ((p_to + 1)::timestamp at time zone 'America/Sao_Paulo')
  order by x.starts_at;
end $fn$;
create function public.pro_appointments(p_from date, p_to date)
 returns table (appointment_id uuid, student_id uuid, student_name text, service_name text, mode text, starts_at timestamptz, ends_at timestamptz,
  price_cents integer, deposit_cents integer, status text, origin text, note text, cancel_reason text, booking_fee_cents integer, paid_cents integer, booking_paid boolean)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.pro_appointments(p_from, p_to)$$;

-- ALUNO: opções de pagamento (agora com a reserva de R$ 1).
drop function if exists public.my_payment_options();
drop function if exists wellness_private.my_payment_options();
create function wellness_private.my_payment_options()
 returns table (appointment_id uuid, can_pay_online boolean, paid boolean, pending_url text, can_pay_full boolean, full_cents integer, paid_cents integer,
  booking_fee_cents integer, booking_due boolean, partner_online boolean)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 return query select x.id,
  x.status = 'aguardando_sinal' and x.deposit_cents > s.paid_cents and x.starts_at > now() and wellness_private.pro_online_provider(x.professional_id) is not null,
  x.deposit_cents > 0 and s.paid_cents >= x.deposit_cents,
  (select p.checkout_url from public.payments p where p.appointment_id = x.id and p.status = 'pendente' and p.created_at > now() - interval '30 minutes' order by p.created_at desc limit 1),
  wellness_private.can_pay_full(x), greatest(0, x.price_cents - s.paid_cents)::int, s.paid_cents::int,
  x.booking_fee_cents, x.status = 'aguardando_sinal' and x.starts_at > now() and s.fee_cents < x.booking_fee_cents,
  wellness_private.pro_online_provider(x.professional_id) is not null
  from public.appointments x cross join lateral wellness_private.appointment_paid(x.id) s
  where x.student_id = actor and x.price_cents > 0 and x.starts_at > now() - interval '30 days';
end $fn$;
create function public.my_payment_options()
 returns table (appointment_id uuid, can_pay_online boolean, paid boolean, pending_url text, can_pay_full boolean, full_cents integer, paid_cents integer,
  booking_fee_cents integer, booking_due boolean, partner_online boolean)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.my_payment_options()$$;

-- ===================== Função "pagamentos" (só service_role) =====================
-- Sinal pago ao parceiro: cobra o que falta do sinal; a taxa no split cobre pelo menos a reserva (não cobra duas vezes).
create or replace function public.pay_worker_checkout_info(p_appointment uuid, p_student uuid)
 returns table (professional_id uuid, provider text, service_name text, professional_name text, starts_at timestamptz, deposit_cents integer, fee_cents integer, student_email text)
 language plpgsql stable security definer set search_path = '' as $fn$
declare x public.appointments; s record; pct integer := coalesce((select v.value::int from wellness_private.app_settings v where v.key = 'comissao_sinal_percent'), 0); per integer; due integer; fee integer;
begin
 select * into x from public.appointments a where a.id = p_appointment and a.student_id = p_student;
 if not found or x.status <> 'aguardando_sinal' or x.starts_at <= now() or x.deposit_cents <= 0 then return; end if;
 if exists (select 1 from public.payments p where p.appointment_id = x.id and p.status = 'pago') then return; end if;
 select * into s from wellness_private.appointment_paid(x.id);
 due := x.deposit_cents - s.paid_cents;
 if due <= 0 then return; end if;
 per := wellness_private.service_fee_for(x.professional_id);
 fee := greatest(case when per > 0 then per else round(due * pct / 100.0)::int end, x.booking_fee_cents) - s.fee_cents;
 return query select x.professional_id, wellness_private.pro_online_provider(x.professional_id), x.service_name,
  (select p.display_name from public.profiles p where p.id = x.professional_id), x.starts_at, due, greatest(0, fee)::int,
  (select to_jsonb(u)->>'email' from auth.users u where u.id = p_student);
end $fn$;

-- Resultado conferido no provedor (com a verificação do dono, SQL 60). Confirma quando o sinal e a reserva estiverem cobertos.
create or replace function public.pay_worker_result(p_appointment uuid, p_provider text, p_payment_id text, p_status text, p_amount_cents integer, p_pro uuid default null) returns text
 language plpgsql security definer set search_path = '' as $fn$
declare x public.appointments; pay public.payments; was text; who text; quando text; ready boolean;
begin
 select * into x from public.appointments a where a.id = p_appointment for update;
 if not found or p_status not in ('pago','recusado','cancelado','estornado','pendente') then return 'ignorado'; end if;
 if p_pro is not null and x.professional_id <> p_pro then return 'ignorado'; end if;
 select * into pay from public.payments p where p.provider = p_provider and p.provider_payment_id = p_payment_id;
 if found and pay.appointment_id <> x.id then return 'ignorado'; end if;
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
 ready := x.status = 'aguardando_sinal' and wellness_private.appointment_ready(x.id);
 who := coalesce((select p.display_name from public.profiles p where p.id = x.student_id), 'Aluno');
 quando := to_char(x.starts_at at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24"h"');
 if ready then update public.appointments set status = 'confirmado', updated_at = now() where id = x.id; end if;
 if pay.kind = 'aula' then
  perform wellness_private.push_enqueue(x.student_id, 'agenda', 'Aula paga', x.service_name || ' em ' || quando || ' está paga' || case when ready then ' e confirmada.' else '.' end, '/acesso#agenda');
  perform wellness_private.push_enqueue(x.professional_id, 'agenda', 'Pagamento recebido', who || ' pagou ' || x.service_name || ' (' || quando || '). Veja o extrato na agenda.', '/acesso#agenda');
 elsif ready then
  perform wellness_private.push_enqueue(x.student_id, 'agenda', 'Sinal pago: horário confirmado', x.service_name || ' em ' || quando || '.', '/acesso#agenda');
  perform wellness_private.push_enqueue(x.professional_id, 'agenda', 'Sinal recebido', who || ' pagou o sinal de ' || x.service_name || ' (' || quando || ').', '/acesso#agenda');
 end if;
 return case when ready then 'confirmado' else p_status end;
end $fn$;

-- Pedido da reserva (paga à 369).
create or replace function public.booking_worker_order(p_appointment uuid, p_student uuid)
 returns table (order_id uuid, amount_cents integer, title text, payer_email text)
 language plpgsql security definer set search_path = '' as $fn$
declare x public.appointments; s record; due integer; oid uuid;
begin
 select * into x from public.appointments a where a.id = p_appointment and a.student_id = p_student for update;
 if not found or x.status <> 'aguardando_sinal' or x.starts_at <= now() or x.booking_fee_cents <= 0 then return; end if;
 select * into s from wellness_private.appointment_paid(x.id);
 due := x.booking_fee_cents - s.fee_cents;
 if due <= 0 then return; end if;
 update public.platform_orders set status = 'cancelado', updated_at = now() where appointment_id = x.id and kind = 'agendamento' and status = 'pendente';
 insert into public.platform_orders (user_id, kind, amount_cents, provider, appointment_id) values (p_student, 'agendamento', due, 'mercadopago', x.id) returning id into oid;
 return query select oid, due, 'Reserva — ' || x.service_name, (select to_jsonb(u)->>'email' from auth.users u where u.id = p_student);
end $fn$;

-- Resultado de pedido pago à 369: plano, créditos ou reserva de agendamento.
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
    quando := to_char(x.starts_at at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24"h"');
    who := coalesce((select p.display_name from public.profiles p where p.id = x.student_id), 'Aluno');
    ready := x.status = 'aguardando_sinal' and wellness_private.appointment_ready(x.id);
    if ready then
     update public.appointments set status = 'confirmado', updated_at = now() where id = x.id;
     perform wellness_private.push_enqueue(x.student_id, 'agenda', 'Horário confirmado', x.service_name || ' em ' || quando || '.', '/acesso#agenda');
     perform wellness_private.push_enqueue(x.professional_id, 'agenda', 'Novo horário confirmado', who || ' pagou a reserva de ' || x.service_name || ' (' || quando || ').', '/acesso#agenda');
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

revoke all on function public.pay_worker_checkout_info(uuid,uuid), public.pay_worker_result(uuid,text,text,text,integer,uuid), public.booking_worker_order(uuid,uuid),
 public.plan_worker_result(uuid,text,text,text,integer) from public, anon, authenticated;
grant execute on function public.pay_worker_checkout_info(uuid,uuid), public.pay_worker_result(uuid,text,text,text,integer,uuid), public.booking_worker_order(uuid,uuid),
 public.plan_worker_result(uuid,text,text,text,integer) to service_role;

-- ===================== Pontos: +1 por aula paga no app =====================
drop function if exists wellness_private.points_of(uuid, date);
create function wellness_private.points_of(p_user uuid, p_month date)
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
 -- Aluno: +1 por aula concluída no mês que ele pagou pelo app (Pix ou cartão ao parceiro).
 if e.audience = 'aluno' then
  bon := (select count(*) from public.appointments a where a.student_id = p_user and a.status = 'concluido' and a.starts_at >= m0 and a.starts_at < m1
   and exists (select 1 from public.payments y where y.appointment_id = a.id and y.status = 'pago'));
 end if;
 return query select e.audience, e.tier, coalesce(c.coefficient, 0), svc, refs, rat, mon,
  round(coalesce(c.coefficient, 0) * svc * mult + rat + mon + bon, 2), bon;
end $fn$;
revoke all on function wellness_private.points_of(uuid, date) from public, anon, authenticated;

-- Receita da 369 no mês: pedidos pagos (planos, créditos, reservas) + taxas no split + tarifas da carteira − reservas devolvidas.
create or replace function wellness_private.platform_revenue(p_month date) returns bigint
 language sql stable security definer set search_path = '' as $fn$
 select coalesce((select sum(o.amount_cents) from public.platform_orders o where o.status = 'pago' and o.provider <> 'admin'
   and o.paid_at >= p_month::timestamp at time zone 'America/Sao_Paulo' and o.paid_at < (p_month + interval '1 month')::timestamp at time zone 'America/Sao_Paulo'), 0)
  + coalesce((select sum(p.fee_cents) from public.payments p where p.status = 'pago'
   and p.paid_at >= p_month::timestamp at time zone 'America/Sao_Paulo' and p.paid_at < (p_month + interval '1 month')::timestamp at time zone 'America/Sao_Paulo'), 0)
  - coalesce((select sum(l.amount_cents) from public.wallet_ledger l where l.kind in ('tarifa','credito')
   and l.created_at >= p_month::timestamp at time zone 'America/Sao_Paulo' and l.created_at < (p_month + interval '1 month')::timestamp at time zone 'America/Sao_Paulo'), 0)
$fn$;

drop function if exists wellness_private.live_month_ranking();
create function wellness_private.live_month_ranking()
 returns table (user_id uuid, audience text, tier text, coefficient numeric, services numeric, referrals integer, rating numeric, months integer,
  points numeric, place integer, grp text, cashback_cents bigint, bonus numeric)
 language sql stable security definer set search_path = '' as $fn$
 with s as (select x.id, p.created_at, q.* from wellness_private.ranked_all() x(id) join public.profiles p on p.id = x.id
   cross join lateral wellness_private.points_of(x.id, wellness_private.month_sp()) q),
 o as (select s.*, (row_number() over (order by s.points desc, s.months desc, s.rating desc, s.created_at, s.id))::int as pos from s)
 select o.id, o.audience, o.tier, o.coefficient, o.services, o.referrals, o.rating, o.months, o.points, o.pos, c.grp, coalesce(c.cents, 0), o.bonus
 from o left join wellness_private.cashback_split(wellness_private.cashback_pool(wellness_private.month_sp()), (select count(*)::int from s)) c on c.place = o.pos
$fn$;
revoke all on function wellness_private.live_month_ranking() from public, anon, authenticated;

create or replace function wellness_private.close_points_month(p_month date default null) returns integer
 language plpgsql security definer set search_path = '' as $fn$
declare m date := coalesce(date_trunc('month', p_month)::date, (wellness_private.month_sp() - interval '1 month')::date); n integer; total bigint;
begin
 if m >= wellness_private.month_sp() then raise exception using errcode = '22023', message = 'Só meses que já terminaram.'; end if;
 if exists (select 1 from public.points_history h where h.month = m) then return 0; end if;
 total := wellness_private.cashback_pool(m);
 insert into public.points_history (user_id, month, audience, tier, coefficient, services, referrals, rating, months, points, place, grp, cashback_cents, bonus)
 with s as (select x.id, p.created_at, q.* from wellness_private.ranked_all() x(id) join public.profiles p on p.id = x.id
   cross join lateral wellness_private.points_of(x.id, m) q),
 o as (select s.*, (row_number() over (order by s.points desc, s.months desc, s.rating desc, s.created_at, s.id))::int as pos from s)
 select o.id, m, o.audience, o.tier, o.coefficient, o.services, o.referrals, o.rating, o.months, o.points, o.pos, c.grp, coalesce(c.cents, 0), o.bonus
 from o left join wellness_private.cashback_split(total, (select count(*)::int from s)) c on c.place = o.pos;
 get diagnostics n = row_count;
 insert into public.cashback_months (month, revenue_cents, percent, total_cents)
  values (m, wellness_private.platform_revenue(m), least(100, greatest(0, wellness_private.setting('cashback_percentual', '10')::numeric)), case when n > 0 then total else 0 end)
  on conflict (month) do nothing;
 return n;
end $fn$;

drop function if exists public.my_points();
drop function if exists wellness_private.my_points();
create function wellness_private.my_points()
 returns table (month date, closed boolean, audience text, tier text, coefficient numeric, services numeric, referrals integer, rating numeric,
  months integer, points numeric, place integer, participants integer, grp text, cashback_cents bigint, cashback_status text, bonus numeric)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); r record; total integer;
begin
 select * into r from wellness_private.live_month_ranking() l where l.user_id = actor;
 if r.user_id is null then return; end if;
 select count(*)::int into total from wellness_private.ranked_all();
 return query select wellness_private.month_sp(), false, r.audience, r.tier, r.coefficient, r.services, r.referrals, r.rating, r.months, r.points, r.place, total,
  r.grp, r.cashback_cents, 'estimado'::text, r.bonus;
 return query select h.month, true, h.audience, h.tier, h.coefficient, h.services, h.referrals, h.rating, h.months, h.points, h.place,
  (select count(*)::int from public.points_history z where z.month = h.month), h.grp, h.cashback_cents, coalesce(k.status, 'previa'), h.bonus
  from public.points_history h left join public.cashback_months k on k.month = h.month where h.user_id = actor order by h.month desc limit 12;
end $fn$;
create function public.my_points()
 returns table (month date, closed boolean, audience text, tier text, coefficient numeric, services numeric, referrals integer, rating numeric,
  months integer, points numeric, place integer, participants integer, grp text, cashback_cents bigint, cashback_status text, bonus numeric)
 language sql stable security invoker set search_path = '' as $fn$ select * from wellness_private.my_points() $fn$;

drop function if exists public.admin_points(date);
drop function if exists wellness_private.admin_points(date);
create function wellness_private.admin_points(p_month date)
 returns table (place integer, user_id uuid, name text, audience text, tier text, coefficient numeric, services numeric, referrals integer, rating numeric, months integer,
  points numeric, grp text, cashback_cents bigint, bonus numeric)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 if p_month is null or date_trunc('month', p_month)::date = wellness_private.month_sp() then
  return query select r.place, r.user_id, p.display_name, r.audience, r.tier, r.coefficient, r.services, r.referrals, r.rating, r.months, r.points, r.grp, r.cashback_cents, r.bonus
   from wellness_private.live_month_ranking() r join public.profiles p on p.id = r.user_id order by r.place limit 1000;
 else
  return query select h.place, h.user_id, p.display_name, h.audience, h.tier, h.coefficient, h.services, h.referrals, h.rating, h.months, h.points, h.grp, h.cashback_cents, h.bonus
   from public.points_history h join public.profiles p on p.id = h.user_id
   where h.month = date_trunc('month', p_month)::date order by h.place, p.display_name limit 1000;
 end if;
end $fn$;
create function public.admin_points(p_month date)
 returns table (place integer, user_id uuid, name text, audience text, tier text, coefficient numeric, services numeric, referrals integer, rating numeric, months integer,
  points numeric, grp text, cashback_cents bigint, bonus numeric)
 language sql stable security invoker set search_path = '' as $fn$ select * from wellness_private.admin_points(p_month) $fn$;

-- Cashback confirmado entra na carteira de cada pessoa.
create or replace function wellness_private.admin_confirm_cashback(p_month date) returns integer
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin(); m date := date_trunc('month', p_month)::date; h record; n integer := 0;
begin
 update public.cashback_months set status = 'confirmado', confirmed_at = now() where month = m and status = 'previa';
 if not found then raise exception using errcode = '22023', message = 'Não há prévia para confirmar neste mês.'; end if;
 for h in select x.user_id, x.cashback_cents, x.place from public.points_history x where x.month = m and x.cashback_cents > 0 loop
  n := n + 1;
  perform wellness_private.wallet_add(h.user_id, 'cashback', h.cashback_cents, 'Cashback de ' || to_char(m, 'MM/YYYY') || ' (' || h.place || 'º no ranking)', 'cashback:' || m, null, actor);
  perform wellness_private.push_enqueue(h.user_id, 'plano', 'Seu cashback chegou',
   'Você ficou em ' || h.place || 'º no ranking de ' || to_char(m, 'MM/YYYY') || ' e tem R$ ' || replace(to_char(h.cashback_cents / 100.0, 'FM999999990.00'), '.', ',') || ' na sua carteira.', '/acesso#carteira');
 end loop;
 return n;
end $fn$;

-- ===================== Wrappers públicos e permissões =====================
create or replace function public.my_wallet() returns table (balance_cents bigint, pending_payout_cents bigint, min_payout_cents integer, pix_hint text)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.my_wallet()$$;
create or replace function public.my_wallet_entries() returns table (entry_id uuid, created_at timestamptz, kind text, amount_cents bigint, description text)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.my_wallet_entries()$$;
create or replace function public.my_payouts() returns table (payout_id uuid, created_at timestamptz, amount_cents bigint, pix_key text, status text, note text, decided_at timestamptz)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.my_payouts()$$;
create or replace function public.request_payout(p_amount_cents bigint, p_pix_key text) returns uuid
 language sql security invoker set search_path = '' as $$select wellness_private.request_payout(p_amount_cents, p_pix_key)$$;
create or replace function public.admin_payouts(p_status text)
 returns table (payout_id uuid, user_id uuid, name text, role text, amount_cents bigint, pix_key text, status text, note text, created_at timestamptz, decided_at timestamptz, balance_cents bigint)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.admin_payouts(p_status)$$;
create or replace function public.admin_decide_payout(p_id uuid, p_paid boolean, p_note text) returns void
 language sql security invoker set search_path = '' as $$select wellness_private.admin_decide_payout(p_id, p_paid, p_note)$$;
create or replace function public.admin_wallet_adjust(p_user uuid, p_amount_cents bigint, p_note text) returns void
 language sql security invoker set search_path = '' as $$select wellness_private.admin_wallet_adjust(p_user, p_amount_cents, p_note)$$;

revoke all on function
 wellness_private.my_wallet(), public.my_wallet(), wellness_private.my_wallet_entries(), public.my_wallet_entries(), wellness_private.my_payouts(), public.my_payouts(),
 wellness_private.request_payout(bigint,text), public.request_payout(bigint,text), wellness_private.admin_payouts(text), public.admin_payouts(text),
 wellness_private.admin_decide_payout(uuid,boolean,text), public.admin_decide_payout(uuid,boolean,text), wellness_private.admin_wallet_adjust(uuid,bigint,text), public.admin_wallet_adjust(uuid,bigint,text),
 wellness_private.pro_appointments(date,date), public.pro_appointments(date,date), wellness_private.my_payment_options(), public.my_payment_options(),
 wellness_private.my_points(), public.my_points(), wellness_private.admin_points(date), public.admin_points(date), wellness_private.admin_confirm_cashback(date),
 wellness_private.pro_set_appointment(uuid,text,text)
 from public, anon, authenticated;
grant execute on function
 wellness_private.my_wallet(), public.my_wallet(), wellness_private.my_wallet_entries(), public.my_wallet_entries(), wellness_private.my_payouts(), public.my_payouts(),
 wellness_private.request_payout(bigint,text), public.request_payout(bigint,text), wellness_private.admin_payouts(text), public.admin_payouts(text),
 wellness_private.admin_decide_payout(uuid,boolean,text), public.admin_decide_payout(uuid,boolean,text), wellness_private.admin_wallet_adjust(uuid,bigint,text), public.admin_wallet_adjust(uuid,bigint,text),
 wellness_private.pro_appointments(date,date), public.pro_appointments(date,date), wellness_private.my_payment_options(), public.my_payment_options(),
 wellness_private.my_points(), public.my_points(), wellness_private.admin_points(date), public.admin_points(date), wellness_private.admin_confirm_cashback(date),
 wellness_private.pro_set_appointment(uuid,text,text)
 to authenticated;

notify pgrst, 'reload schema';
