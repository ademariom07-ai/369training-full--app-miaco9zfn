-- Pagamento do sinal pela 369 (opção B: o dinheiro cai DIRETO na conta do parceiro).
--  * O parceiro conecta a conta dele no provedor de pagamento (hoje Mercado Pago; depois Asaas) com um clique de
--    autorização. A 369 guarda só o necessário para criar cobranças em nome dele (chaves em área privada do banco).
--  * Ao agendar um serviço com sinal, o aluno paga online (Pix ou cartão). O provedor avisa a 369 (webhook), a 369 confere
--    o pagamento direto no provedor e o agendamento vira "confirmado" sozinho.
--  * Comissão da 369 sobre o sinal: configurável no admin (app_settings.comissao_sinal_percent; padrão 0%).
--  * Tudo é independente do provedor: payment_accounts/payments têm a coluna "provider". Trocar para o Asaas é trocar a
--    peça da Edge Function "pagamentos"; agenda, telas e regras continuam iguais.
--  * Parceiro sem conta conectada: continua como antes (sinal combinado por fora e confirmado à mão).

insert into wellness_private.app_settings (key, value) values ('comissao_sinal_percent', '0') on conflict (key) do nothing;

-- Pode ser rodado de novo (se já foi aplicado antes, não duplica nada). Se existir uma tabela "payment_accounts" de outra
-- origem, com outro formato, para aqui com aviso em vez de misturar.
do $chk$
begin
 if to_regclass('public.payment_accounts') is not null and not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'payment_accounts' and column_name = 'account_id') then
  raise exception 'Já existe uma tabela payment_accounts com outro formato. Fale com o desenvolvedor antes de continuar.'; end if;
 if to_regclass('public.payments') is not null and not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'payments' and column_name = 'appointment_id') then
  raise exception 'Já existe uma tabela payments com outro formato. Fale com o desenvolvedor antes de continuar.'; end if;
end $chk$;

create table if not exists public.payment_accounts (
 professional_id uuid primary key references public.profiles(id) on delete cascade,
 provider text not null check (provider in ('mercadopago','asaas')),
 account_id text not null check (char_length(account_id) between 1 and 80),
 status text not null default 'conectado' check (status in ('conectado','desconectado','erro')),
 connected_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
-- Chaves do provedor (só a Edge Function, com a chave de serviço, lê).
create table if not exists wellness_private.payment_secrets (
 professional_id uuid primary key references public.profiles(id) on delete cascade,
 provider text not null,
 access_token text not null,
 refresh_token text,
 expires_at timestamptz,
 updated_at timestamptz not null default now()
);
create table if not exists wellness_private.payment_oauth_states (
 state text primary key check (char_length(state) between 32 and 128),
 professional_id uuid not null references public.profiles(id) on delete cascade,
 provider text not null,
 created_at timestamptz not null default now()
);
create table if not exists public.payments (
 id uuid primary key default gen_random_uuid(),
 appointment_id uuid not null references public.appointments(id) on delete cascade,
 professional_id uuid not null references public.profiles(id) on delete cascade,
 student_id uuid not null references public.profiles(id) on delete cascade,
 provider text not null check (provider in ('mercadopago','asaas')),
 amount_cents integer not null check (amount_cents > 0),
 fee_cents integer not null default 0 check (fee_cents >= 0),
 status text not null default 'pendente' check (status in ('pendente','pago','recusado','cancelado','estornado')),
 checkout_id text check (checkout_id is null or char_length(checkout_id) <= 120),
 checkout_url text check (checkout_url is null or (checkout_url ~ '^https://' and char_length(checkout_url) <= 600)),
 provider_payment_id text check (provider_payment_id is null or char_length(provider_payment_id) <= 80),
 created_at timestamptz not null default now(),
 paid_at timestamptz,
 updated_at timestamptz not null default now()
);
create index if not exists payments_appointment on public.payments(appointment_id, created_at desc);
create unique index if not exists payments_provider_payment on public.payments(provider, provider_payment_id) where provider_payment_id is not null;
alter table public.payment_accounts enable row level security;
alter table public.payments enable row level security;
alter table wellness_private.payment_secrets enable row level security;
alter table wellness_private.payment_oauth_states enable row level security;
revoke all on public.payment_accounts, public.payments, wellness_private.payment_secrets, wellness_private.payment_oauth_states from public, anon, authenticated;
grant select, insert, update, delete on public.payment_accounts, public.payments to service_role;

-- O parceiro recebe online? (conta conectada)
create or replace function wellness_private.pro_online_provider(p_pro uuid) returns text
 language sql stable security definer set search_path = '' as $fn$
 select a.provider from public.payment_accounts a where a.professional_id = p_pro and a.status = 'conectado'
$fn$;
revoke all on function wellness_private.pro_online_provider(uuid) from public, anon, authenticated;

-- PARCEIRO: situação da conta e desconectar.
create or replace function wellness_private.my_payment_account()
 returns table (provider text, account_id text, status text, connected_at timestamptz, fee_percent integer)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_partner();
begin
 return query select a.provider, a.account_id, coalesce(a.status, 'nao_conectado'), a.connected_at,
  coalesce((select s.value::int from wellness_private.app_settings s where s.key = 'comissao_sinal_percent'), 0)
  from (select 1) one left join public.payment_accounts a on a.professional_id = actor;
end $fn$;
create or replace function wellness_private.disconnect_payment_account() returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_partner();
begin
 update public.payment_accounts set status = 'desconectado', updated_at = now() where professional_id = actor;
 delete from wellness_private.payment_secrets where professional_id = actor;
end $fn$;

-- ALUNO: quais agendamentos dá para pagar online e quais já foram pagos.
create or replace function wellness_private.my_payment_options()
 returns table (appointment_id uuid, can_pay_online boolean, paid boolean, pending_url text)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 return query select x.id,
  x.status = 'aguardando_sinal' and x.starts_at > now() and wellness_private.pro_online_provider(x.professional_id) is not null,
  exists (select 1 from public.payments p where p.appointment_id = x.id and p.status = 'pago'),
  (select p.checkout_url from public.payments p where p.appointment_id = x.id and p.status = 'pendente' and p.created_at > now() - interval '30 minutes' order by p.created_at desc limit 1)
  from public.appointments x where x.student_id = actor and x.deposit_cents > 0 and x.starts_at > now() - interval '30 days';
end $fn$;

-- ADMIN: comissão da 369 sobre o sinal.
create or replace function wellness_private.admin_payment_settings() returns table (fee_percent integer, connected_partners integer, paid_last_30d integer)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 return query select coalesce((select s.value::int from wellness_private.app_settings s where s.key = 'comissao_sinal_percent'), 0),
  (select count(*)::int from public.payment_accounts a where a.status = 'conectado'),
  (select count(*)::int from public.payments p where p.status = 'pago' and p.paid_at > now() - interval '30 days');
end $fn$;
create or replace function wellness_private.admin_set_payment_fee(p_percent integer) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 if p_percent is null or p_percent not between 0 and 30 then raise exception using errcode = '22023', message = 'Comissão de 0 a 30%.'; end if;
 insert into wellness_private.app_settings (key, value) values ('comissao_sinal_percent', p_percent::text) on conflict (key) do update set value = excluded.value;
end $fn$;

create or replace function public.my_payment_account() returns table (provider text, account_id text, status text, connected_at timestamptz, fee_percent integer)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.my_payment_account()$$;
create or replace function public.disconnect_payment_account() returns void language sql security invoker set search_path = '' as $$select wellness_private.disconnect_payment_account()$$;
create or replace function public.my_payment_options() returns table (appointment_id uuid, can_pay_online boolean, paid boolean, pending_url text)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.my_payment_options()$$;
create or replace function public.admin_payment_settings() returns table (fee_percent integer, connected_partners integer, paid_last_30d integer)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.admin_payment_settings()$$;
create or replace function public.admin_set_payment_fee(p_percent integer) returns void language sql security invoker set search_path = '' as $$select wellness_private.admin_set_payment_fee(p_percent)$$;
revoke all on function wellness_private.my_payment_account(), public.my_payment_account(), wellness_private.disconnect_payment_account(), public.disconnect_payment_account(),
 wellness_private.my_payment_options(), public.my_payment_options(), wellness_private.admin_payment_settings(), public.admin_payment_settings(),
 wellness_private.admin_set_payment_fee(integer), public.admin_set_payment_fee(integer) from public, anon, authenticated;
grant execute on function wellness_private.my_payment_account(), public.my_payment_account(), wellness_private.disconnect_payment_account(), public.disconnect_payment_account(),
 wellness_private.my_payment_options(), public.my_payment_options(), wellness_private.admin_payment_settings(), public.admin_payment_settings(),
 wellness_private.admin_set_payment_fee(integer), public.admin_set_payment_fee(integer) to authenticated;

-- EDGE FUNCTION "pagamentos" (só service_role) ------------------------------------------------------------------
-- Início da conexão: cria um código de uso único (vale 15 minutos) ligado ao parceiro aprovado.
create or replace function public.pay_worker_new_state(p_user uuid, p_provider text) returns text
 language plpgsql security definer set search_path = '' as $fn$
declare st text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
 if p_provider not in ('mercadopago','asaas') or not exists (select 1 from public.profiles p where p.id = p_user and p.role = 'profissional' and p.approved) then return null; end if;
 delete from wellness_private.payment_oauth_states where created_at < now() - interval '15 minutes' or professional_id = p_user;
 insert into wellness_private.payment_oauth_states (state, professional_id, provider) values (st, p_user, p_provider);
 return st;
end $fn$;
-- Volta da autorização: troca o código pelo parceiro (uso único).
create or replace function public.pay_worker_take_state(p_state text) returns table (professional_id uuid, provider text)
 language plpgsql security definer set search_path = '' as $fn$
begin
 return query delete from wellness_private.payment_oauth_states s where s.state = p_state and s.created_at > now() - interval '15 minutes' returning s.professional_id, s.provider;
end $fn$;
create or replace function public.pay_worker_save_account(p_pro uuid, p_provider text, p_account text, p_access text, p_refresh text, p_expires_in integer) returns void
 language plpgsql security definer set search_path = '' as $fn$
begin
 insert into wellness_private.payment_secrets (professional_id, provider, access_token, refresh_token, expires_at)
  values (p_pro, p_provider, p_access, p_refresh, case when p_expires_in > 0 then now() + make_interval(secs => p_expires_in) end)
  on conflict (professional_id) do update set provider = excluded.provider, access_token = excluded.access_token, refresh_token = excluded.refresh_token, expires_at = excluded.expires_at, updated_at = now();
 insert into public.payment_accounts (professional_id, provider, account_id, status) values (p_pro, p_provider, left(p_account, 80), 'conectado')
  on conflict (professional_id) do update set provider = excluded.provider, account_id = excluded.account_id, status = 'conectado', connected_at = now(), updated_at = now();
end $fn$;
create or replace function public.pay_worker_secret(p_pro uuid) returns table (provider text, access_token text, refresh_token text, expires_at timestamptz)
 language sql stable security definer set search_path = '' as $fn$
 select s.provider, s.access_token, s.refresh_token, s.expires_at from wellness_private.payment_secrets s
 join public.payment_accounts a on a.professional_id = s.professional_id and a.status = 'conectado' where s.professional_id = p_pro
$fn$;
-- Dados para cobrar o sinal de um agendamento do próprio aluno.
create or replace function public.pay_worker_checkout_info(p_appointment uuid, p_student uuid)
 returns table (professional_id uuid, provider text, service_name text, professional_name text, starts_at timestamptz, deposit_cents integer, fee_cents integer, student_email text)
 language plpgsql stable security definer set search_path = '' as $fn$
declare x public.appointments; pct integer := coalesce((select s.value::int from wellness_private.app_settings s where s.key = 'comissao_sinal_percent'), 0);
begin
 select * into x from public.appointments a where a.id = p_appointment and a.student_id = p_student;
 if not found or x.status <> 'aguardando_sinal' or x.starts_at <= now() or x.deposit_cents <= 0 then return; end if;
 if exists (select 1 from public.payments p where p.appointment_id = x.id and p.status = 'pago') then return; end if;
 return query select x.professional_id, wellness_private.pro_online_provider(x.professional_id), x.service_name,
  (select p.display_name from public.profiles p where p.id = x.professional_id), x.starts_at, x.deposit_cents,
  round(x.deposit_cents * pct / 100.0)::int, (select to_jsonb(u)->>'email' from auth.users u where u.id = p_student);
end $fn$;
create or replace function public.pay_worker_save_checkout(p_appointment uuid, p_provider text, p_amount integer, p_fee integer, p_checkout_id text, p_url text) returns uuid
 language plpgsql security definer set search_path = '' as $fn$
declare x public.appointments; result uuid;
begin
 select * into x from public.appointments a where a.id = p_appointment;
 if not found then return null; end if;
 update public.payments set status = 'cancelado', updated_at = now() where appointment_id = x.id and status = 'pendente';
 insert into public.payments (appointment_id, professional_id, student_id, provider, amount_cents, fee_cents, checkout_id, checkout_url)
  values (x.id, x.professional_id, x.student_id, p_provider, p_amount, p_fee, left(p_checkout_id, 120), p_url) returning id into result;
 return result;
end $fn$;
-- Resultado conferido no provedor. Pago com o valor do sinal → agendamento confirmado e avisos.
create or replace function public.pay_worker_result(p_appointment uuid, p_provider text, p_payment_id text, p_status text, p_amount_cents integer) returns text
 language plpgsql security definer set search_path = '' as $fn$
declare x public.appointments; pay public.payments;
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
 update public.payments set provider_payment_id = p_payment_id, status = p_status, amount_cents = greatest(p_amount_cents, 1),
  paid_at = case when p_status = 'pago' then coalesce(paid_at, now()) else paid_at end, updated_at = now() where id = pay.id;
 if p_status = 'pago' and p_amount_cents >= x.deposit_cents and x.status = 'aguardando_sinal' then
  update public.appointments set status = 'confirmado', updated_at = now() where id = x.id;
  perform wellness_private.push_enqueue(x.student_id, 'agenda', 'Sinal pago: horário confirmado',
   x.service_name || ' em ' || to_char(x.starts_at at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24"h"') || '.', '/acesso#agenda');
  perform wellness_private.push_enqueue(x.professional_id, 'agenda', 'Sinal recebido',
   coalesce((select p.display_name from public.profiles p where p.id = x.student_id), 'Aluno') || ' pagou o sinal de ' || x.service_name || ' (' ||
   to_char(x.starts_at at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24"h"') || ').', '/acesso#agenda');
  return 'confirmado';
 end if;
 return p_status;
end $fn$;
revoke all on function public.pay_worker_new_state(uuid,text), public.pay_worker_take_state(text), public.pay_worker_save_account(uuid,text,text,text,text,integer),
 public.pay_worker_secret(uuid), public.pay_worker_checkout_info(uuid,uuid), public.pay_worker_save_checkout(uuid,text,integer,integer,text,text),
 public.pay_worker_result(uuid,text,text,text,integer) from public, anon, authenticated;
grant execute on function public.pay_worker_new_state(uuid,text), public.pay_worker_take_state(text), public.pay_worker_save_account(uuid,text,text,text,text,integer),
 public.pay_worker_secret(uuid), public.pay_worker_checkout_info(uuid,uuid), public.pay_worker_save_checkout(uuid,text,integer,integer,text,text),
 public.pay_worker_result(uuid,text,text,text,integer) to service_role;

notify pgrst, 'reload schema';
