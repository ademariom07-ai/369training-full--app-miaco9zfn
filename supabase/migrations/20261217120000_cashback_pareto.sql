-- SQL 58. Ranking único e cashback por posição (mesmo modelo do 369GAISER).
-- Pontos (por mês, horário de Brasília), iguais para alunos e parceiros, numa rede só:
--   PONTOS = PLANO × SERVIÇOS_NO_MÊS × INDICAÇÕES + AVALIAÇÃO + ANTIGUIDADE_EM_MESES
--   * PLANO: coeficiente do plano (Grátis 0, Básico 1, Pro 2, Pro Parceiro 2, Premium 3; editável no catálogo).
--   * SERVIÇOS: como antes (Pro Parceiro = 150 fixos).
--   * INDICAÇÕES: multiplicam tudo; 0 indicações contam como 1. Teto configurável (0 = sem teto).
--   * AVALIAÇÃO: média das últimas avaliações sem as 3 piores; sem avaliação vale 5.
--   * ANTIGUIDADE: meses completos desde o cadastro + 1 (quem entra começa com 6 pontos: 0 + 5 + 1).
--   * Empate: ganha quem tem mais meses e, depois, a maior nota.
-- Cashback do mês = % da receita da 369 no mês (planos, créditos de IA e taxa por serviço dos pagamentos online).
--   * Os 20% melhor colocados dividem 80% do valor; o resto da rede divide os outros 20% (tudo configurável).
--   * Dentro de cada grupo o valor cai em linha reta: 1º = 2 × valor_do_grupo ÷ (n × (1 + 1/razão)); último = 1º ÷ razão.
--   * Arredonda para centavos e a sobra vai para o 1º colocado, para o total fechar exato.
-- No dia 1 o mês anterior fecha como "prévia": o admin pode ajustar o valor total e depois confirma.

insert into wellness_private.app_settings (key, value) values
 ('cashback_percentual', '10'), ('cashback_topo_rede', '20'), ('cashback_topo_valor', '80'),
 ('cashback_razao_topo', '10'), ('cashback_razao_resto', '10'), ('pontos_teto_indicacoes', '0')
on conflict (key) do nothing;

alter table public.points_history add column if not exists grp text check (grp is null or grp in ('topo','rede'));
alter table public.points_history add column if not exists cashback_cents bigint not null default 0 check (cashback_cents >= 0);
create index if not exists points_history_month_place on public.points_history(month, place);

create table if not exists public.cashback_months (
 month date primary key check (extract(day from month) = 1),
 revenue_cents bigint not null check (revenue_cents >= 0),
 percent numeric not null check (percent between 0 and 100),
 total_cents bigint not null check (total_cents >= 0),
 status text not null default 'previa' check (status in ('previa','confirmado')),
 closed_at timestamptz not null default now(),
 confirmed_at timestamptz
);
alter table public.cashback_months enable row level security;
revoke all on public.cashback_months from public, anon, authenticated;
grant select, insert, update, delete on public.cashback_months to service_role;
comment on table public.cashback_months is 'Cashback de cada mês fechado (receita, %, total, prévia/confirmado). Acesso só pelas funções de pontos.';

-- ===================== Pontos =====================
create or replace function wellness_private.points_of(p_user uuid, p_month date)
 returns table (audience text, tier text, coefficient numeric, services numeric, referrals integer, rating numeric, months integer, points numeric)
 language plpgsql stable security definer set search_path = '' as $fn$
declare e record; c public.plan_catalog; m0 timestamptz; m1 timestamptz; created timestamptz; svc numeric := 0; refs integer; rat numeric; mon integer; pro uuid;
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
    svc := floor((coalesce((select sum(o.amount_cents) from public.platform_orders o where o.user_id = p_user and o.status = 'pago' and o.provider <> 'admin' and o.paid_at >= m0 and o.paid_at < m1), 0)
     + coalesce((select sum(k.price_cents) from public.content_grants g join public.professional_contents k on k.id = g.content_id
        where g.user_id = p_user and k.price_cents > 0 and g.created_at >= m0 and g.created_at < m1), 0)) / 100.0);
   end if;
  end if;
 end if;
 return query select e.audience, e.tier, coalesce(c.coefficient, 0), svc, refs, rat, mon,
  round(coalesce(c.coefficient, 0) * svc * mult + rat + mon, 2);
end $fn$;

-- Rede única: alunos e parceiros aprovados.
create or replace function wellness_private.ranked_all() returns setof uuid
 language sql stable security definer set search_path = '' as $fn$
 select p.id from public.profiles p where p.role = 'aluno' or (p.role = 'profissional' and p.approved)
$fn$;

-- ===================== Cashback =====================
-- Receita da 369 no mês: planos e créditos pagos (sem cortesias do admin) + taxa por serviço dos pagamentos online.
create or replace function wellness_private.platform_revenue(p_month date) returns bigint
 language sql stable security definer set search_path = '' as $fn$
 select coalesce((select sum(o.amount_cents) from public.platform_orders o where o.status = 'pago' and o.provider <> 'admin'
   and o.paid_at >= p_month::timestamp at time zone 'America/Sao_Paulo' and o.paid_at < (p_month + interval '1 month')::timestamp at time zone 'America/Sao_Paulo'), 0)
  + coalesce((select sum(p.fee_cents) from public.payments p where p.status = 'pago'
   and p.paid_at >= p_month::timestamp at time zone 'America/Sao_Paulo' and p.paid_at < (p_month + interval '1 month')::timestamp at time zone 'America/Sao_Paulo'), 0)
$fn$;
create or replace function wellness_private.cashback_pool(p_month date) returns bigint
 language sql stable security definer set search_path = '' as $fn$
 select round(wellness_private.platform_revenue(p_month) * least(100, greatest(0, wellness_private.setting('cashback_percentual', '10')::numeric)) / 100.0)::bigint
$fn$;

-- Divide p_total (centavos) entre p_n posições: topo e resto da rede, cada grupo em linha reta decrescente.
create or replace function wellness_private.cashback_split(p_total bigint, p_n integer)
 returns table (place integer, grp text, cents bigint)
 language plpgsql stable security definer set search_path = '' as $fn$
declare top_pct numeric := least(100, greatest(1, wellness_private.setting('cashback_topo_rede', '20')::numeric));
 share numeric := least(100, greatest(0, wellness_private.setting('cashback_topo_valor', '80')::numeric));
 r_top numeric := greatest(1, wellness_private.setting('cashback_razao_topo', '10')::numeric);
 r_rest numeric := greatest(1, wellness_private.setting('cashback_razao_resto', '10')::numeric);
 n_top integer; g_top bigint; g_rest bigint; i integer; k integer; g bigint; r numeric; start integer; first numeric; last numeric; c bigint[] := '{}';
begin
 if p_n is null or p_n <= 0 or p_total is null or p_total < 0 then return; end if;
 n_top := least(p_n, greatest(1, round(p_n * top_pct / 100.0)::int));
 g_top := case when n_top = p_n then p_total else round(p_total * share / 100.0)::bigint end;
 g_rest := p_total - g_top;
 for i in 1..p_n loop
  if i <= n_top then k := n_top; g := g_top; r := r_top; start := 0; else k := p_n - n_top; g := g_rest; r := r_rest; start := n_top; end if;
  if k = 1 then c := c || g;
  else
   first := 2.0 * g / (k * (1 + 1 / r)); last := first / r;
   c := c || round(first - (first - last) * (i - start - 1) / (k - 1))::bigint;
  end if;
 end loop;
 c[1] := c[1] + (p_total - (select sum(x) from unnest(c) x));
 return query select s.i::int, case when s.i <= n_top then 'topo' else 'rede' end, c[s.i] from generate_subscripts(c, 1) s(i);
end $fn$;

-- Ranking completo de um mês calculado na hora (mês corrente), com o cashback estimado para cada posição.
create or replace function wellness_private.live_month_ranking()
 returns table (user_id uuid, audience text, tier text, coefficient numeric, services numeric, referrals integer, rating numeric, months integer,
  points numeric, place integer, grp text, cashback_cents bigint)
 language sql stable security definer set search_path = '' as $fn$
 with s as (select x.id, p.created_at, q.* from wellness_private.ranked_all() x(id) join public.profiles p on p.id = x.id
   cross join lateral wellness_private.points_of(x.id, wellness_private.month_sp()) q),
 o as (select s.*, (row_number() over (order by s.points desc, s.months desc, s.rating desc, s.created_at, s.id))::int as pos from s)
 select o.id, o.audience, o.tier, o.coefficient, o.services, o.referrals, o.rating, o.months, o.points, o.pos, c.grp, coalesce(c.cents, 0)
 from o left join wellness_private.cashback_split(wellness_private.cashback_pool(wellness_private.month_sp()), (select count(*)::int from s)) c on c.place = o.pos
$fn$;

-- Fecha um mês (padrão: o anterior) como prévia. Não refaz mês já fechado. Retorna quantas pessoas entraram.
create or replace function wellness_private.close_points_month(p_month date default null) returns integer
 language plpgsql security definer set search_path = '' as $fn$
declare m date := coalesce(date_trunc('month', p_month)::date, (wellness_private.month_sp() - interval '1 month')::date); n integer; total bigint;
begin
 if m >= wellness_private.month_sp() then raise exception using errcode = '22023', message = 'Só meses que já terminaram.'; end if;
 if exists (select 1 from public.points_history h where h.month = m) then return 0; end if;
 total := wellness_private.cashback_pool(m);
 insert into public.points_history (user_id, month, audience, tier, coefficient, services, referrals, rating, months, points, place, grp, cashback_cents)
 with s as (select x.id, p.created_at, q.* from wellness_private.ranked_all() x(id) join public.profiles p on p.id = x.id
   cross join lateral wellness_private.points_of(x.id, m) q),
 o as (select s.*, (row_number() over (order by s.points desc, s.months desc, s.rating desc, s.created_at, s.id))::int as pos from s)
 select o.id, m, o.audience, o.tier, o.coefficient, o.services, o.referrals, o.rating, o.months, o.points, o.pos, c.grp, coalesce(c.cents, 0)
 from o left join wellness_private.cashback_split(total, (select count(*)::int from s)) c on c.place = o.pos;
 get diagnostics n = row_count;
 insert into public.cashback_months (month, revenue_cents, percent, total_cents)
  values (m, wellness_private.platform_revenue(m), least(100, greatest(0, wellness_private.setting('cashback_percentual', '10')::numeric)), case when n > 0 then total else 0 end)
  on conflict (month) do nothing;
 return n;
end $fn$;

-- Redistribui o total de um mês em prévia pelas posições já fechadas.
create or replace function wellness_private.redistribute_cashback(p_month date, p_total bigint) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare n integer := (select count(*)::int from public.points_history h where h.month = p_month);
begin
 update public.points_history h set grp = c.grp, cashback_cents = c.cents
  from wellness_private.cashback_split(p_total, n) c where h.month = p_month and h.place = c.place;
 update public.cashback_months set total_cents = case when n > 0 then p_total else 0 end where month = p_month;
end $fn$;

-- ===================== Aluno e parceiro =====================
drop function if exists public.my_points();
drop function if exists wellness_private.my_points();
create function wellness_private.my_points()
 returns table (month date, closed boolean, audience text, tier text, coefficient numeric, services numeric, referrals integer, rating numeric,
  months integer, points numeric, place integer, participants integer, grp text, cashback_cents bigint, cashback_status text)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); r record; total integer;
begin
 select * into r from wellness_private.live_month_ranking() l where l.user_id = actor;
 if r.user_id is null then return; end if;
 select count(*)::int into total from wellness_private.ranked_all();
 return query select wellness_private.month_sp(), false, r.audience, r.tier, r.coefficient, r.services, r.referrals, r.rating, r.months, r.points, r.place, total,
  r.grp, r.cashback_cents, 'estimado'::text;
 return query select h.month, true, h.audience, h.tier, h.coefficient, h.services, h.referrals, h.rating, h.months, h.points, h.place,
  (select count(*)::int from public.points_history z where z.month = h.month), h.grp, h.cashback_cents, coalesce(k.status, 'previa')
  from public.points_history h left join public.cashback_months k on k.month = h.month where h.user_id = actor order by h.month desc limit 12;
end $fn$;

-- Ranking único (top 50): mês corrente ao vivo (p_month nulo) ou mês fechado, com o cashback de cada posição.
drop function if exists public.points_ranking(text, date);
drop function if exists wellness_private.points_ranking(text, date);
create function wellness_private.points_ranking(p_month date)
 returns table (place integer, name text, points numeric, cashback_cents bigint, me boolean)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 if p_month is null or date_trunc('month', p_month)::date = wellness_private.month_sp() then
  return query select r.place, wellness_private.short_name(p.display_name), r.points, r.cashback_cents, r.user_id = actor
   from wellness_private.live_month_ranking() r join public.profiles p on p.id = r.user_id order by r.place limit 50;
 else
  return query select h.place, wellness_private.short_name(p.display_name), h.points, h.cashback_cents, h.user_id = actor
   from public.points_history h join public.profiles p on p.id = h.user_id
   where h.month = date_trunc('month', p_month)::date order by h.place, p.display_name limit 50;
 end if;
end $fn$;

-- ===================== Admin =====================
drop function if exists public.admin_points(text, date);
drop function if exists wellness_private.admin_points(text, date);
create function wellness_private.admin_points(p_month date)
 returns table (place integer, user_id uuid, name text, audience text, tier text, coefficient numeric, services numeric, referrals integer, rating numeric, months integer,
  points numeric, grp text, cashback_cents bigint)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 if p_month is null or date_trunc('month', p_month)::date = wellness_private.month_sp() then
  return query select r.place, r.user_id, p.display_name, r.audience, r.tier, r.coefficient, r.services, r.referrals, r.rating, r.months, r.points, r.grp, r.cashback_cents
   from wellness_private.live_month_ranking() r join public.profiles p on p.id = r.user_id order by r.place limit 1000;
 else
  return query select h.place, h.user_id, p.display_name, h.audience, h.tier, h.coefficient, h.services, h.referrals, h.rating, h.months, h.points, h.grp, h.cashback_cents
   from public.points_history h join public.profiles p on p.id = h.user_id
   where h.month = date_trunc('month', p_month)::date order by h.place, p.display_name limit 1000;
 end if;
end $fn$;

create or replace function wellness_private.admin_cashback_settings()
 returns table (percent numeric, top_network numeric, top_share numeric, ratio_top numeric, ratio_rest numeric, referral_cap integer, month_revenue_cents bigint, month_pool_cents bigint)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 return query select wellness_private.setting('cashback_percentual', '10')::numeric, wellness_private.setting('cashback_topo_rede', '20')::numeric,
  wellness_private.setting('cashback_topo_valor', '80')::numeric, wellness_private.setting('cashback_razao_topo', '10')::numeric,
  wellness_private.setting('cashback_razao_resto', '10')::numeric, wellness_private.setting('pontos_teto_indicacoes', '0')::int,
  wellness_private.platform_revenue(wellness_private.month_sp()), wellness_private.cashback_pool(wellness_private.month_sp());
end $fn$;
create or replace function wellness_private.admin_set_cashback_settings(p_percent numeric, p_top_network numeric, p_top_share numeric, p_ratio_top numeric, p_ratio_rest numeric, p_referral_cap integer)
 returns void language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 if p_percent is null or p_percent not between 0 and 100 or p_top_network is null or p_top_network not between 1 and 100 or p_top_share is null or p_top_share not between 0 and 100
  or p_ratio_top is null or p_ratio_top not between 1 and 100 or p_ratio_rest is null or p_ratio_rest not between 1 and 100 or p_referral_cap is null or p_referral_cap not between 0 and 1000 then
  raise exception using errcode = '22023', message = 'Confira os valores: percentuais de 0 a 100, razões de 1 a 100 e teto de 0 a 1000.'; end if;
 insert into wellness_private.app_settings (key, value) values
  ('cashback_percentual', p_percent::text), ('cashback_topo_rede', p_top_network::text), ('cashback_topo_valor', p_top_share::text),
  ('cashback_razao_topo', p_ratio_top::text), ('cashback_razao_resto', p_ratio_rest::text), ('pontos_teto_indicacoes', p_referral_cap::text)
 on conflict (key) do update set value = excluded.value;
end $fn$;

create or replace function wellness_private.admin_cashback_months()
 returns table (month date, revenue_cents bigint, percent numeric, total_cents bigint, status text, people integer, paid_people integer, confirmed_at timestamptz)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 return query select k.month, k.revenue_cents, k.percent, k.total_cents, k.status,
  (select count(*)::int from public.points_history h where h.month = k.month),
  (select count(*)::int from public.points_history h where h.month = k.month and h.cashback_cents > 0), k.confirmed_at
  from public.cashback_months k order by k.month desc limit 24;
end $fn$;

-- Ajusta o total de um mês em prévia (centavos) e redistribui.
create or replace function wellness_private.admin_set_cashback_total(p_month date, p_total_cents bigint) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin(); m date := date_trunc('month', p_month)::date; st text;
begin
 if p_total_cents is null or p_total_cents < 0 or p_total_cents > 100000000000 then raise exception using errcode = '22023', message = 'Valor inválido.'; end if;
 select k.status into st from public.cashback_months k where k.month = m for update;
 if st is null then raise exception using errcode = '22023', message = 'Feche ou recalcule o mês primeiro.'; end if;
 if st = 'confirmado' then raise exception using errcode = '22023', message = 'Este mês já foi confirmado.'; end if;
 perform wellness_private.redistribute_cashback(m, p_total_cents);
end $fn$;

-- Confirma o cashback de um mês em prévia e avisa quem recebeu.
create or replace function wellness_private.admin_confirm_cashback(p_month date) returns integer
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin(); m date := date_trunc('month', p_month)::date; h record; n integer := 0;
begin
 update public.cashback_months set status = 'confirmado', confirmed_at = now() where month = m and status = 'previa';
 if not found then raise exception using errcode = '22023', message = 'Não há prévia para confirmar neste mês.'; end if;
 for h in select x.user_id, x.cashback_cents, x.place from public.points_history x where x.month = m and x.cashback_cents > 0 loop
  n := n + 1;
  perform wellness_private.push_enqueue(h.user_id, 'plano', 'Seu cashback chegou',
   'Você ficou em ' || h.place || 'º no ranking de ' || to_char(m, 'MM/YYYY') || ' e tem R$ ' || replace(to_char(h.cashback_cents / 100.0, 'FM999999990.00'), '.', ',') || ' de cashback.', '/acesso#pontos');
 end loop;
 return n;
end $fn$;

create or replace function wellness_private.admin_close_points(p_month date) returns integer
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 return wellness_private.close_points_month(p_month);
end $fn$;
-- Refaz um mês fechado que ainda não foi confirmado (ex.: fechado antes desta regra).
create or replace function wellness_private.admin_recalculate_points(p_month date) returns integer
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin(); m date := date_trunc('month', p_month)::date;
begin
 if exists (select 1 from public.cashback_months k where k.month = m and k.status = 'confirmado') then
  raise exception using errcode = '22023', message = 'Este mês já foi confirmado.'; end if;
 delete from public.points_history where month = m;
 delete from public.cashback_months where month = m;
 return wellness_private.close_points_month(m);
end $fn$;

drop function if exists wellness_private.live_ranking(text);

revoke all on function wellness_private.ranked_all(), wellness_private.platform_revenue(date), wellness_private.cashback_pool(date), wellness_private.cashback_split(bigint, integer),
 wellness_private.live_month_ranking(), wellness_private.redistribute_cashback(date, bigint), wellness_private.my_points(), wellness_private.points_ranking(date),
 wellness_private.admin_points(date), wellness_private.admin_cashback_settings(), wellness_private.admin_set_cashback_settings(numeric, numeric, numeric, numeric, numeric, integer),
 wellness_private.admin_cashback_months(), wellness_private.admin_set_cashback_total(date, bigint), wellness_private.admin_confirm_cashback(date),
 wellness_private.admin_recalculate_points(date) from public, anon, authenticated;
grant execute on function wellness_private.my_points(), wellness_private.points_ranking(date), wellness_private.admin_points(date), wellness_private.admin_cashback_settings(),
 wellness_private.admin_set_cashback_settings(numeric, numeric, numeric, numeric, numeric, integer), wellness_private.admin_cashback_months(),
 wellness_private.admin_set_cashback_total(date, bigint), wellness_private.admin_confirm_cashback(date), wellness_private.admin_recalculate_points(date) to authenticated;

-- ===================== Funções públicas =====================
create function public.my_points()
 returns table (month date, closed boolean, audience text, tier text, coefficient numeric, services numeric, referrals integer, rating numeric,
  months integer, points numeric, place integer, participants integer, grp text, cashback_cents bigint, cashback_status text)
 language sql stable security invoker set search_path = '' as $fn$ select * from wellness_private.my_points() $fn$;
create function public.points_ranking(p_month date) returns table (place integer, name text, points numeric, cashback_cents bigint, me boolean)
 language sql stable security invoker set search_path = '' as $fn$ select * from wellness_private.points_ranking(p_month) $fn$;
create function public.admin_points(p_month date)
 returns table (place integer, user_id uuid, name text, audience text, tier text, coefficient numeric, services numeric, referrals integer, rating numeric, months integer,
  points numeric, grp text, cashback_cents bigint)
 language sql stable security invoker set search_path = '' as $fn$ select * from wellness_private.admin_points(p_month) $fn$;
create or replace function public.admin_cashback_settings()
 returns table (percent numeric, top_network numeric, top_share numeric, ratio_top numeric, ratio_rest numeric, referral_cap integer, month_revenue_cents bigint, month_pool_cents bigint)
 language sql stable security invoker set search_path = '' as $fn$ select * from wellness_private.admin_cashback_settings() $fn$;
create or replace function public.admin_set_cashback_settings(p_percent numeric, p_top_network numeric, p_top_share numeric, p_ratio_top numeric, p_ratio_rest numeric, p_referral_cap integer)
 returns void language sql security invoker set search_path = '' as $fn$
 select wellness_private.admin_set_cashback_settings(p_percent, p_top_network, p_top_share, p_ratio_top, p_ratio_rest, p_referral_cap) $fn$;
create or replace function public.admin_cashback_months()
 returns table (month date, revenue_cents bigint, percent numeric, total_cents bigint, status text, people integer, paid_people integer, confirmed_at timestamptz)
 language sql stable security invoker set search_path = '' as $fn$ select * from wellness_private.admin_cashback_months() $fn$;
create or replace function public.admin_set_cashback_total(p_month date, p_total_cents bigint) returns void
 language sql security invoker set search_path = '' as $fn$ select wellness_private.admin_set_cashback_total(p_month, p_total_cents) $fn$;
create or replace function public.admin_confirm_cashback(p_month date) returns integer
 language sql security invoker set search_path = '' as $fn$ select wellness_private.admin_confirm_cashback(p_month) $fn$;
create or replace function public.admin_recalculate_points(p_month date) returns integer
 language sql security invoker set search_path = '' as $fn$ select wellness_private.admin_recalculate_points(p_month) $fn$;
revoke all on function public.my_points(), public.points_ranking(date), public.admin_points(date), public.admin_cashback_settings(),
 public.admin_set_cashback_settings(numeric, numeric, numeric, numeric, numeric, integer), public.admin_cashback_months(), public.admin_set_cashback_total(date, bigint),
 public.admin_confirm_cashback(date), public.admin_recalculate_points(date) from public, anon, authenticated;
grant execute on function public.my_points(), public.points_ranking(date), public.admin_points(date), public.admin_cashback_settings(),
 public.admin_set_cashback_settings(numeric, numeric, numeric, numeric, numeric, integer), public.admin_cashback_months(), public.admin_set_cashback_total(date, bigint),
 public.admin_confirm_cashback(date), public.admin_recalculate_points(date) to authenticated;

notify pgrst, 'reload schema';
