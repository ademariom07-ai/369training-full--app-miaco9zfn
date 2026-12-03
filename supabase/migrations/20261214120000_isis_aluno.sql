-- SQL 54. Ísis para o aluno, por plano.
-- * Busca por compatibilidade (todos os planos, inclusive o grátis, sem custo de IA): o aluno responde cidade, área,
--   objetivo, turno (manhã, tarde, noite) e formato (online, presencial, misto) e recebe os profissionais aprovados
--   ordenados por pontos, com os motivos. As respostas ficam salvas para a próxima vez.
-- * Questionário de saúde (PAR-Q, 7 perguntas) guardado: a Ísis só monta treino com ele respondido e sem "sim".
-- * Dieta sugerida pela IA para o próprio aluno: só com o recurso "dieta_ia" do plano (Pro e Premium). Se o aluno
--   tiver profissional ativo, o plano vai para a revisão dele (regra que já vale para o treino).
-- * Rotina da semana com o Radar 369 (recurso "rotina_semanal": Pro e Premium): uma por semana, gravada pela Ísis.

-- ===================== Preferências da busca =====================
create table public.match_preferences (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 city text check (city is null or char_length(city) between 2 and 80),
 modality text,
 goal text check (goal is null or char_length(goal) between 2 and 200),
 shift text check (shift is null or shift in ('manha','tarde','noite')),
 mode text check (mode is null or mode in ('online','presencial','misto')),
 updated_at timestamptz not null default now()
);
alter table public.match_preferences enable row level security;
revoke all on public.match_preferences from public, anon, authenticated;
grant select, insert, update, delete on public.match_preferences to service_role;
comment on table public.match_preferences is 'Respostas do aluno na busca por compatibilidade. Acesso só pelas funções match_*.';

create function wellness_private.my_match_preferences()
 returns table (city text, modality text, goal text, shift text, mode text)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 return query select coalesce(m.city, l.city), m.modality, m.goal, m.shift, m.mode
  from (select actor as id) x
  left join public.match_preferences m on m.user_id = x.id
  left join public.account_locations l on l.user_id = x.id;
end $fn$;

-- Profissionais aprovados ordenados por compatibilidade (até 10), com os motivos.
create function wellness_private.match_professionals(p_city text, p_modality text, p_goal text, p_shift text, p_mode text)
 returns table (professional_id uuid, display_name text, headline text, modalities text[], modes text[], city text, uf text,
  score integer, reasons text[], rating numeric, reviews integer, link_state text)
 language plpgsql security definer set search_path = '' as $fn$
#variable_conflict use_column
declare actor uuid := wellness_private.require_member();
 v_city text := nullif(btrim(regexp_replace(coalesce(p_city,''), '\s+', ' ', 'g')), '');
 v_goal text := nullif(btrim(regexp_replace(coalesce(p_goal,''), '\s+', ' ', 'g')), '');
 words text[]; lo smallint; hi smallint; today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
 if (p_modality is not null and not p_modality = any(wellness_private.modality_keys()))
  or (p_shift is not null and p_shift not in ('manha','tarde','noite')) or (p_mode is not null and p_mode not in ('online','presencial','misto'))
  or char_length(coalesce(v_city,'')) > 80 or char_length(coalesce(v_goal,'')) > 200 or (v_city is not null and char_length(v_city) < 2) then
  raise exception using errcode = '22023', message = 'Confira as respostas.'; end if;
 insert into public.match_preferences (user_id, city, modality, goal, shift, mode)
  values (actor, v_city, p_modality, case when char_length(coalesce(v_goal,'')) >= 2 then v_goal end, p_shift, p_mode)
  on conflict (user_id) do update set city = excluded.city, modality = excluded.modality, goal = excluded.goal, shift = excluded.shift, mode = excluded.mode, updated_at = now();
 -- Palavras do objetivo com 4 letras ou mais (sem acento), até 8.
 words := (select array_agg(w) from (select distinct w from regexp_split_to_table(wellness_private.place_key(coalesce(v_goal,'')), '[^a-z0-9]+') w where char_length(w) >= 4 limit 8) t);
 lo := case p_shift when 'manha' then 5 when 'tarde' then 12 when 'noite' then 18 end;
 hi := case p_shift when 'manha' then 11 when 'tarde' then 17 when 'noite' then 23 end;
 return query
 with pros as (
  select p.id, p.display_name, pp.headline,
   coalesce(pp.modalities, case when a.specialty is null then '{}'::text[] else array[a.specialty] end) as mods,
   coalesce(pp.modes, array['presencial']) as mds, l.city as pcity, l.uf as puf,
   wellness_private.place_key(concat_ws(' ', pp.headline, pp.bio, pp.experience, pp.education)) as txt
  from public.profiles p
  left join public.professional_profiles pp on pp.user_id = p.id
  left join public.professional_applications a on a.applicant_id = p.id and a.status = 'approved'
  left join public.account_locations l on l.user_id = p.id
  where p.role = 'profissional' and p.approved and btrim(p.display_name) <> '' and p.id <> actor
 ), scored as (
  select r.*,
   (p_modality is not null and p_modality = any(r.mods)) as f_mod,
   (v_city is not null and r.pcity is not null and wellness_private.place_key(r.pcity) = wellness_private.place_key(v_city)) as f_city,
   case when p_mode = 'online' then 'online' = any(r.mds) when p_mode = 'presencial' then 'presencial' = any(r.mds)
    when p_mode = 'misto' then 'online' = any(r.mds) and 'presencial' = any(r.mds) else false end as f_mode,
   (select count(*)::integer from unnest(coalesce(words,'{}')) w where position(w in r.txt) > 0) as f_goal,
   case when lo is null then 0 else (select count(*)::integer from public.professional_availability_days d, unnest(d.available_hours) h
    where d.professional_id = r.id and d.released and d.day between today - 28 and today + 28 and h between lo and hi) end as f_shift,
   s.average as avg_rating, s.total as n_reviews
  from pros r cross join lateral wellness_private.review_stats(r.id) s
  -- Área e formato são filtros: sem a área pedida ou sem atender online, o profissional não entra.
  where (p_modality is null or p_modality = any(r.mods))
   and (p_mode is distinct from 'online' or 'online' = any(r.mds))
   and (p_mode is distinct from 'presencial' or v_city is null or 'online' = any(r.mds) or r.pcity is null
        or wellness_private.place_key(r.pcity) = wellness_private.place_key(v_city))
 )
 select s.id, s.display_name, s.headline, s.mods, s.mds, s.pcity, s.puf,
  least(100, (case when s.f_mod then 30 else 0 end) + (case when s.f_city then 25 else 0 end) + (case when s.f_mode then 15 else 0 end)
   + least(15, s.f_goal * 8) + (case when s.f_shift > 0 then 10 else 0 end)
   + coalesce(round(greatest(0, s.avg_rating - 3) * 2.5)::integer, 0))::integer as score,
  array_remove(array[
   case when s.f_mod then 'Atua na área que você procura' end,
   case when s.f_city then 'Atende na sua cidade' end,
   case when s.f_mode and p_mode = 'online' then 'Atende online' when s.f_mode and p_mode = 'presencial' then 'Atende presencial'
    when s.f_mode then 'Atende online e presencial' end,
   case when s.f_goal > 0 then 'Trabalha com o seu objetivo' end,
   case when s.f_shift > 0 then 'Tem horários ' || case p_shift when 'manha' then 'de manhã' when 'tarde' then 'à tarde' else 'à noite' end end,
   case when s.avg_rating >= 4.5 and s.n_reviews >= 3 then 'Muito bem avaliado' end
  ], null),
  s.avg_rating, coalesce(s.n_reviews, 0),
  (select k.state from public.student_professional_links k where k.student_id = actor and k.professional_id = s.id and k.state in ('pending','active'))
 from scored s
 order by 8 desc, s.n_reviews desc nulls last, s.display_name, s.id
 limit 10;
end $fn$;

-- ===================== Questionário de saúde (PAR-Q) =====================
create table public.health_checks (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 answers boolean[] not null check (cardinality(answers) = 7 and array_position(answers, null) is null),
 answered_at timestamptz not null default now()
);
alter table public.health_checks enable row level security;
revoke all on public.health_checks from public, anon, authenticated;
grant select, insert, update, delete on public.health_checks to service_role;
comment on table public.health_checks is 'PAR-Q do aluno (7 respostas sim/não). Acesso só pelas funções *health_check*.';

create function wellness_private.save_health_check(p_answers boolean[]) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 if p_answers is null or cardinality(p_answers) <> 7 or array_position(p_answers, null) is not null then
  raise exception using errcode = '22023', message = 'Responda as 7 perguntas.'; end if;
 insert into public.health_checks (user_id, answers) values (actor, p_answers)
  on conflict (user_id) do update set answers = excluded.answers, answered_at = now();
end $fn$;

-- Situação do questionário: 'pendente' (nunca respondeu ou há mais de 12 meses), 'liberado' ou 'procure_profissional'.
create function wellness_private.my_health_check() returns table (status text, answered_at timestamptz)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); h public.health_checks;
begin
 select * into h from public.health_checks where user_id = actor;
 if not found or h.answered_at < now() - interval '12 months' then return query select 'pendente'::text, h.answered_at; return; end if;
 return query select case when true = any(h.answers) then 'procure_profissional' else 'liberado' end, h.answered_at;
end $fn$;

-- ===================== Dieta da IA para o próprio aluno =====================
create function wellness_private.has_feature(p_user uuid, p_feature text) returns boolean
 language plpgsql stable security definer set search_path = '' as $fn$
declare e record;
begin
 select * into e from wellness_private.effective_plan(p_user);
 return e.source = 'admin' or exists (select 1 from public.plan_catalog c where c.audience = e.audience and c.tier = e.tier and p_feature = any(c.features));
end $fn$;
revoke all on function wellness_private.has_feature(uuid, text) from public, anon, authenticated;

create or replace function wellness_private.check_routine_author(p_actor uuid, p_student uuid, p_kind text, p_source text) returns void
 language plpgsql stable security definer set search_path = '' as $fn$
declare area text;
begin
 if p_kind not in ('treino','dieta') or p_source not in ('profissional','ia_profissional','ia_aluno') then
  raise exception using errcode = '22023', message = 'Dados inválidos.'; end if;
 if p_actor = p_student then
  if p_source <> 'ia_aluno' or not exists (select 1 from public.profiles p where p.id = p_actor and p.role = 'aluno') then
   raise exception using errcode = '42501', message = 'O aluno pode criar só treino sugerido pela IA.'; end if;
  if p_kind = 'dieta' and not wellness_private.has_feature(p_actor, 'dieta_ia') then
   raise exception using errcode = '42501', message = 'A dieta pela Ísis faz parte dos planos Pro e Premium. Veja em "Meu plano".'; end if;
  return;
 end if;
 if p_source = 'ia_aluno' or wellness_private.active_pro_of(p_student) is distinct from p_actor then
  raise exception using errcode = '42501', message = 'Plano disponível só para alunos com acompanhamento ativo com você.'; end if;
 area := wellness_private.pro_area(p_actor);
 if p_kind = 'dieta' and area is distinct from 'nutricao' then
  raise exception using errcode = '42501', message = 'Dieta só pode ser prescrita por nutricionista.'; end if;
 if p_kind = 'treino' and coalesce(area,'') not in ('educacao_fisica','fisioterapia','artes_marciais') then
  raise exception using errcode = '42501', message = 'Treino só pode ser prescrito por profissional de educação física, fisioterapia ou artes marciais.'; end if;
end $fn$;
revoke all on function wellness_private.check_routine_author(uuid, uuid, text, text) from public, anon, authenticated;

-- ===================== Rotina da semana =====================
create table public.weekly_routines (
 id uuid primary key default gen_random_uuid(),
 student_id uuid not null references public.profiles(id) on delete cascade,
 week_start date not null check (extract(isodow from week_start) = 1),
 content jsonb not null check (jsonb_typeof(content) = 'object' and octet_length(content::text) <= 30000),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique (student_id, week_start)
);
alter table public.weekly_routines enable row level security;
revoke all on public.weekly_routines from public, anon, authenticated;
grant select, insert, update, delete on public.weekly_routines to service_role;
comment on table public.weekly_routines is 'Rotina da semana montada pela Ísis para o aluno (recurso rotina_semanal). Acesso só pelas funções *weekly_routine*.';

-- Conteúdo: {"summary": texto, "days": [{"key":"seg".."dom","focus","training","meals","habits"}], "radar": [{"title","tip"}], "notes"}.
create function wellness_private.valid_weekly_routine(p jsonb) returns boolean
 language sql immutable set search_path = '' as $fn$
 select jsonb_typeof(p) = 'object' and octet_length(p::text) <= 30000
  and jsonb_typeof(p->'summary') = 'string' and char_length(p->>'summary') between 1 and 1000
  and jsonb_typeof(p->'days') = 'array' and jsonb_array_length(p->'days') between 1 and 7
  and jsonb_typeof(coalesce(p->'radar','[]')) = 'array' and jsonb_array_length(coalesce(p->'radar','[]')) <= 5
  and not exists (select 1 from jsonb_array_elements(p->'days') d
   where jsonb_typeof(d) <> 'object' or coalesce(d->>'key','') not in ('seg','ter','qua','qui','sex','sab','dom')
    or char_length(coalesce(d->>'focus','')) > 120 or char_length(coalesce(d->>'training','')) > 600
    or char_length(coalesce(d->>'meals','')) > 600 or char_length(coalesce(d->>'habits','')) > 400)
  and not exists (select 1 from jsonb_array_elements(coalesce(p->'radar','[]')) r
   where jsonb_typeof(r) <> 'object' or char_length(coalesce(r->>'title','')) not between 1 and 300 or char_length(coalesce(r->>'tip','')) > 500)
$fn$;
revoke all on function wellness_private.valid_weekly_routine(jsonb) from public, anon, authenticated;

create function wellness_private.save_weekly_routine(p_week date, p_content jsonb) returns uuid
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); result uuid; today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
 if not exists (select 1 from public.profiles p where p.id = actor and p.role = 'aluno') or not wellness_private.has_feature(actor, 'rotina_semanal') then
  raise exception using errcode = '42501', message = 'A rotina da semana faz parte dos planos Pro e Premium. Veja em "Meu plano".'; end if;
 if p_week is null or extract(isodow from p_week) <> 1 or p_week not between today - 7 and today + 7 or not wellness_private.valid_weekly_routine(p_content) then
  raise exception using errcode = '22023', message = 'Rotina inválida.'; end if;
 insert into public.weekly_routines (student_id, week_start, content) values (actor, p_week, p_content)
  on conflict (student_id, week_start) do update set content = excluded.content, updated_at = now()
  returning id into result;
 return result;
end $fn$;

-- As últimas 4 rotinas do aluno (a mais recente primeiro).
create function wellness_private.my_weekly_routines() returns table (id uuid, week_start date, content jsonb, updated_at timestamptz)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 return query select w.id, w.week_start, w.content, w.updated_at from public.weekly_routines w where w.student_id = actor order by w.week_start desc limit 4;
end $fn$;

revoke all on function wellness_private.my_match_preferences(), wellness_private.match_professionals(text, text, text, text, text),
 wellness_private.save_health_check(boolean[]), wellness_private.my_health_check(), wellness_private.save_weekly_routine(date, jsonb),
 wellness_private.my_weekly_routines() from public, anon, authenticated;
grant execute on function wellness_private.my_match_preferences(), wellness_private.match_professionals(text, text, text, text, text),
 wellness_private.save_health_check(boolean[]), wellness_private.my_health_check(), wellness_private.save_weekly_routine(date, jsonb),
 wellness_private.my_weekly_routines() to authenticated;

-- ===================== Funções públicas =====================
create function public.my_match_preferences() returns table (city text, modality text, goal text, shift text, mode text)
 language sql stable security invoker set search_path = '' as $fn$ select * from wellness_private.my_match_preferences() $fn$;
create function public.match_professionals(p_city text, p_modality text, p_goal text, p_shift text, p_mode text)
 returns table (professional_id uuid, display_name text, headline text, modalities text[], modes text[], city text, uf text,
  score integer, reasons text[], rating numeric, reviews integer, link_state text)
 language sql security invoker set search_path = '' as $fn$ select * from wellness_private.match_professionals(p_city, p_modality, p_goal, p_shift, p_mode) $fn$;
create function public.save_health_check(p_answers boolean[]) returns void
 language sql security invoker set search_path = '' as $fn$ select wellness_private.save_health_check(p_answers) $fn$;
create function public.my_health_check() returns table (status text, answered_at timestamptz)
 language sql stable security invoker set search_path = '' as $fn$ select * from wellness_private.my_health_check() $fn$;
create function public.save_weekly_routine(p_week date, p_content jsonb) returns uuid
 language sql security invoker set search_path = '' as $fn$ select wellness_private.save_weekly_routine(p_week, p_content) $fn$;
create function public.my_weekly_routines() returns table (id uuid, week_start date, content jsonb, updated_at timestamptz)
 language sql stable security invoker set search_path = '' as $fn$ select * from wellness_private.my_weekly_routines() $fn$;
revoke all on function public.my_match_preferences(), public.match_professionals(text, text, text, text, text), public.save_health_check(boolean[]),
 public.my_health_check(), public.save_weekly_routine(date, jsonb), public.my_weekly_routines() from public, anon, authenticated;
grant execute on function public.my_match_preferences(), public.match_professionals(text, text, text, text, text), public.save_health_check(boolean[]),
 public.my_health_check(), public.save_weekly_routine(date, jsonb), public.my_weekly_routines() to authenticated;

notify pgrst, 'reload schema';
