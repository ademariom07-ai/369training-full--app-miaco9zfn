-- SQL 55. Pontos mensais, ranking e indicações.
-- Fórmula (por mês, horário de Brasília):
--   PONTOS = COEFICIENTE × SERVIÇOS × (INDICAÇÕES / 9 + 1) + NOTA + ANTIGUIDADE
--   * COEFICIENTE: do plano em vigor (catálogo editável no admin). Aluno vinculado usa o plano do profissional.
--   * SERVIÇOS:
--     - parceiro: aulas concluídas no mês com avaliação do aluno (feita depois do início da aula); Pro Parceiro usa os
--       serviços fixos do plano (150);
--     - aluno vinculado: aulas concluídas no mês com o profissional do vínculo;
--     - aluno sem vínculo: cada R$ 1 gasto no mês em planos e conteúdos pagos.
--   * INDICAÇÕES: contas novas que entraram no mês pelo link de indicação da pessoa.
--   * NOTA: média das últimas 100 avaliações, sem as 3 piores (0 sem avaliações).
--   * ANTIGUIDADE: meses completos desde o cadastro.
--   * Plano grátis: só NOTA + ANTIGUIDADE.
-- O mês corrente é calculado na hora; no dia 1 o mês anterior é fechado no histórico com a posição de cada um
-- (alunos e parceiros em rankings separados). O cashback por posição será definido depois.

-- ===================== Indicações =====================
create table public.referral_codes (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 code text not null unique check (code ~ '^[A-Z0-9]{7}$'),
 created_at timestamptz not null default now()
);
create table public.referrals (
 referred_id uuid primary key references public.profiles(id) on delete cascade,
 referrer_id uuid not null references public.profiles(id) on delete cascade,
 created_at timestamptz not null default now(),
 check (referred_id <> referrer_id)
);
create index referrals_referrer on public.referrals(referrer_id, created_at desc);
alter table public.referral_codes enable row level security;
alter table public.referrals enable row level security;
revoke all on public.referral_codes, public.referrals from public, anon, authenticated;
grant select, insert, update, delete on public.referral_codes, public.referrals to service_role;
comment on table public.referrals is 'Quem entrou pelo link de indicação de quem. Acesso só pelas funções *referral*.';

-- Código da pessoa (criado na primeira vez) e quantas indicações ela tem no mês e no total.
create function wellness_private.my_referral() returns table (code text, month_count integer, total integer)
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); c text; tries integer := 0;
begin
 select r.code into c from public.referral_codes r where r.user_id = actor;
 while c is null and tries < 10 loop
  tries := tries + 1;
  begin
   insert into public.referral_codes (user_id, code)
    values (actor, upper(substr(md5(random()::text || clock_timestamp()::text || actor::text), 1, 7)))
    returning referral_codes.code into c;
  exception when unique_violation then c := null; when check_violation then c := null;
  end;
 end loop;
 if c is null then raise exception using errcode = '55000', message = 'Tente de novo.'; end if;
 return query select c,
  (select count(*)::int from public.referrals r where r.referrer_id = actor and (r.created_at at time zone 'America/Sao_Paulo')::date >= wellness_private.month_sp()),
  (select count(*)::int from public.referrals r where r.referrer_id = actor);
end $fn$;

-- Conta nova (até 7 dias) registra quem a indicou. Retorna true quando registrou.
create function wellness_private.claim_referral(p_code text) returns boolean
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); who uuid;
begin
 select r.user_id into who from public.referral_codes r where r.code = upper(btrim(coalesce(p_code,'')));
 if who is null or who = actor or exists (select 1 from public.referrals x where x.referred_id = actor)
  or not exists (select 1 from public.profiles p where p.id = actor and p.created_at > now() - interval '7 days') then return false; end if;
 insert into public.referrals (referred_id, referrer_id) values (actor, who) on conflict do nothing;
 return found;
end $fn$;

-- ===================== Cálculo =====================
create function wellness_private.points_of(p_user uuid, p_month date)
 returns table (audience text, tier text, coefficient numeric, services numeric, referrals integer, rating numeric, months integer, points numeric)
 language plpgsql stable security definer set search_path = '' as $fn$
declare e record; c public.plan_catalog; m0 timestamptz; m1 timestamptz; created timestamptz; svc numeric := 0; refs integer; rat numeric; mon integer; pro uuid;
begin
 select * into e from wellness_private.effective_plan(p_user);
 if e.audience is null or e.source = 'admin' then return; end if;
 select * into c from public.plan_catalog x where x.audience = e.audience and x.tier = e.tier;
 m0 := p_month::timestamp at time zone 'America/Sao_Paulo';
 m1 := (p_month + interval '1 month')::timestamp at time zone 'America/Sao_Paulo';
 select p.created_at into created from public.profiles p where p.id = p_user;
 rat := coalesce((select s.average from wellness_private.review_stats(p_user) s), 0);
 mon := greatest(0, (extract(year from age(least(m1, now()), created)) * 12 + extract(month from age(least(m1, now()), created)))::int);
 refs := (select count(*)::int from public.referrals r where r.referrer_id = p_user and r.created_at >= m0 and r.created_at < m1);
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
  round(case when e.tier = 'gratis' then 0 else coalesce(c.coefficient, 0) * svc * (refs / 9.0 + 1) end + rat + mon, 2);
end $fn$;

-- ===================== Histórico =====================
create table public.points_history (
 user_id uuid not null references public.profiles(id) on delete cascade,
 month date not null check (extract(day from month) = 1),
 audience text not null check (audience in ('aluno','parceiro')),
 tier text not null,
 coefficient numeric not null,
 services numeric not null,
 referrals integer not null,
 rating numeric not null,
 months integer not null,
 points numeric not null,
 place integer not null,
 closed_at timestamptz not null default now(),
 primary key (user_id, month)
);
create index points_history_rank on public.points_history(month, audience, place);
alter table public.points_history enable row level security;
revoke all on public.points_history from public, anon, authenticated;
grant select, insert, update, delete on public.points_history to service_role;
comment on table public.points_history is 'Pontos fechados de cada mês, com a posição no ranking. Acesso só pelas funções de pontos.';

-- Quem entra no ranking: alunos e parceiros aprovados.
create function wellness_private.ranked_people(p_audience text) returns setof uuid
 language sql stable security definer set search_path = '' as $fn$
 select p.id from public.profiles p
 where case p_audience when 'aluno' then p.role = 'aluno' when 'parceiro' then p.role = 'profissional' and p.approved else false end
$fn$;

-- Fecha um mês (padrão: o anterior). Não refaz mês já fechado. Retorna quantas pessoas entraram.
create function wellness_private.close_points_month(p_month date default null) returns integer
 language plpgsql security definer set search_path = '' as $fn$
declare m date := coalesce(date_trunc('month', p_month)::date, (wellness_private.month_sp() - interval '1 month')::date); n integer;
begin
 if m >= wellness_private.month_sp() then raise exception using errcode = '22023', message = 'Só meses que já terminaram.'; end if;
 if exists (select 1 from public.points_history h where h.month = m) then return 0; end if;
 insert into public.points_history (user_id, month, audience, tier, coefficient, services, referrals, rating, months, points, place)
 select x.id, m, s.audience, s.tier, s.coefficient, s.services, s.referrals, s.rating, s.months, s.points,
  rank() over (partition by s.audience order by s.points desc)
 from (select id from wellness_private.ranked_people('aluno') id union all select id from wellness_private.ranked_people('parceiro') id) x
 cross join lateral wellness_private.points_of(x.id, m) s;
 get diagnostics n = row_count;
 return n;
end $fn$;

-- Ranking ao vivo do mês corrente (até p_limit), com a posição de todos.
create function wellness_private.live_ranking(p_audience text)
 returns table (user_id uuid, points numeric, place integer)
 language sql stable security definer set search_path = '' as $fn$
 select x.id, s.points, (rank() over (order by s.points desc))::int
 from wellness_private.ranked_people(p_audience) x(id) cross join lateral wellness_private.points_of(x.id, wellness_private.month_sp()) s
$fn$;

-- Nome curto para o ranking público: primeiro nome e inicial do sobrenome.
create function wellness_private.short_name(p text) returns text language sql immutable set search_path = '' as $fn$
 select case when array_length(regexp_split_to_array(btrim(coalesce(p,'')), '\s+'), 1) > 1
  then split_part(btrim(p), ' ', 1) || ' ' || left(regexp_replace(btrim(p), '^.*\s', ''), 1) || '.'
  else coalesce(nullif(btrim(p), ''), 'Participante') end
$fn$;

-- Meus pontos: o mês corrente detalhado, minha posição e os últimos 12 meses fechados.
create function wellness_private.my_points()
 returns table (month date, closed boolean, audience text, tier text, coefficient numeric, services numeric, referrals integer, rating numeric,
  months integer, points numeric, place integer, participants integer)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); s record; aud text; pos integer; total integer;
begin
 select * into s from wellness_private.points_of(actor, wellness_private.month_sp());
 if s.audience is null then return; end if;
 aud := s.audience;
 select r.place into pos from wellness_private.live_ranking(aud) r where r.user_id = actor;
 select count(*)::int into total from wellness_private.ranked_people(aud);
 return query select wellness_private.month_sp(), false, s.audience, s.tier, s.coefficient, s.services, s.referrals, s.rating, s.months, s.points, pos, total;
 return query select h.month, true, h.audience, h.tier, h.coefficient, h.services, h.referrals, h.rating, h.months, h.points, h.place,
  (select count(*)::int from public.points_history z where z.month = h.month and z.audience = h.audience)
  from public.points_history h where h.user_id = actor order by h.month desc limit 12;
end $fn$;

-- Ranking (top 50) de alunos ou parceiros: mês corrente ao vivo (p_month nulo) ou mês fechado.
create function wellness_private.points_ranking(p_audience text, p_month date)
 returns table (place integer, name text, points numeric, me boolean)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 if p_audience not in ('aluno','parceiro') then raise exception using errcode = '22023', message = 'Dados inválidos.'; end if;
 if p_month is null or date_trunc('month', p_month)::date = wellness_private.month_sp() then
  return query select r.place, wellness_private.short_name(p.display_name), r.points, r.user_id = actor
   from wellness_private.live_ranking(p_audience) r join public.profiles p on p.id = r.user_id
   order by r.place, p.display_name limit 50;
 else
  return query select h.place, wellness_private.short_name(p.display_name), h.points, h.user_id = actor
   from public.points_history h join public.profiles p on p.id = h.user_id
   where h.month = date_trunc('month', p_month)::date and h.audience = p_audience
   order by h.place, p.display_name limit 50;
 end if;
end $fn$;

-- Admin: ranking completo com nome inteiro e os componentes; fechamento manual.
create function wellness_private.admin_points(p_audience text, p_month date)
 returns table (place integer, user_id uuid, name text, tier text, coefficient numeric, services numeric, referrals integer, rating numeric, months integer, points numeric)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 if p_audience not in ('aluno','parceiro') then raise exception using errcode = '22023', message = 'Dados inválidos.'; end if;
 if p_month is null or date_trunc('month', p_month)::date = wellness_private.month_sp() then
  return query select (rank() over (order by s.points desc))::int, x.id, p.display_name, s.tier, s.coefficient, s.services, s.referrals, s.rating, s.months, s.points
   from wellness_private.ranked_people(p_audience) x(id) join public.profiles p on p.id = x.id
   cross join lateral wellness_private.points_of(x.id, wellness_private.month_sp()) s order by 1, p.display_name limit 500;
 else
  return query select h.place, h.user_id, p.display_name, h.tier, h.coefficient, h.services, h.referrals, h.rating, h.months, h.points
   from public.points_history h join public.profiles p on p.id = h.user_id
   where h.month = date_trunc('month', p_month)::date and h.audience = p_audience order by h.place, p.display_name limit 500;
 end if;
end $fn$;
create function wellness_private.admin_close_points(p_month date) returns integer
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 return wellness_private.close_points_month(p_month);
end $fn$;
create function wellness_private.points_months() returns table (month date)
 language sql stable security definer set search_path = '' as $fn$
 select distinct h.month from public.points_history h order by 1 desc limit 24
$fn$;

revoke all on function wellness_private.my_referral(), wellness_private.claim_referral(text), wellness_private.points_of(uuid, date),
 wellness_private.ranked_people(text), wellness_private.close_points_month(date), wellness_private.live_ranking(text), wellness_private.short_name(text),
 wellness_private.my_points(), wellness_private.points_ranking(text, date), wellness_private.admin_points(text, date), wellness_private.admin_close_points(date),
 wellness_private.points_months() from public, anon, authenticated;
grant execute on function wellness_private.my_referral(), wellness_private.claim_referral(text), wellness_private.my_points(),
 wellness_private.points_ranking(text, date), wellness_private.admin_points(text, date), wellness_private.admin_close_points(date), wellness_private.points_months() to authenticated;

-- Fechamento automático: dia 1, 00h10 de Brasília (03h10 UTC), fecha o mês anterior.
do $sched$
begin
 if exists (select 1 from pg_namespace where nspname = 'cron') then
  perform cron.schedule('wellness-points-close', '10 3 1 * *', 'select wellness_private.close_points_month(null)');
 end if;
end $sched$;

-- ===================== Funções públicas =====================
create function public.my_referral() returns table (code text, month_count integer, total integer)
 language sql security invoker set search_path = '' as $fn$ select * from wellness_private.my_referral() $fn$;
create function public.claim_referral(p_code text) returns boolean
 language sql security invoker set search_path = '' as $fn$ select wellness_private.claim_referral(p_code) $fn$;
create function public.my_points()
 returns table (month date, closed boolean, audience text, tier text, coefficient numeric, services numeric, referrals integer, rating numeric,
  months integer, points numeric, place integer, participants integer)
 language sql stable security invoker set search_path = '' as $fn$ select * from wellness_private.my_points() $fn$;
create function public.points_ranking(p_audience text, p_month date) returns table (place integer, name text, points numeric, me boolean)
 language sql stable security invoker set search_path = '' as $fn$ select * from wellness_private.points_ranking(p_audience, p_month) $fn$;
create function public.admin_points(p_audience text, p_month date)
 returns table (place integer, user_id uuid, name text, tier text, coefficient numeric, services numeric, referrals integer, rating numeric, months integer, points numeric)
 language sql stable security invoker set search_path = '' as $fn$ select * from wellness_private.admin_points(p_audience, p_month) $fn$;
create function public.admin_close_points(p_month date) returns integer
 language sql security invoker set search_path = '' as $fn$ select wellness_private.admin_close_points(p_month) $fn$;
create function public.points_months() returns table (month date)
 language sql stable security invoker set search_path = '' as $fn$ select * from wellness_private.points_months() $fn$;
revoke all on function public.my_referral(), public.claim_referral(text), public.my_points(), public.points_ranking(text, date), public.admin_points(text, date),
 public.admin_close_points(date), public.points_months() from public, anon, authenticated;
grant execute on function public.my_referral(), public.claim_referral(text), public.my_points(), public.points_ranking(text, date), public.admin_points(text, date),
 public.admin_close_points(date), public.points_months() to authenticated;

notify pgrst, 'reload schema';
