-- SQL 76: ranking de exercícios simplificado, com três fontes (substitui a revisão do SQL 75).
-- * O ranking só informa a Ísis e os parceiros sobre os melhores exercícios de cada músculo. Não há mais
--   rascunho/revisão/revisor: tudo que não foi ocultado pelo admin aparece.
-- * A nota final (0 a 100) é a média ponderada das notas que existirem:
--   1. pesquisa científica (science_score): estudos; a equipe 369 edita, a pesquisa na web só preenche se estiver vazia;
--   2. profissionais da web (web_score): o quanto profissionais e entidades reconhecidas recomendam, buscado pela IA
--      na web (Edge Function "radar", modo ranking), com os links;
--   3. profissionais da plataforma (platform_score): quantos profissionais da 369 prescreveram o exercício em treinos
--      publicados nos últimos 12 meses (só conta a partir de um mínimo de profissionais, para não expor ninguém).
-- * Pesos e mínimo ficam em app_settings e o admin muda no app. Recalcula todo dia e a cada edição.
-- * Exercícios muito prescritos na plataforma que ainda não estão no ranking viram sugestões: o admin adiciona
--   ou a pesquisa na web avalia e inclui.

-- 1. Revisão sai: tudo vira publicado (ou continua arquivado = oculto).
update public.exercise_rankings set status = 'publicado' where status in ('rascunho','revisao');
alter table public.exercise_rankings drop constraint if exists exercise_rankings_status_check;
alter table public.exercise_rankings add constraint exercise_rankings_status_check check (status in ('publicado','arquivado'));
alter table public.exercise_rankings alter column status set default 'publicado';

drop function if exists public.set_exercise_ranking_status(uuid, text, text);
drop function if exists wellness_private.set_exercise_ranking_status(uuid, text, text);
drop function if exists public.admin_ranking_reviewers();
drop function if exists wellness_private.admin_ranking_reviewers();
drop function if exists public.admin_set_ranking_reviewer(uuid, boolean);
drop function if exists wellness_private.admin_set_ranking_reviewer(uuid, boolean);
drop function if exists public.save_exercise_ranking(uuid, text, text, integer, text, text, text, text, jsonb);
drop function if exists wellness_private.save_exercise_ranking(uuid, text, text, integer, text, text, text, text, jsonb);
drop function if exists public.list_exercise_ranking(text);
drop function if exists wellness_private.list_exercise_ranking(text);

-- ranking_role sem revisor (antes de apagar a tabela de revisores).
create or replace function wellness_private.ranking_role() returns text
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); r text := wellness_private.radar_viewer();
begin
 return case when r = 'admin' then 'admin' else 'parceiro' end;
end $fn$;
revoke all on function wellness_private.ranking_role() from public, anon, authenticated;
grant execute on function wellness_private.ranking_role() to authenticated;
drop table if exists public.ranking_reviewers;

alter table public.exercise_rankings drop column if exists review_note, drop column if exists reviewed_by, drop column if exists reviewed_at;

-- 2. As três notas.
alter table public.exercise_rankings
 add column if not exists science_score smallint check (science_score between 0 and 100),
 add column if not exists web_score smallint check (web_score between 0 and 100),
 add column if not exists web_sources jsonb not null default '[]',
 add column if not exists web_updated_at timestamptz,
 add column if not exists platform_score smallint check (platform_score between 0 and 100),
 add column if not exists platform_pros integer not null default 0 check (platform_pros >= 0),
 add column if not exists aliases text[] not null default '{}' check (cardinality(aliases) <= 12),
 add column if not exists origin text not null default 'equipe' check (origin in ('equipe','web','plataforma'));
alter table public.exercise_rankings alter column score drop not null;
-- Notas iniciais: com estudos = ciência; sem estudos (prática) = profissionais.
update public.exercise_rankings set science_score = score where science_score is null and web_score is null and jsonb_array_length(sources) > 0;
update public.exercise_rankings set web_score = score where science_score is null and web_score is null;

insert into wellness_private.app_settings (key, value) values
 ('ranking_peso_ciencia', '50'), ('ranking_peso_web', '25'), ('ranking_peso_plataforma', '25'), ('ranking_min_profissionais', '3')
 on conflict (key) do nothing;

-- Nome comparável: sem acento, minúsculo, só letras e números.
create or replace function wellness_private.ranking_norm(v text) returns text
 language sql immutable set search_path = '' as $fn$
 select btrim(regexp_replace(translate(lower(coalesce(v, '')), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'), '[^a-z0-9]+', ' ', 'g'))
$fn$;
revoke all on function wellness_private.ranking_norm(text) from public, anon, authenticated;

create or replace function wellness_private.ranking_setting(p_key text, p_default integer) returns integer
 language sql stable security definer set search_path = '' as $fn$
 select coalesce((select case when s.value ~ '^\d{1,3}$' then s.value::int end from wellness_private.app_settings s where s.key = p_key), p_default)
$fn$;
revoke all on function wellness_private.ranking_setting(text, integer) from public, anon, authenticated;

-- Nomes que contam como "o mesmo exercício": nome, apelidos e o exercício da biblioteca ligado.
create or replace function wellness_private.ranking_keys(p_id uuid) returns setof text
 language sql stable security definer set search_path = '' as $fn$
 select distinct k from (
  select wellness_private.ranking_norm(r.name) k from public.exercise_rankings r where r.id = p_id
  union all select wellness_private.ranking_norm(a) from public.exercise_rankings r, unnest(r.aliases) a where r.id = p_id
  union all select wellness_private.ranking_norm(l.name) from public.exercise_rankings r join public.exercise_library l on l.id = r.library_id where r.id = p_id
  union all select wellness_private.ranking_norm(a) from public.exercise_rankings r join public.exercise_library l on l.id = r.library_id, unnest(l.aliases) a where r.id = p_id
 ) x where char_length(k) >= 3
$fn$;
revoke all on function wellness_private.ranking_keys(uuid) from public, anon, authenticated;

-- Exercícios prescritos por profissionais da 369 (treinos publicados nos últimos 12 meses): nome normalizado → profissional.
create or replace function wellness_private.ranking_prescriptions() returns table (k text, label text, author uuid)
 language sql stable security definer set search_path = '' as $fn$
 select distinct wellness_private.ranking_norm(i->>'name'), btrim(i->>'name'), p.author_id
  from public.routine_plans p join public.profiles pr on pr.id = p.author_id and pr.role = 'profissional'
  cross join lateral jsonb_array_elements(case when jsonb_typeof(p.structure->'days') = 'array' then p.structure->'days' else '[]' end) d
  cross join lateral jsonb_array_elements(case when jsonb_typeof(d->'items') = 'array' then d->'items' else '[]' end) i
  where p.kind = 'treino' and p.source in ('profissional','ia_profissional') and p.status in ('publicado','arquivado')
   and coalesce(p.published_at, p.updated_at) > now() - interval '365 days' and coalesce(i->>'name', '') <> ''
$fn$;
revoke all on function wellness_private.ranking_prescriptions() from public, anon, authenticated;

-- Recalcula a nota da plataforma e a nota final de todos. Retorna quantos exercícios têm nota.
create or replace function wellness_private.ranking_recompute() returns integer
 language plpgsql security definer set search_path = '' as $fn$
declare ws int := wellness_private.ranking_setting('ranking_peso_ciencia', 50); ww int := wellness_private.ranking_setting('ranking_peso_web', 25);
 wp int := wellness_private.ranking_setting('ranking_peso_plataforma', 25); min_pros int := greatest(1, wellness_private.ranking_setting('ranking_min_profissionais', 3)); n int;
begin
 with rx as (select distinct x.k, x.author from wellness_private.ranking_prescriptions() x),
 keys as (select r2.id, wellness_private.ranking_keys(r2.id) k from public.exercise_rankings r2),
 u as (select r2.id, (select count(distinct rx.author)::int from keys join rx on rx.k = keys.k where keys.id = r2.id) pros from public.exercise_rankings r2)
 update public.exercise_rankings r set platform_pros = u.pros from u where u.id = r.id and r.platform_pros is distinct from u.pros;
 -- 50 a 100: proporcional ao mais prescrito do mesmo músculo (abaixo do mínimo de profissionais não conta).
 update public.exercise_rankings r set platform_score = case when r.platform_pros >= min_pros and t.top > 0 then round(50 + 50.0 * r.platform_pros / t.top) end
  from (select r2.muscle, coalesce(max(r2.platform_pros) filter (where r2.status = 'publicado' and r2.platform_pros >= min_pros), 0) top from public.exercise_rankings r2 group by r2.muscle) t
  where t.muscle = r.muscle;
 update public.exercise_rankings r set score = f.v from (
  select id, case when (case when science_score is not null then ws else 0 end + case when web_score is not null then ww else 0 end + case when platform_score is not null then wp else 0 end) > 0
   then round((coalesce(science_score, 0) * ws * (science_score is not null)::int + coalesce(web_score, 0) * ww * (web_score is not null)::int + coalesce(platform_score, 0) * wp * (platform_score is not null)::int)::numeric
    / (case when science_score is not null then ws else 0 end + case when web_score is not null then ww else 0 end + case when platform_score is not null then wp else 0 end))::smallint
   -- Todas as fontes existentes com peso zero: usa a primeira que houver.
   else coalesce(science_score, web_score, platform_score) end v
  from public.exercise_rankings) f
  where f.id = r.id and r.score is distinct from f.v;
 select count(*) into n from public.exercise_rankings where score is not null and status = 'publicado';
 return n;
end $fn$;
revoke all on function wellness_private.ranking_recompute() from public, anon, authenticated;

-- 3. Leitura: parceiro vê os que têm nota; admin vê tudo (inclusive ocultos e sem nota ainda).
create or replace function wellness_private.list_exercise_ranking(p_muscle text)
 returns table (id uuid, muscle text, name text, aliases text[], library_id uuid, score smallint, place integer, science_score smallint, web_score smallint,
  platform_score smallint, platform_pros integer, why text, tip text, mistake text, evidence text, sources jsonb, web_sources jsonb, origin text, status text,
  web_updated_at timestamptz, updated_at timestamptz)
 language plpgsql stable security definer set search_path = '' as $fn$
declare v_role text := wellness_private.ranking_role(); min_pros int := greatest(1, wellness_private.ranking_setting('ranking_min_profissionais', 3));
begin
 return query select x.id, x.muscle, x.name, x.aliases, x.library_id, x.score,
  case when x.status = 'publicado' and x.score is not null then (select count(*)::int + 1 from public.exercise_rankings y where y.muscle = x.muscle and y.status = 'publicado'
   and y.score is not null and (y.score > x.score or (y.score = x.score and lower(y.name) < lower(x.name)))) end,
  x.science_score, x.web_score, x.platform_score,
  -- Parceiro só vê a contagem a partir do mínimo (sem expor quem prescreve pouco).
  case when v_role = 'admin' or x.platform_pros >= min_pros then x.platform_pros else 0 end,
  x.why, x.tip, x.mistake, x.evidence, x.sources, x.web_sources, x.origin, x.status, x.web_updated_at, x.updated_at
  from public.exercise_rankings x
  where (p_muscle is null or x.muscle = p_muscle) and (v_role = 'admin' or (x.status = 'publicado' and x.score is not null))
  order by x.muscle, (x.status = 'publicado') desc, x.score desc nulls last, lower(x.name);
end $fn$;
revoke all on function wellness_private.list_exercise_ranking(text) from public, anon, authenticated;

-- Admin: cria/edita (nota da ciência opcional; web e plataforma são automáticas).
create or replace function wellness_private.save_exercise_ranking(p_id uuid, p_muscle text, p_name text, p_aliases text[], p_science integer, p_why text, p_tip text,
 p_mistake text, p_evidence text, p_sources jsonb)
 returns uuid language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin(); result uuid; lib uuid; nm text := btrim(coalesce(p_name, ''));
 al text[] := (select coalesce(array_agg(distinct left(btrim(a), 80)), '{}') from unnest(coalesce(p_aliases, '{}')) a where char_length(btrim(a)) >= 3);
begin
 if char_length(nm) not between 3 and 80 then raise exception using errcode = '22023', message = 'Nome do exercício de 3 a 80 letras.'; end if;
 if cardinality(al) > 12 then raise exception using errcode = '22023', message = 'Até 12 outros nomes.'; end if;
 if p_science is not null and p_science not between 0 and 100 then raise exception using errcode = '22023', message = 'Nota da pesquisa científica de 0 a 100.'; end if;
 if char_length(btrim(coalesce(p_why, ''))) not between 1 and 500 or char_length(btrim(coalesce(p_tip, ''))) not between 1 and 300 or char_length(btrim(coalesce(p_mistake, ''))) not between 1 and 300 then
  raise exception using errcode = '22023', message = 'Preencha o porquê (até 500 letras), o ajuste e o erro a evitar (até 300 cada).'; end if;
 if coalesce(p_evidence, '') not in ('forte','moderada','limitada','pratica') then raise exception using errcode = '22023', message = 'Escolha o nível de evidência.'; end if;
 if not wellness_private.valid_ranking_sources(coalesce(p_sources, '[]')) then raise exception using errcode = '22023', message = 'Confira as fontes (até 5, com título e link https).'; end if;
 select l.id into lib from public.exercise_library l where l.owner_id is null and l.status = 'ativo' and (lower(l.name) = lower(nm) or lower(nm) = any(select lower(a) from unnest(l.aliases) a)) limit 1;
 if p_id is null then
  insert into public.exercise_rankings (muscle, name, aliases, library_id, science_score, why, tip, mistake, evidence, sources, updated_by, origin)
   values (p_muscle, nm, al, lib, p_science, btrim(p_why), btrim(p_tip), btrim(p_mistake), p_evidence, coalesce(p_sources, '[]'), actor, 'equipe') returning id into result;
 else
  update public.exercise_rankings x set muscle = p_muscle, name = nm, aliases = al, library_id = coalesce(lib, x.library_id), science_score = p_science, why = btrim(p_why), tip = btrim(p_tip),
   mistake = btrim(p_mistake), evidence = p_evidence, sources = coalesce(p_sources, '[]'), updated_by = actor, updated_at = now()
   where x.id = p_id returning x.id into result;
  if result is null then raise exception using errcode = '42501', message = 'Exercício indisponível.'; end if;
 end if;
 perform wellness_private.ranking_recompute();
 return result;
exception when unique_violation then raise exception using errcode = '23505', message = 'Este exercício já está no ranking deste músculo.';
end $fn$;
revoke all on function wellness_private.save_exercise_ranking(uuid, text, text, text[], integer, text, text, text, text, jsonb) from public, anon, authenticated;

-- Admin: ocultar / mostrar de novo.
create or replace function wellness_private.hide_exercise_ranking(p_id uuid, p_hide boolean) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 update public.exercise_rankings set status = case when p_hide then 'arquivado' else 'publicado' end, updated_by = actor, updated_at = now() where id = p_id;
 if not found then raise exception using errcode = '42501', message = 'Exercício indisponível.'; end if;
 perform wellness_private.ranking_recompute();
end $fn$;
revoke all on function wellness_private.hide_exercise_ranking(uuid, boolean) from public, anon, authenticated;

-- Admin: pesos das três fontes e mínimo de profissionais.
create or replace function wellness_private.admin_ranking_settings() returns table (ciencia integer, web integer, plataforma integer, min_profissionais integer)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 return query select wellness_private.ranking_setting('ranking_peso_ciencia', 50), wellness_private.ranking_setting('ranking_peso_web', 25),
  wellness_private.ranking_setting('ranking_peso_plataforma', 25), wellness_private.ranking_setting('ranking_min_profissionais', 3);
end $fn$;
revoke all on function wellness_private.admin_ranking_settings() from public, anon, authenticated;
create or replace function wellness_private.admin_set_ranking_settings(p_ciencia integer, p_web integer, p_plataforma integer, p_min integer) returns integer
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 if coalesce(p_ciencia, -1) not between 0 and 100 or coalesce(p_web, -1) not between 0 and 100 or coalesce(p_plataforma, -1) not between 0 and 100 or p_ciencia + p_web + p_plataforma = 0 then
  raise exception using errcode = '22023', message = 'Pesos de 0 a 100, com pelo menos um acima de zero.'; end if;
 if coalesce(p_min, 0) not between 1 and 50 then raise exception using errcode = '22023', message = 'Mínimo de profissionais de 1 a 50.'; end if;
 insert into wellness_private.app_settings (key, value) values ('ranking_peso_ciencia', p_ciencia::text), ('ranking_peso_web', p_web::text),
  ('ranking_peso_plataforma', p_plataforma::text), ('ranking_min_profissionais', p_min::text) on conflict (key) do update set value = excluded.value;
 return wellness_private.ranking_recompute();
end $fn$;
revoke all on function wellness_private.admin_set_ranking_settings(integer, integer, integer, integer) from public, anon, authenticated;

-- Sugestões: exercícios prescritos por vários profissionais da 369 que ainda não estão no ranking.
create or replace function wellness_private.ranking_suggestions_raw(p_min integer) returns table (name text, pros integer)
 language sql stable security definer set search_path = '' as $fn$
 with rx as (select * from wellness_private.ranking_prescriptions()),
 known as (select wellness_private.ranking_keys(r.id) k from public.exercise_rankings r)
 select (select x.label from rx x where x.k = g.k group by x.label order by count(*) desc, x.label limit 1), g.pros
  from (select k, count(distinct author)::int pros from rx where char_length(k) >= 3 group by k) g
  where g.pros >= p_min and g.k not in (select k from known)
  order by g.pros desc, 1 limit 30
$fn$;
revoke all on function wellness_private.ranking_suggestions_raw(integer) from public, anon, authenticated;
create or replace function wellness_private.ranking_suggestions() returns table (name text, pros integer)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 return query select * from wellness_private.ranking_suggestions_raw(greatest(2, wellness_private.ranking_setting('ranking_min_profissionais', 3) - 1));
end $fn$;
revoke all on function wellness_private.ranking_suggestions() from public, anon, authenticated;

-- 4. Funções da Edge Function "radar" (modo ranking, só service_role).
-- Músculos para pesquisar agora: os mais antigos, que não foram pesquisados nos últimos 25 dias (ou o pedido pelo admin).
create or replace function public.ranking_worker_next(p_muscle text, p_limit integer) returns jsonb
 language sql stable security definer set search_path = '' as $fn$
 with m as (
  select v.m muscle, (select max(r.web_updated_at) from public.exercise_rankings r where r.muscle = v.m) last
  from unnest(array['peitoral','dorsal','trapezio','deltoide_anterior','deltoide_lateral','deltoide_posterior','biceps','triceps','antebraco','abdomen','obliquos','lombar',
   'gluteo_maximo','gluteo_medio','quadriceps','posteriores','panturrilha']) v(m)
  where (p_muscle is not null and v.m = p_muscle) or (p_muscle is null)
 )
 select jsonb_build_object(
  'muscles', coalesce((select jsonb_agg(jsonb_build_object('muscle', m.muscle, 'items',
    coalesce((select jsonb_agg(jsonb_build_object('name', r.name, 'aliases', r.aliases, 'science_score', r.science_score, 'web_score', r.web_score, 'hidden', r.status = 'arquivado') order by r.score desc nulls last)
     from public.exercise_rankings r where r.muscle = m.muscle), '[]'::jsonb)) order by m.last nulls first)
   from (select * from m where p_muscle is not null or m.last is null or m.last < now() - interval '25 days' order by m.last nulls first limit greatest(1, least(coalesce(p_limit, 2), 4))) m), '[]'::jsonb),
  'suggestions', coalesce((select jsonb_agg(jsonb_build_object('name', s.name, 'pros', s.pros)) from wellness_private.ranking_suggestions_raw(2) s), '[]'::jsonb))
$fn$;

-- Grava o resultado da pesquisa de um músculo. Exercício que já existe: atualiza a nota da web, os links e os outros nomes
-- (a nota da ciência só se estiver vazia; oculto não muda). Novo: entra com os textos (até 4 por vez). Retorna quantos mudaram.
create or replace function public.ranking_worker_save(p_muscle text, p_items jsonb) returns integer
 language plpgsql security definer set search_path = '' as $fn$
declare it jsonb; ex public.exercise_rankings; n int := 0; added int := 0; nm text; al text[]; wsrc jsonb; ssrc jsonb; sci int; web int; ev text; lib uuid;
begin
 if p_muscle not in ('peitoral','dorsal','trapezio','deltoide_anterior','deltoide_lateral','deltoide_posterior','biceps','triceps','antebraco','abdomen','obliquos','lombar',
   'gluteo_maximo','gluteo_medio','quadriceps','posteriores','panturrilha') or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 20 then
  raise exception using errcode = '22023', message = 'Dados inválidos.'; end if;
 for it in select * from jsonb_array_elements(p_items) loop
  begin
   nm := left(btrim(coalesce(it->>'name', '')), 80);
   continue when char_length(nm) < 3;
   al := (select coalesce(array_agg(distinct left(btrim(a), 80)), '{}') from jsonb_array_elements_text(case when jsonb_typeof(it->'aliases') = 'array' then it->'aliases' else '[]' end) a
    where char_length(btrim(a)) >= 3 and lower(btrim(a)) <> lower(nm));
   wsrc := case when jsonb_typeof(it->'web_sources') = 'array' then (select coalesce(jsonb_agg(s), '[]') from (select s from jsonb_array_elements(it->'web_sources') s limit 5) q) else '[]' end;
   ssrc := case when jsonb_typeof(it->'sources') = 'array' then (select coalesce(jsonb_agg(s), '[]') from (select s from jsonb_array_elements(it->'sources') s limit 5) q) else '[]' end;
   if not wellness_private.valid_ranking_sources(wsrc) then wsrc := '[]'; end if;
   if not wellness_private.valid_ranking_sources(ssrc) then ssrc := '[]'; end if;
   web := case when jsonb_typeof(it->'web_score') = 'number' and (it->>'web_score')::numeric between 0 and 100 then round((it->>'web_score')::numeric) end;
   sci := case when jsonb_typeof(it->'science_score') = 'number' and (it->>'science_score')::numeric between 0 and 100 and jsonb_array_length(ssrc) > 0 then round((it->>'science_score')::numeric) end;
   ev := case when it->>'evidence' in ('forte','moderada','limitada','pratica') then it->>'evidence' end;
   select * into ex from public.exercise_rankings r where r.muscle = p_muscle and (lower(r.name) = lower(nm)
    or wellness_private.ranking_norm(nm) in (select wellness_private.ranking_keys(r.id))) order by (lower(r.name) = lower(nm)) desc limit 1;
   if ex.id is not null then
    continue when ex.status = 'arquivado';
    update public.exercise_rankings r set web_score = coalesce(web, r.web_score), web_sources = case when jsonb_array_length(wsrc) > 0 then wsrc else r.web_sources end,
     web_updated_at = now(),
     aliases = (select coalesce(array_agg(distinct a), '{}') from (select a from unnest(r.aliases || al) a where lower(a) <> lower(r.name) limit 12) q),
     science_score = coalesce(r.science_score, sci),
     sources = case when r.science_score is null and sci is not null and jsonb_array_length(r.sources) = 0 then ssrc else r.sources end,
     evidence = case when r.science_score is null and sci is not null and ev is not null then ev else r.evidence end
     where r.id = ex.id;
    n := n + 1;
   elsif added < 4 and (web is not null or sci is not null) and char_length(btrim(coalesce(it->>'why', ''))) between 1 and 500
     and char_length(btrim(coalesce(it->>'tip', ''))) between 1 and 300 and char_length(btrim(coalesce(it->>'mistake', ''))) between 1 and 300 then
    select l.id into lib from public.exercise_library l where l.owner_id is null and l.status = 'ativo' and (lower(l.name) = lower(nm) or lower(nm) = any(select lower(a) from unnest(l.aliases) a)) limit 1;
    insert into public.exercise_rankings (muscle, name, aliases, library_id, science_score, web_score, web_sources, web_updated_at, why, tip, mistake, evidence, sources, origin)
     values (p_muscle, nm, al[1:12], lib, sci, web, wsrc, now(), btrim(it->>'why'), btrim(it->>'tip'), btrim(it->>'mistake'),
      coalesce(ev, case when sci is not null then 'moderada' else 'pratica' end), case when sci is not null then ssrc else '[]' end,
      case when coalesce((it->>'from_platform')::boolean, false) then 'plataforma' else 'web' end);
    added := added + 1; n := n + 1;
   end if;
  exception when check_violation or not_null_violation or invalid_text_representation or unique_violation then null;
  end;
 end loop;
 -- Marca o músculo como pesquisado mesmo se nada mudou (para não repetir amanhã).
 update public.exercise_rankings set web_updated_at = now() where muscle = p_muscle and status = 'publicado' and (web_updated_at is null or web_updated_at < now() - interval '1 hour');
 perform wellness_private.ranking_recompute();
 return n;
end $fn$;
revoke all on function public.ranking_worker_next(text, integer), public.ranking_worker_save(text, jsonb) from public, anon, authenticated;
grant execute on function public.ranking_worker_next(text, integer), public.ranking_worker_save(text, jsonb) to service_role;

-- Wrappers públicos.
create or replace function public.list_exercise_ranking(p_muscle text)
 returns table (id uuid, muscle text, name text, aliases text[], library_id uuid, score smallint, place integer, science_score smallint, web_score smallint,
  platform_score smallint, platform_pros integer, why text, tip text, mistake text, evidence text, sources jsonb, web_sources jsonb, origin text, status text,
  web_updated_at timestamptz, updated_at timestamptz)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.list_exercise_ranking(p_muscle)$$;
create or replace function public.save_exercise_ranking(p_id uuid, p_muscle text, p_name text, p_aliases text[], p_science integer, p_why text, p_tip text, p_mistake text,
 p_evidence text, p_sources jsonb) returns uuid
 language sql security invoker set search_path = '' as $$select wellness_private.save_exercise_ranking(p_id, p_muscle, p_name, p_aliases, p_science, p_why, p_tip, p_mistake, p_evidence, p_sources)$$;
create or replace function public.hide_exercise_ranking(p_id uuid, p_hide boolean) returns void
 language sql security invoker set search_path = '' as $$select wellness_private.hide_exercise_ranking(p_id, p_hide)$$;
create or replace function public.admin_ranking_settings() returns table (ciencia integer, web integer, plataforma integer, min_profissionais integer)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.admin_ranking_settings()$$;
create or replace function public.admin_set_ranking_settings(p_ciencia integer, p_web integer, p_plataforma integer, p_min integer) returns integer
 language sql security invoker set search_path = '' as $$select wellness_private.admin_set_ranking_settings(p_ciencia, p_web, p_plataforma, p_min)$$;
create or replace function public.ranking_suggestions() returns table (name text, pros integer)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.ranking_suggestions()$$;
revoke all on function public.list_exercise_ranking(text), public.save_exercise_ranking(uuid, text, text, text[], integer, text, text, text, text, jsonb),
 public.hide_exercise_ranking(uuid, boolean), public.admin_ranking_settings(), public.admin_set_ranking_settings(integer, integer, integer, integer), public.ranking_suggestions()
 from public, anon, authenticated;
grant execute on function wellness_private.list_exercise_ranking(text), wellness_private.save_exercise_ranking(uuid, text, text, text[], integer, text, text, text, text, jsonb),
 wellness_private.hide_exercise_ranking(uuid, boolean), wellness_private.admin_ranking_settings(), wellness_private.admin_set_ranking_settings(integer, integer, integer, integer),
 wellness_private.ranking_suggestions(),
 public.list_exercise_ranking(text), public.save_exercise_ranking(uuid, text, text, text[], integer, text, text, text, text, jsonb),
 public.hide_exercise_ranking(uuid, boolean), public.admin_ranking_settings(), public.admin_set_ranking_settings(integer, integer, integer, integer), public.ranking_suggestions()
 to authenticated;

-- 5. Agenda (só no Supabase): recálculo diário 04:17 UTC; pesquisa na web de 2 músculos por dia 04:41 UTC
-- (os 17 músculos são revistos mais ou menos uma vez por mês).
do $sched$
begin
 if exists (select 1 from pg_namespace where nspname = 'cron') then
  perform cron.schedule('wellness-ranking-recompute', '17 4 * * *', 'select wellness_private.ranking_recompute()');
  if exists (select 1 from pg_extension where extname = 'pg_net') then
   perform cron.schedule('wellness-ranking-web', '41 4 * * *', $cmd$select net.http_post(
     url := 'https://elahjmtboqhqqxmoaths.supabase.co/functions/v1/radar',
     headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-token', (select value from wellness_private.app_settings where key = 'push_cron_token')),
     body := '{"modo":"ranking"}'::jsonb, timeout_milliseconds := 150000)$cmd$);
  end if;
 end if;
end $sched$;

select wellness_private.ranking_recompute();
notify pgrst, 'reload schema';
