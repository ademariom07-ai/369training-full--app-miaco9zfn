-- Planos e cotas (SQL 51).
--  * Catálogo de planos de alunos e parceiros com valores, coeficiente, cota mensal de IA, taxa por serviço e recursos,
--    tudo editável no admin (plan_catalog).
--  * Plano em vigor de cada pessoa (wellness_private.effective_plan):
--     - aluno: o maior entre plano pago, plano do profissional vinculado (vínculo ativo: não paga enquanto durar)
--       e período de teste (30 dias, configurável); depois do teste, sem vínculo nem pagamento, fica no grátis;
--     - parceiro: o maior entre o plano escolhido (básico, pro ou premium: pagos por serviço, sem mensalidade),
--       o Pro Parceiro pago (mensal ou anual) e o período de teste; depois do teste, sem escolha, fica no grátis.
--  * Cota mensal de IA (treino por IA, dietas e Ísis somados). Acabou a cota: créditos avulsos (R$ 1 cada, configurável).
--    O consumo é contado no banco pelas Edge Functions (routine-ai e Isis), com a chave de serviço.
--  * Pagamentos de planos e créditos vão para a conta da 369 (platform_orders), pela Edge Function "pagamentos".
--  * Taxa por serviço do parceiro (R$ 1, 2 ou 3 conforme o plano) descontada no pagamento online do sinal (split).
--  * O admin pode dar plano de cortesia e créditos a uma conta (por e-mail), para testes e parcerias.

insert into wellness_private.app_settings (key, value) values
 ('planos_lancamento', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
 ('teste_dias', '30'), ('teste_plano_aluno', 'basico'), ('teste_plano_parceiro', 'pro'), ('credito_ia_centavos', '100')
on conflict (key) do nothing;

create table if not exists public.plan_catalog (
 audience text not null check (audience in ('aluno','parceiro')),
 tier text not null check (tier in ('gratis','basico','pro','premium','pro_parceiro')),
 name text not null check (char_length(name) between 1 and 40),
 description text not null default '' check (char_length(description) <= 500),
 coefficient numeric(5,2) not null default 0 check (coefficient between 0 and 20),
 price_month_cents integer not null default 0 check (price_month_cents between 0 and 10000000),
 price_year_cents integer not null default 0 check (price_year_cents between 0 and 100000000),
 fee_per_service_cents integer not null default 0 check (fee_per_service_cents between 0 and 100000),
 fixed_services integer check (fixed_services is null or fixed_services between 0 and 10000),
 ai_quota integer not null default 0 check (ai_quota between 0 and 100000),
 features text[] not null default '{}',
 active boolean not null default true,
 sort smallint not null default 0,
 updated_at timestamptz not null default now(),
 primary key (audience, tier),
 check (audience = 'parceiro' or tier <> 'pro_parceiro')
);
alter table public.plan_catalog enable row level security;
revoke all on public.plan_catalog from public, anon, authenticated;
grant select on public.plan_catalog to service_role;

-- Recursos que um plano pode liberar (o admin marca em cada plano).
create or replace function wellness_private.plan_feature_keys() returns text[] language sql immutable set search_path = '' as $fn$
 select array['agenda','carteira','medidas','medidas_livre','dieta_ia','rotina_semanal','conteudos_compra','crm','crm_ia']
$fn$;
revoke all on function wellness_private.plan_feature_keys() from public, anon, authenticated;

insert into public.plan_catalog (audience, tier, name, description, coefficient, price_month_cents, price_year_cents, fee_per_service_cents, fixed_services, ai_quota, features, sort) values
 ('aluno','gratis','Grátis','Encontre profissionais. Pontua com avaliação e tempo de casa.',0,0,0,0,null,0,'{}',0),
 ('aluno','basico','Básico','10 usos de IA por mês (treinos, dietas e Ísis) e compra de conteúdos.',1,1000,10000,0,null,10,'{conteudos_compra}',1),
 ('aluno','pro','Pro','20 usos de IA por mês, agenda, carteira, dieta por IA e fotos e medidas 2 vezes por mês.',2,2000,20000,0,null,20,'{conteudos_compra,agenda,carteira,medidas,dieta_ia,rotina_semanal}',2),
 ('aluno','premium','Premium','30 usos de IA por mês, tudo do Pro e fotos e medidas sem limite.',3,3000,30000,0,null,30,'{conteudos_compra,agenda,carteira,medidas,medidas_livre,dieta_ia,rotina_semanal}',3),
 ('parceiro','gratis','Grátis','Período de teste encerrado: escolha um plano para continuar.',0,0,0,0,null,0,'{}',0),
 ('parceiro','basico','Básico','R$ 1 por serviço. 30 usos de IA por mês e CRM com listas inteligentes.',1,0,0,100,null,30,'{conteudos_compra,crm}',1),
 ('parceiro','pro','Pro','R$ 2 por serviço. 60 usos de IA por mês, agenda, carteira e CRM.',2,0,0,200,null,60,'{conteudos_compra,crm,agenda,carteira}',2),
 ('parceiro','premium','Premium','R$ 3 por serviço. 90 usos de IA por mês, tudo do Pro, Ísis no CRM e fotos e medidas sem limite.',3,0,0,300,null,90,'{conteudos_compra,crm,crm_ia,agenda,carteira,medidas,medidas_livre}',3),
 ('parceiro','pro_parceiro','Pro Parceiro','Valor fixo: R$ 149 por mês ou R$ 1.500 por ano, sem taxa por serviço. Vantagens do Pro, Ísis no CRM e 150 serviços fixos no ranking.',2,14900,150000,0,150,60,'{conteudos_compra,crm,crm_ia,agenda,carteira}',4)
on conflict (audience, tier) do nothing;

-- Avisos de plano no celular.
alter table public.push_queue drop constraint if exists push_queue_kind_check;
alter table public.push_queue add constraint push_queue_kind_check
 check (kind in ('mensagem','treino_novo','conteudo','vinculo','verificacao','agua','lembrete_treino','teste','agenda','plano'));

-- Escolha de plano do parceiro (básico, pro, premium: sem mensalidade).
create table if not exists wellness_private.plan_choices (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 tier text not null check (tier in ('basico','pro','premium')),
 chosen_at timestamptz not null default now()
);
alter table wellness_private.plan_choices enable row level security;
revoke all on wellness_private.plan_choices from public, anon, authenticated;

-- Compras na conta da 369: planos (mensal/anual), cortesias do admin e créditos de IA.
create table if not exists public.platform_orders (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles(id) on delete cascade,
 kind text not null check (kind in ('plano','creditos')),
 audience text check (audience in ('aluno','parceiro')),
 tier text check (tier in ('basico','pro','premium','pro_parceiro')),
 period text check (period in ('mensal','anual','cortesia')),
 days integer check (days is null or days between 1 and 3660),
 credits integer check (credits is null or credits between 1 and 10000),
 amount_cents integer not null check (amount_cents >= 0),
 provider text not null check (provider in ('mercadopago','asaas','admin')),
 status text not null default 'pendente' check (status in ('pendente','pago','recusado','cancelado','estornado')),
 checkout_id text check (checkout_id is null or char_length(checkout_id) <= 120),
 checkout_url text check (checkout_url is null or (checkout_url ~ '^https://' and char_length(checkout_url) <= 600)),
 provider_payment_id text check (provider_payment_id is null or char_length(provider_payment_id) <= 80),
 starts_at timestamptz, ends_at timestamptz,
 granted_by uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default now(), paid_at timestamptz, updated_at timestamptz not null default now(),
 check ((kind = 'plano' and tier is not null and period is not null) or (kind = 'creditos' and credits is not null))
);
create index if not exists platform_orders_user on public.platform_orders(user_id, created_at desc);
create unique index if not exists platform_orders_payment on public.platform_orders(provider, provider_payment_id) where provider_payment_id is not null;
alter table public.platform_orders enable row level security;
revoke all on public.platform_orders from public, anon, authenticated;
grant select, insert, update on public.platform_orders to service_role;

-- Uso de IA no mês e saldo de créditos avulsos.
create table if not exists wellness_private.ai_usage (
 user_id uuid not null references public.profiles(id) on delete cascade,
 month date not null,
 used integer not null default 0 check (used >= 0),
 primary key (user_id, month)
);
create table if not exists wellness_private.ai_credits (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 balance integer not null default 0 check (balance >= 0)
);
alter table wellness_private.ai_usage enable row level security;
alter table wellness_private.ai_credits enable row level security;
revoke all on wellness_private.ai_usage, wellness_private.ai_credits from public, anon, authenticated;

create or replace function wellness_private.tier_rank(p_tier text) returns integer language sql immutable set search_path = '' as $fn$
 select case p_tier when 'basico' then 1 when 'pro' then 2 when 'pro_parceiro' then 3 when 'premium' then 4 else 0 end
$fn$;
create or replace function wellness_private.setting(p_key text, p_default text) returns text language sql stable security definer set search_path = '' as $fn$
 select coalesce((select s.value from wellness_private.app_settings s where s.key = p_key), p_default)
$fn$;
create or replace function wellness_private.month_sp() returns date language sql stable set search_path = '' as $fn$
 select date_trunc('month', now() at time zone 'America/Sao_Paulo')::date
$fn$;
revoke all on function wellness_private.tier_rank(text), wellness_private.setting(text,text), wellness_private.month_sp() from public, anon, authenticated;

-- Plano em vigor (sem checar quem pergunta: uso interno).
create or replace function wellness_private.effective_plan(p_user uuid)
 returns table (audience text, tier text, source text, valid_until timestamptz, trial_ends_at timestamptz)
 language plpgsql stable security definer set search_path = '' as $fn$
declare p public.profiles; aud text; trial_end timestamptz; best text := 'gratis'; src text := 'gratis'; until timestamptz;
 o record; link_pro uuid; pro_tier text; chosen text;
begin
 select * into p from public.profiles x where x.id = p_user;
 if not found then return; end if;
 if p.role = 'admin' then return query select 'parceiro'::text, 'premium'::text, 'admin'::text, null::timestamptz, null::timestamptz; return; end if;
 aud := case when p.role = 'profissional' then 'parceiro' else 'aluno' end;
 trial_end := greatest(p.created_at, wellness_private.setting('planos_lancamento', '2026-12-12T00:00:00Z')::timestamptz)
  + make_interval(days => wellness_private.setting('teste_dias', '30')::int);
 -- Teste
 if now() < trial_end then
  best := wellness_private.setting(case aud when 'aluno' then 'teste_plano_aluno' else 'teste_plano_parceiro' end, 'basico'); src := 'teste'; until := trial_end;
 end if;
 -- Plano pago ou cortesia em vigor (o maior)
 select x.tier, x.ends_at into o from public.platform_orders x
  where x.user_id = p_user and x.kind = 'plano' and x.status = 'pago' and x.starts_at <= now() and x.ends_at > now()
  order by wellness_private.tier_rank(x.tier) desc, x.ends_at desc limit 1;
 if found and wellness_private.tier_rank(o.tier) >= wellness_private.tier_rank(best) then
  best := o.tier; src := 'assinatura'; until := (select max(x.ends_at) from public.platform_orders x where x.user_id = p_user and x.kind = 'plano' and x.status = 'pago' and x.tier = o.tier and x.ends_at > now());
 end if;
 if aud = 'parceiro' then
  select c.tier into chosen from wellness_private.plan_choices c where c.user_id = p_user;
  if chosen is not null and wellness_private.tier_rank(chosen) > wellness_private.tier_rank(best) then best := chosen; src := 'escolhido'; until := null; end if;
 else
  -- Aluno com vínculo ativo usa o plano do profissional (no mínimo o básico) e não paga enquanto durar o vínculo.
  select l.professional_id into link_pro from public.student_professional_links l where l.student_id = p_user and l.state = 'active';
  if link_pro is not null then
   select e.tier into pro_tier from wellness_private.effective_plan(link_pro) e;
   pro_tier := case when pro_tier in ('pro','pro_parceiro') then 'pro' when pro_tier = 'premium' then 'premium' else 'basico' end;
   if wellness_private.tier_rank(pro_tier) > wellness_private.tier_rank(best) then best := pro_tier; src := 'vinculo'; until := null; end if;
  end if;
 end if;
 return query select aud, best, src, until, trial_end;
end $fn$;
revoke all on function wellness_private.effective_plan(uuid) from public, anon, authenticated;

-- Cota de IA do mês para alguém (admin: sem limite = null).
create or replace function wellness_private.ai_quota_of(p_user uuid) returns integer
 language sql stable security definer set search_path = '' as $fn$
 select case when e.source = 'admin' then null else coalesce(c.ai_quota, 0) end
 from wellness_private.effective_plan(p_user) e left join public.plan_catalog c on c.audience = e.audience and c.tier = e.tier
$fn$;
revoke all on function wellness_private.ai_quota_of(uuid) from public, anon, authenticated;

-- MEU PLANO ---------------------------------------------------------------------------------------------------
create or replace function wellness_private.my_plan()
 returns table (audience text, tier text, name text, source text, valid_until timestamptz, trial_ends_at timestamptz, coefficient numeric,
  ai_quota integer, ai_used integer, ai_credits integer, features text[], fee_per_service_cents integer, chosen_tier text, can_change boolean, credit_cents integer)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); e record; c public.plan_catalog; chosen text; day integer := extract(day from now() at time zone 'America/Sao_Paulo');
begin
 select * into e from wellness_private.effective_plan(actor);
 select * into c from public.plan_catalog x where x.audience = e.audience and x.tier = e.tier;
 select pc.tier into chosen from wellness_private.plan_choices pc where pc.user_id = actor;
 return query select e.audience, e.tier, coalesce(c.name, 'Admin'), e.source, e.valid_until, e.trial_ends_at, coalesce(c.coefficient, 0),
  wellness_private.ai_quota_of(actor),
  coalesce((select u.used from wellness_private.ai_usage u where u.user_id = actor and u.month = wellness_private.month_sp()), 0),
  coalesce((select k.balance from wellness_private.ai_credits k where k.user_id = actor), 0),
  case when e.source = 'admin' then wellness_private.plan_feature_keys() else coalesce(c.features, '{}') end,
  coalesce(c.fee_per_service_cents, 0), chosen, chosen is null or day between 1 and 3,
  wellness_private.setting('credito_ia_centavos', '100')::int;
end $fn$;

-- Planos à venda para quem pergunta (admin vê todos).
create or replace function wellness_private.list_plans()
 returns table (audience text, tier text, name text, description text, coefficient numeric, price_month_cents integer, price_year_cents integer,
  fee_per_service_cents integer, fixed_services integer, ai_quota integer, features text[], active boolean, sort smallint)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); r text := (select p.role from public.profiles p where p.id = actor);
begin
 return query select c.audience, c.tier, c.name, c.description, c.coefficient, c.price_month_cents, c.price_year_cents, c.fee_per_service_cents,
  c.fixed_services, c.ai_quota, c.features, c.active, c.sort from public.plan_catalog c
  where r = 'admin' or (c.active and c.audience = case when r = 'profissional' then 'parceiro' else 'aluno' end)
  order by c.audience, c.sort;
end $fn$;

-- Parceiro escolhe básico, pro ou premium (sem mensalidade). Primeira escolha a qualquer momento; trocas do dia 1 ao 3.
create or replace function wellness_private.choose_partner_plan(p_tier text) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_partner(); cur text; day integer := extract(day from now() at time zone 'America/Sao_Paulo');
begin
 if p_tier not in ('basico','pro','premium') or not exists (select 1 from public.plan_catalog c where c.audience = 'parceiro' and c.tier = p_tier and c.active) then
  raise exception using errcode = '22023', message = 'Plano indisponível.'; end if;
 select c.tier into cur from wellness_private.plan_choices c where c.user_id = actor for update;
 if cur = p_tier then return; end if;
 if cur is not null and day not between 1 and 3 then raise exception using errcode = '22023', message = 'A troca de plano é feita do dia 1 ao dia 3 de cada mês.'; end if;
 insert into wellness_private.plan_choices (user_id, tier) values (actor, p_tier) on conflict (user_id) do update set tier = excluded.tier, chosen_at = now();
end $fn$;

create or replace function wellness_private.my_orders()
 returns table (id uuid, kind text, tier text, period text, credits integer, amount_cents integer, status text, created_at timestamptz, starts_at timestamptz, ends_at timestamptz)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 return query select o.id, o.kind, o.tier, o.period, o.credits, o.amount_cents, o.status, o.created_at, o.starts_at, o.ends_at
  from public.platform_orders o where o.user_id = actor and (o.status <> 'pendente' or o.created_at > now() - interval '1 day') order by o.created_at desc limit 30;
end $fn$;

-- ADMIN ---------------------------------------------------------------------------------------------------------
create or replace function wellness_private.admin_save_plan(p_audience text, p_tier text, p_name text, p_description text, p_coefficient numeric,
 p_price_month_cents integer, p_price_year_cents integer, p_fee_per_service_cents integer, p_fixed_services integer, p_ai_quota integer, p_features text[], p_active boolean)
 returns void language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin(); f text[] := coalesce(p_features, '{}');
begin
 if not exists (select 1 from public.plan_catalog c where c.audience = p_audience and c.tier = p_tier) then raise exception using errcode = '22023', message = 'Plano não encontrado.'; end if;
 if not f <@ wellness_private.plan_feature_keys() then raise exception using errcode = '22023', message = 'Recurso desconhecido.'; end if;
 if btrim(coalesce(p_name,'')) = '' or char_length(btrim(p_name)) > 40 or char_length(coalesce(p_description,'')) > 500
  or p_coefficient is null or p_coefficient not between 0 and 20 or p_price_month_cents is null or p_price_month_cents not between 0 and 10000000
  or p_price_year_cents is null or p_price_year_cents not between 0 and 100000000 or p_fee_per_service_cents is null or p_fee_per_service_cents not between 0 and 100000
  or (p_fixed_services is not null and p_fixed_services not between 0 and 10000) or p_ai_quota is null or p_ai_quota not between 0 and 100000 then
  raise exception using errcode = '22023', message = 'Confira os valores do plano.'; end if;
 update public.plan_catalog set name = btrim(p_name), description = btrim(coalesce(p_description,'')), coefficient = p_coefficient,
  price_month_cents = p_price_month_cents, price_year_cents = p_price_year_cents, fee_per_service_cents = p_fee_per_service_cents,
  fixed_services = p_fixed_services, ai_quota = p_ai_quota, features = (select coalesce(array_agg(distinct x order by x), '{}') from unnest(f) x),
  active = case when p_tier = 'gratis' then true else coalesce(p_active, true) end, updated_at = now()
  where audience = p_audience and tier = p_tier;
end $fn$;

create or replace function wellness_private.admin_plan_settings()
 returns table (trial_days integer, trial_tier_aluno text, trial_tier_parceiro text, credit_cents integer, subscribers integer, revenue_30d_cents integer, partners_chosen integer)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 return query select wellness_private.setting('teste_dias','30')::int, wellness_private.setting('teste_plano_aluno','basico'), wellness_private.setting('teste_plano_parceiro','pro'),
  wellness_private.setting('credito_ia_centavos','100')::int,
  (select count(distinct o.user_id)::int from public.platform_orders o where o.kind = 'plano' and o.status = 'pago' and o.ends_at > now()),
  (select coalesce(sum(o.amount_cents), 0)::int from public.platform_orders o where o.status = 'pago' and o.provider <> 'admin' and o.paid_at > now() - interval '30 days'),
  (select count(*)::int from wellness_private.plan_choices);
end $fn$;

create or replace function wellness_private.admin_set_plan_settings(p_trial_days integer, p_trial_tier_aluno text, p_trial_tier_parceiro text, p_credit_cents integer) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 if p_trial_days is null or p_trial_days not between 0 and 365 or p_trial_tier_aluno not in ('gratis','basico','pro','premium')
  or p_trial_tier_parceiro not in ('gratis','basico','pro','premium') or p_credit_cents is null or p_credit_cents not between 50 and 10000 then
  raise exception using errcode = '22023', message = 'Confira os valores.'; end if;
 insert into wellness_private.app_settings (key, value) values ('teste_dias', p_trial_days::text), ('teste_plano_aluno', p_trial_tier_aluno),
  ('teste_plano_parceiro', p_trial_tier_parceiro), ('credito_ia_centavos', p_credit_cents::text)
  on conflict (key) do update set value = excluded.value;
end $fn$;

-- Cortesia: plano por N dias ou créditos de IA para uma conta (por e-mail).
create or replace function wellness_private.admin_grant(p_email text, p_tier text, p_days integer, p_credits integer) returns text
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin(); target uuid; who public.profiles; aud text;
begin
 select u.id into target from auth.users u where lower(u.email) = lower(btrim(coalesce(p_email,''))) limit 1;
 select * into who from public.profiles p where p.id = target;
 if who.id is null then raise exception using errcode = '22023', message = 'Conta não encontrada.'; end if;
 aud := case when who.role = 'profissional' then 'parceiro' else 'aluno' end;
 if p_credits is not null then
  if p_credits not between 1 and 1000 then raise exception using errcode = '22023', message = 'De 1 a 1000 créditos.'; end if;
  insert into public.platform_orders (user_id, kind, credits, amount_cents, provider, status, granted_by, paid_at) values (target, 'creditos', p_credits, 0, 'admin', 'pago', actor, now());
  insert into wellness_private.ai_credits (user_id, balance) values (target, p_credits) on conflict (user_id) do update set balance = wellness_private.ai_credits.balance + excluded.balance;
  return who.display_name;
 end if;
 if p_days is null or p_days not between 1 and 3660 or not exists (select 1 from public.plan_catalog c where c.audience = aud and c.tier = p_tier and p_tier <> 'gratis') then
  raise exception using errcode = '22023', message = 'Escolha um plano deste tipo de conta e de 1 a 3660 dias.'; end if;
 insert into public.platform_orders (user_id, kind, audience, tier, period, days, amount_cents, provider, status, granted_by, paid_at, starts_at, ends_at)
  values (target, 'plano', aud, p_tier, 'cortesia', p_days, 0, 'admin', 'pago', actor, now(), now(), now() + make_interval(days => p_days));
 return who.display_name;
end $fn$;

create or replace function wellness_private.admin_list_orders()
 returns table (id uuid, user_name text, kind text, tier text, period text, credits integer, amount_cents integer, provider text, status text, created_at timestamptz, ends_at timestamptz)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 return query select o.id, p.display_name, o.kind, o.tier, o.period, o.credits, o.amount_cents, o.provider, o.status, o.created_at, o.ends_at
  from public.platform_orders o join public.profiles p on p.id = o.user_id where o.status <> 'pendente' or o.created_at > now() - interval '1 day'
  order by o.created_at desc limit 60;
end $fn$;

-- Wrappers do app (invoker) -----------------------------------------------------------------------------------------
create or replace function public.my_plan()
 returns table (audience text, tier text, name text, source text, valid_until timestamptz, trial_ends_at timestamptz, coefficient numeric,
  ai_quota integer, ai_used integer, ai_credits integer, features text[], fee_per_service_cents integer, chosen_tier text, can_change boolean, credit_cents integer)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.my_plan()$$;
create or replace function public.list_plans()
 returns table (audience text, tier text, name text, description text, coefficient numeric, price_month_cents integer, price_year_cents integer,
  fee_per_service_cents integer, fixed_services integer, ai_quota integer, features text[], active boolean, sort smallint)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.list_plans()$$;
create or replace function public.choose_partner_plan(p_tier text) returns void language sql security invoker set search_path = '' as $$select wellness_private.choose_partner_plan(p_tier)$$;
create or replace function public.my_orders()
 returns table (id uuid, kind text, tier text, period text, credits integer, amount_cents integer, status text, created_at timestamptz, starts_at timestamptz, ends_at timestamptz)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.my_orders()$$;
create or replace function public.admin_save_plan(p_audience text, p_tier text, p_name text, p_description text, p_coefficient numeric,
 p_price_month_cents integer, p_price_year_cents integer, p_fee_per_service_cents integer, p_fixed_services integer, p_ai_quota integer, p_features text[], p_active boolean)
 returns void language sql security invoker set search_path = '' as
 $$select wellness_private.admin_save_plan(p_audience, p_tier, p_name, p_description, p_coefficient, p_price_month_cents, p_price_year_cents, p_fee_per_service_cents, p_fixed_services, p_ai_quota, p_features, p_active)$$;
create or replace function public.admin_plan_settings()
 returns table (trial_days integer, trial_tier_aluno text, trial_tier_parceiro text, credit_cents integer, subscribers integer, revenue_30d_cents integer, partners_chosen integer)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.admin_plan_settings()$$;
create or replace function public.admin_set_plan_settings(p_trial_days integer, p_trial_tier_aluno text, p_trial_tier_parceiro text, p_credit_cents integer) returns void
 language sql security invoker set search_path = '' as $$select wellness_private.admin_set_plan_settings(p_trial_days, p_trial_tier_aluno, p_trial_tier_parceiro, p_credit_cents)$$;
create or replace function public.admin_grant(p_email text, p_tier text, p_days integer, p_credits integer) returns text
 language sql security invoker set search_path = '' as $$select wellness_private.admin_grant(p_email, p_tier, p_days, p_credits)$$;
create or replace function public.admin_list_orders()
 returns table (id uuid, user_name text, kind text, tier text, period text, credits integer, amount_cents integer, provider text, status text, created_at timestamptz, ends_at timestamptz)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.admin_list_orders()$$;

revoke all on function wellness_private.my_plan(), public.my_plan(), wellness_private.list_plans(), public.list_plans(),
 wellness_private.choose_partner_plan(text), public.choose_partner_plan(text), wellness_private.my_orders(), public.my_orders(),
 wellness_private.admin_save_plan(text,text,text,text,numeric,integer,integer,integer,integer,integer,text[],boolean), public.admin_save_plan(text,text,text,text,numeric,integer,integer,integer,integer,integer,text[],boolean),
 wellness_private.admin_plan_settings(), public.admin_plan_settings(), wellness_private.admin_set_plan_settings(integer,text,text,integer), public.admin_set_plan_settings(integer,text,text,integer),
 wellness_private.admin_grant(text,text,integer,integer), public.admin_grant(text,text,integer,integer), wellness_private.admin_list_orders(), public.admin_list_orders()
 from public, anon, authenticated;
grant execute on function wellness_private.my_plan(), public.my_plan(), wellness_private.list_plans(), public.list_plans(),
 wellness_private.choose_partner_plan(text), public.choose_partner_plan(text), wellness_private.my_orders(), public.my_orders(),
 wellness_private.admin_save_plan(text,text,text,text,numeric,integer,integer,integer,integer,integer,text[],boolean), public.admin_save_plan(text,text,text,text,numeric,integer,integer,integer,integer,integer,text[],boolean),
 wellness_private.admin_plan_settings(), public.admin_plan_settings(), wellness_private.admin_set_plan_settings(integer,text,text,integer), public.admin_set_plan_settings(integer,text,text,integer),
 wellness_private.admin_grant(text,text,integer,integer), public.admin_grant(text,text,integer,integer), wellness_private.admin_list_orders(), public.admin_list_orders()
 to authenticated;

-- EDGE FUNCTIONS (só service_role) -----------------------------------------------------------------------------------
-- Consome 1 uso de IA: primeiro a cota do mês, depois os créditos. ok=false quando acabou.
create or replace function public.ai_worker_take(p_user uuid)
 returns table (ok boolean, quota integer, used integer, credits integer)
 language plpgsql security definer set search_path = '' as $fn$
#variable_conflict use_column
declare q integer := wellness_private.ai_quota_of(p_user); m date := wellness_private.month_sp(); u integer; k integer;
begin
 if not exists (select 1 from public.profiles p where p.id = p_user) then return query select false, 0, 0, 0; return; end if;
 insert into wellness_private.ai_usage (user_id, month) values (p_user, m) on conflict do nothing;
 select a.used into u from wellness_private.ai_usage a where a.user_id = p_user and a.month = m for update;
 select c.balance into k from wellness_private.ai_credits c where c.user_id = p_user for update;
 k := coalesce(k, 0);
 if q is null or u < q then
  update wellness_private.ai_usage set used = used + 1 where user_id = p_user and month = m;
  return query select true, q, u + 1, k; return;
 end if;
 if k > 0 then
  update wellness_private.ai_credits set balance = balance - 1 where user_id = p_user;
  return query select true, q, u, k - 1; return;
 end if;
 return query select false, q, u, 0;
end $fn$;
-- Devolve o uso quando a IA falhou (volta como crédito, para não depender do mês).
create or replace function public.ai_worker_refund(p_user uuid) returns void
 language sql security definer set search_path = '' as $fn$
 insert into wellness_private.ai_credits (user_id, balance) values (p_user, 1) on conflict (user_id) do update set balance = wellness_private.ai_credits.balance + 1
$fn$;

-- Cria o pedido (plano ou créditos) com o preço do catálogo.
create or replace function public.plan_worker_order(p_user uuid, p_kind text, p_tier text, p_period text, p_credits integer)
 returns table (order_id uuid, amount_cents integer, title text, payer_email text)
 language plpgsql security definer set search_path = '' as $fn$
declare who public.profiles; aud text; c public.plan_catalog; amount integer; label text; oid uuid;
begin
 select * into who from public.profiles p where p.id = p_user;
 if who.id is null or who.role = 'admin' or (who.role = 'profissional' and not who.approved) then return; end if;
 aud := case when who.role = 'profissional' then 'parceiro' else 'aluno' end;
 if p_kind = 'creditos' then
  if p_credits is null or p_credits not between 1 and 50 then return; end if;
  amount := p_credits * wellness_private.setting('credito_ia_centavos', '100')::int;
  label := p_credits || case when p_credits = 1 then ' uso extra de IA' else ' usos extras de IA' end;
  insert into public.platform_orders (user_id, kind, credits, amount_cents, provider) values (p_user, 'creditos', p_credits, amount, 'mercadopago') returning id into oid;
 elsif p_kind = 'plano' then
  select * into c from public.plan_catalog x where x.audience = aud and x.tier = p_tier and x.active;
  if c.tier is null or p_period not in ('mensal','anual') then return; end if;
  amount := case p_period when 'mensal' then c.price_month_cents else c.price_year_cents end;
  if amount < 100 then return; end if;
  label := 'Plano ' || c.name || case p_period when 'mensal' then ' (mensal)' else ' (anual)' end;
  update public.platform_orders set status = 'cancelado', updated_at = now() where user_id = p_user and status = 'pendente' and kind = 'plano';
  insert into public.platform_orders (user_id, kind, audience, tier, period, days, amount_cents, provider) values (p_user, 'plano', aud, p_tier, p_period, case p_period when 'mensal' then 30 else 365 end, amount, 'mercadopago') returning id into oid;
 else return; end if;
 return query select oid, amount, label, (select to_jsonb(u)->>'email' from auth.users u where u.id = p_user);
end $fn$;
create or replace function public.plan_worker_save_checkout(p_order uuid, p_checkout_id text, p_url text) returns void
 language sql security definer set search_path = '' as $fn$
 update public.platform_orders set checkout_id = left(p_checkout_id, 120), checkout_url = p_url, updated_at = now() where id = p_order and status = 'pendente'
$fn$;
-- Resultado conferido no provedor. Pago com o valor certo → libera o plano (somando ao período em vigor) ou os créditos.
create or replace function public.plan_worker_result(p_order uuid, p_provider text, p_payment_id text, p_status text, p_amount_cents integer) returns text
 language plpgsql security definer set search_path = '' as $fn$
declare o public.platform_orders; start_at timestamptz;
begin
 select * into o from public.platform_orders x where x.id = p_order for update;
 if not found or p_status not in ('pago','recusado','cancelado','estornado','pendente') then return 'ignorado'; end if;
 if o.status = 'pago' and p_status <> 'estornado' then return 'pago'; end if;
 if p_status = 'pago' and p_amount_cents >= o.amount_cents then
  if o.kind = 'plano' then
   start_at := greatest(now(), coalesce((select max(x.ends_at) from public.platform_orders x where x.user_id = o.user_id and x.kind = 'plano' and x.status = 'pago' and x.tier = o.tier and x.ends_at > now()), now()));
   update public.platform_orders set status = 'pago', provider = p_provider, provider_payment_id = p_payment_id, paid_at = now(), updated_at = now(),
    starts_at = start_at, ends_at = start_at + make_interval(days => o.days) where id = o.id;
   perform wellness_private.push_enqueue(o.user_id, 'plano', 'Plano ativado', 'Seu plano foi ativado. Aproveite!', '/acesso#plano');
  else
   update public.platform_orders set status = 'pago', provider = p_provider, provider_payment_id = p_payment_id, paid_at = now(), updated_at = now() where id = o.id;
   insert into wellness_private.ai_credits (user_id, balance) values (o.user_id, o.credits) on conflict (user_id) do update set balance = wellness_private.ai_credits.balance + excluded.balance;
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
revoke all on function public.ai_worker_take(uuid), public.ai_worker_refund(uuid), public.plan_worker_order(uuid,text,text,text,integer),
 public.plan_worker_save_checkout(uuid,text,text), public.plan_worker_result(uuid,text,text,text,integer) from public, anon, authenticated;
grant execute on function public.ai_worker_take(uuid), public.ai_worker_refund(uuid), public.plan_worker_order(uuid,text,text,text,integer),
 public.plan_worker_save_checkout(uuid,text,text), public.plan_worker_result(uuid,text,text,text,integer) to service_role;

-- Taxa por serviço do parceiro no pagamento online do sinal: a do plano dele (R$ 1, 2 ou 3). Sem taxa no plano,
-- vale a comissão em % do admin (padrão 0%).
create or replace function public.pay_worker_checkout_info(p_appointment uuid, p_student uuid)
 returns table (professional_id uuid, provider text, service_name text, professional_name text, starts_at timestamptz, deposit_cents integer, fee_cents integer, student_email text)
 language plpgsql stable security definer set search_path = '' as $fn$
declare x public.appointments; pct integer := coalesce((select s.value::int from wellness_private.app_settings s where s.key = 'comissao_sinal_percent'), 0); per integer;
begin
 select * into x from public.appointments a where a.id = p_appointment and a.student_id = p_student;
 if not found or x.status <> 'aguardando_sinal' or x.starts_at <= now() or x.deposit_cents <= 0 then return; end if;
 if exists (select 1 from public.payments p where p.appointment_id = x.id and p.status = 'pago') then return; end if;
 select c.fee_per_service_cents into per from wellness_private.effective_plan(x.professional_id) e
  join public.plan_catalog c on c.audience = e.audience and c.tier = e.tier;
 return query select x.professional_id, wellness_private.pro_online_provider(x.professional_id), x.service_name,
  (select p.display_name from public.profiles p where p.id = x.professional_id), x.starts_at, x.deposit_cents,
  case when coalesce(per, 0) > 0 then per else round(x.deposit_cents * pct / 100.0)::int end, (select to_jsonb(u)->>'email' from auth.users u where u.id = p_student);
end $fn$;
revoke all on function public.pay_worker_checkout_info(uuid,uuid) from public, anon, authenticated;
grant execute on function public.pay_worker_checkout_info(uuid,uuid) to service_role;

notify pgrst, 'reload schema';
