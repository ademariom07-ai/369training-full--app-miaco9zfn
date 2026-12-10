-- SQL 71: "Meu jeito de prescrever" e "Minha academia".
-- * Cada pessoa guarda as academias onde treina ou atende (nome + equipamentos), até 5. Serve para a IA não usar
--   aparelho que não existe ali.
-- * O profissional ensina o estilo dele à IA (routine-ai e Ísis): regras, exercícios preferidos, exercícios que não usa
--   e até 6 modelos de treino em texto. A IA segue isso ao montar e ajustar treinos; ele continua revisando antes de enviar.
-- * Só a própria pessoa lê e grava (pelas funções abaixo). As funções da IA leem com o login da pessoa.

create table if not exists public.prescription_styles (
 owner_id uuid primary key references public.profiles(id) on delete cascade,
 rules text not null default '' check (char_length(rules) <= 2000),
 favorites text[] not null default '{}' check (cardinality(favorites) <= 40),
 avoid text[] not null default '{}' check (cardinality(avoid) <= 40),
 gyms jsonb not null default '[]' check (jsonb_typeof(gyms) = 'array' and jsonb_array_length(gyms) <= 5),
 models jsonb not null default '[]' check (jsonb_typeof(models) = 'array' and jsonb_array_length(models) <= 6),
 updated_at timestamptz not null default now()
);
alter table public.prescription_styles enable row level security;
revoke all on public.prescription_styles from public, anon, authenticated;
grant select, insert, update, delete on public.prescription_styles to service_role;

-- Lista de textos curtos: tira espaços, vazios e repetidos (sem diferenciar maiúsculas).
create or replace function wellness_private.clean_names(p text[], p_len integer) returns text[]
 language plpgsql immutable set search_path = '' as $fn$
declare x text; v text; out text[] := '{}';
begin
 foreach x in array coalesce(p, '{}') loop
  v := regexp_replace(btrim(coalesce(x, '')), '\s+', ' ', 'g');
  if char_length(v) between 1 and p_len and not exists (select 1 from unnest(out) o where lower(o) = lower(v)) then out := out || v; end if;
 end loop;
 return out;
end $fn$;
revoke all on function wellness_private.clean_names(text[], integer) from public, anon, authenticated;

create or replace function wellness_private.my_prescription_style()
 returns table (rules text, favorites text[], avoid text[], gyms jsonb, models jsonb, updated_at timestamptz)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 return query select s.rules, s.favorites, s.avoid, s.gyms, s.models, s.updated_at from public.prescription_styles s where s.owner_id = actor;
end $fn$;
revoke all on function wellness_private.my_prescription_style() from public, anon, authenticated;

create or replace function wellness_private.save_prescription_style(p_rules text, p_favorites text[], p_avoid text[], p_gyms jsonb, p_models jsonb)
 returns timestamptz language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); g jsonb := '[]'; m jsonb := '[]'; i jsonb; fav text[]; av text[]; at timestamptz;
begin
 if char_length(coalesce(p_rules, '')) > 2000 then raise exception using errcode = '22023', message = 'As regras passam de 2.000 caracteres.'; end if;
 if coalesce(cardinality(p_favorites), 0) > 40 or coalesce(cardinality(p_avoid), 0) > 40 then
  raise exception using errcode = '22023', message = 'Use até 40 exercícios em cada lista.'; end if;
 fav := wellness_private.clean_names(p_favorites, 80);
 av := wellness_private.clean_names(p_avoid, 80);
 if exists (select 1 from unnest(fav) f join unnest(av) a on lower(f) = lower(a)) then
  raise exception using errcode = '22023', message = 'Um exercício não pode estar em "prefiro" e em "não uso" ao mesmo tempo.'; end if;
 if p_gyms is not null then
  if jsonb_typeof(p_gyms) <> 'array' or jsonb_array_length(p_gyms) > 5 then raise exception using errcode = '22023', message = 'Salve até 5 academias.'; end if;
  for i in select * from jsonb_array_elements(p_gyms) loop
   if jsonb_typeof(i) <> 'object' or (select count(*) from jsonb_object_keys(i) k where k not in ('name','equipment')) > 0
    or jsonb_typeof(i->'name') is distinct from 'string' or jsonb_typeof(coalesce(i->'equipment','""')) <> 'string'
    or char_length(btrim(i->>'name')) not between 1 and 60 or char_length(coalesce(i->>'equipment','')) > 300 then
    raise exception using errcode = '22023', message = 'Cada academia precisa de um nome (até 60 letras) e equipamentos (até 300).'; end if;
   if exists (select 1 from jsonb_array_elements(g) x where lower(x->>'name') = lower(btrim(i->>'name'))) then
    raise exception using errcode = '22023', message = 'Já existe uma academia com esse nome.'; end if;
   g := g || jsonb_build_array(jsonb_build_object('name', btrim(i->>'name'), 'equipment', btrim(coalesce(i->>'equipment',''))));
  end loop;
 end if;
 if p_models is not null then
  if jsonb_typeof(p_models) <> 'array' or jsonb_array_length(p_models) > 6 then raise exception using errcode = '22023', message = 'Salve até 6 modelos.'; end if;
  for i in select * from jsonb_array_elements(p_models) loop
   if jsonb_typeof(i) <> 'object' or (select count(*) from jsonb_object_keys(i) k where k not in ('name','text')) > 0
    or jsonb_typeof(i->'name') is distinct from 'string' or jsonb_typeof(i->'text') is distinct from 'string'
    or char_length(btrim(i->>'name')) not between 1 and 60 or char_length(btrim(i->>'text')) not between 1 and 1500 then
    raise exception using errcode = '22023', message = 'Cada modelo precisa de um nome (até 60 letras) e do treino em texto (até 1.500).'; end if;
   m := m || jsonb_build_array(jsonb_build_object('name', btrim(i->>'name'), 'text', btrim(i->>'text')));
  end loop;
 end if;
 insert into public.prescription_styles as s (owner_id, rules, favorites, avoid, gyms, models, updated_at)
  values (actor, btrim(coalesce(p_rules, '')), fav, av, g, m, now())
  on conflict (owner_id) do update set rules = excluded.rules, favorites = excluded.favorites, avoid = excluded.avoid,
   gyms = case when p_gyms is null then s.gyms else excluded.gyms end,
   models = case when p_models is null then s.models else excluded.models end, updated_at = now()
  returning s.updated_at into at;
 return at;
end $fn$;
revoke all on function wellness_private.save_prescription_style(text, text[], text[], jsonb, jsonb) from public, anon, authenticated;

-- Só as academias (o aluno também usa: "Minha academia" no treino com IA).
create or replace function wellness_private.save_my_gyms(p_gyms jsonb) returns timestamptz
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); cur public.prescription_styles;
begin
 select * into cur from public.prescription_styles where owner_id = actor;
 return wellness_private.save_prescription_style(coalesce(cur.rules, ''), coalesce(cur.favorites, '{}'), coalesce(cur.avoid, '{}'), coalesce(p_gyms, '[]'), null);
end $fn$;
revoke all on function wellness_private.save_my_gyms(jsonb) from public, anon, authenticated;

create or replace function public.my_prescription_style()
 returns table (rules text, favorites text[], avoid text[], gyms jsonb, models jsonb, updated_at timestamptz)
 language sql stable security invoker set search_path = '' as $fn$ select * from wellness_private.my_prescription_style() $fn$;
create or replace function public.save_prescription_style(p_rules text, p_favorites text[], p_avoid text[], p_gyms jsonb, p_models jsonb)
 returns timestamptz language sql security invoker set search_path = '' as $fn$ select wellness_private.save_prescription_style(p_rules, p_favorites, p_avoid, p_gyms, p_models) $fn$;
create or replace function public.save_my_gyms(p_gyms jsonb)
 returns timestamptz language sql security invoker set search_path = '' as $fn$ select wellness_private.save_my_gyms(p_gyms) $fn$;
grant usage on schema wellness_private to authenticated;
grant execute on function wellness_private.my_prescription_style() to authenticated;
grant execute on function wellness_private.save_prescription_style(text, text[], text[], jsonb, jsonb) to authenticated;
grant execute on function wellness_private.save_my_gyms(jsonb) to authenticated;
revoke all on function public.my_prescription_style() from public, anon;
revoke all on function public.save_prescription_style(text, text[], text[], jsonb, jsonb) from public, anon;
revoke all on function public.save_my_gyms(jsonb) from public, anon;
grant execute on function public.my_prescription_style() to authenticated;
grant execute on function public.save_prescription_style(text, text[], text[], jsonb, jsonb) to authenticated;
grant execute on function public.save_my_gyms(jsonb) to authenticated;

notify pgrst, 'reload schema';
