-- SQL 73: testes de corrida e plano de corrida.
-- * O profissional (vínculo ativo) ou o próprio aluno registra um teste: pista (distância fixa), Cooper 12 min,
--   teste por tempo, esteira (velocidade final) ou resultado de prova. O banco calcula o VO2 máximo e a VAM
--   (velocidade aeróbia máxima); o app mostra as zonas de ritmo e monta o plano de corrida (sem IA).
-- * Cálculos: Cooper (VO2 = (distância - 504,9) / 44,73); distância e prova pela fórmula de Daniels e Gilbert (VDOT);
--   teste por tempo (3 a 15 min) = velocidade média; esteira = velocidade final. VAM = VO2 / 3,5 (km/h).
-- * Periodização: cada semana pode ter "vol" (40% a 160%) para escalar distância e tempo dos treinos de corrida.

create table if not exists public.run_tests (
 id uuid primary key default gen_random_uuid(),
 student_id uuid not null references public.profiles(id) on delete cascade,
 author_id uuid references public.profiles(id) on delete set null,
 kind text not null check (kind in ('distancia','cooper','tempo','esteira','prova')),
 distance_m integer check (distance_m is null or distance_m between 100 and 100000),
 seconds integer check (seconds is null or seconds between 60 and 36000),
 speed numeric(4,1) check (speed is null or speed between 5 and 30),
 done_on date not null,
 vo2 numeric(4,1) not null check (vo2 between 10 and 95),
 vam numeric(4,1) not null check (vam between 3 and 30),
 note text check (note is null or char_length(note) <= 200),
 created_at timestamptz not null default now()
);
create index if not exists run_tests_student on public.run_tests(student_id, done_on desc);
alter table public.run_tests enable row level security;
revoke all on public.run_tests from public, anon, authenticated;
grant select, insert, update, delete on public.run_tests to service_role;

-- VO2 máximo (ml/kg/min) e VAM (km/h) de um teste.
create or replace function wellness_private.run_test_calc(p_kind text, p_distance integer, p_seconds integer, p_speed numeric, out vo2 numeric, out vam numeric)
 language plpgsql immutable set search_path = '' as $fn$
declare t numeric; v numeric; pct numeric;
begin
 if p_kind = 'cooper' then
  if p_distance is null then raise exception using errcode = '22023', message = 'Informe a distância percorrida em 12 minutos.'; end if;
  vo2 := (p_distance - 504.9) / 44.73; vam := vo2 / 3.5;
 elsif p_kind = 'tempo' then
  if p_distance is null or p_seconds is null or p_seconds not between 180 and 900 then
   raise exception using errcode = '22023', message = 'Teste por tempo: de 3 a 15 minutos, com a distância percorrida.'; end if;
  vam := p_distance::numeric / p_seconds * 3.6; vo2 := vam * 3.5;
 elsif p_kind = 'esteira' then
  if p_speed is null then raise exception using errcode = '22023', message = 'Informe a velocidade final da esteira (km/h).'; end if;
  vam := p_speed; vo2 := p_speed * 3.5;
 elsif p_kind in ('distancia','prova') then
  if p_distance is null or p_distance < 800 or p_seconds is null or p_seconds < 150 then
   raise exception using errcode = '22023', message = 'Informe a distância (a partir de 800 m) e o tempo.'; end if;
  t := p_seconds / 60.0; v := p_distance / t;
  pct := 0.8 + 0.1894393 * exp(-0.012778 * t) + 0.2989558 * exp(-0.1932605 * t);
  vo2 := (-4.60 + 0.182258 * v + 0.000104 * v * v) / pct; vam := vo2 / 3.5;
 else
  raise exception using errcode = '22023', message = 'Tipo de teste inválido.';
 end if;
 if vo2 is null or vo2 not between 10 and 95 or vam not between 3 and 30 then
  raise exception using errcode = '22023', message = 'Resultado fora do esperado: confira a distância e o tempo.'; end if;
 vo2 := round(vo2, 1); vam := round(vam, 1);
end $fn$;
revoke all on function wellness_private.run_test_calc(text, integer, integer, numeric) from public, anon, authenticated;

-- Quem pode ver e registrar testes do aluno: o próprio aluno e o profissional com vínculo ativo.
create or replace function wellness_private.run_test_can(p_actor uuid, p_student uuid) returns boolean
 language sql stable security definer set search_path = '' as $fn$
 select p_actor = p_student or exists (select 1 from public.student_professional_links k join public.profiles p on p.id = k.professional_id
  where k.student_id = p_student and k.professional_id = p_actor and k.state = 'active' and p.role = 'profissional' and p.approved)
$fn$;
revoke all on function wellness_private.run_test_can(uuid, uuid) from public, anon, authenticated;

create or replace function wellness_private.save_run_test(p_student uuid, p_kind text, p_distance integer, p_seconds integer, p_speed numeric, p_date date, p_note text)
 returns uuid language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); s uuid := coalesce(p_student, actor); c record; result uuid;
begin
 if not wellness_private.run_test_can(actor, s) then raise exception using errcode = '42501', message = 'Teste disponível só para o aluno e o profissional dele.'; end if;
 if p_date is null or p_date > (now() at time zone 'America/Sao_Paulo')::date or p_date < date '2000-01-01' then
  raise exception using errcode = '22023', message = 'Data do teste inválida.'; end if;
 if char_length(coalesce(p_note, '')) > 200 then raise exception using errcode = '22023', message = 'Observação longa demais.'; end if;
 if (select count(*) from public.run_tests r where r.author_id = actor and r.created_at > now() - interval '1 day') >= 30 then
  raise exception using errcode = '54000', message = 'Limite diário de testes atingido.'; end if;
 c := wellness_private.run_test_calc(p_kind, p_distance, case when p_kind = 'cooper' then 720 else p_seconds end, p_speed);
 insert into public.run_tests (student_id, author_id, kind, distance_m, seconds, speed, done_on, vo2, vam, note)
  values (s, actor, p_kind, case when p_kind = 'esteira' then null else p_distance end, case when p_kind = 'cooper' then 720 when p_kind = 'esteira' then null else p_seconds end,
   case when p_kind = 'esteira' then p_speed else null end, p_date, c.vo2, c.vam, nullif(btrim(coalesce(p_note, '')), ''))
  returning id into result;
 return result;
end $fn$;
revoke all on function wellness_private.save_run_test(uuid, text, integer, integer, numeric, date, text) from public, anon, authenticated;

create or replace function wellness_private.list_run_tests(p_student uuid)
 returns table (id uuid, student_id uuid, author_name text, kind text, distance_m integer, seconds integer, speed numeric, done_on date, vo2 numeric, vam numeric, note text, mine boolean)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); s uuid := coalesce(p_student, actor);
begin
 if not wellness_private.run_test_can(actor, s) then raise exception using errcode = '42501', message = 'Teste disponível só para o aluno e o profissional dele.'; end if;
 return query select r.id, r.student_id, coalesce(p.display_name, ''), r.kind, r.distance_m, r.seconds, r.speed, r.done_on, r.vo2, r.vam, r.note, r.author_id = actor
  from public.run_tests r left join public.profiles p on p.id = r.author_id where r.student_id = s order by r.done_on desc, r.created_at desc limit 50;
end $fn$;
revoke all on function wellness_private.list_run_tests(uuid) from public, anon, authenticated;

create or replace function wellness_private.delete_run_test(p_id uuid) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 delete from public.run_tests r where r.id = p_id and (r.author_id = actor or r.student_id = actor);
 if not found then raise exception using errcode = '42501', message = 'Teste indisponível.'; end if;
end $fn$;
revoke all on function wellness_private.delete_run_test(uuid) from public, anon, authenticated;

create or replace function public.save_run_test(p_student uuid, p_kind text, p_distance integer, p_seconds integer, p_speed numeric, p_date date, p_note text) returns uuid
 language sql security invoker set search_path = '' as $$select wellness_private.save_run_test(p_student, p_kind, p_distance, p_seconds, p_speed, p_date, p_note)$$;
create or replace function public.list_run_tests(p_student uuid)
 returns table (id uuid, student_id uuid, author_name text, kind text, distance_m integer, seconds integer, speed numeric, done_on date, vo2 numeric, vam numeric, note text, mine boolean)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.list_run_tests(p_student)$$;
create or replace function public.delete_run_test(p_id uuid) returns void
 language sql security invoker set search_path = '' as $$select wellness_private.delete_run_test(p_id)$$;
revoke all on function public.save_run_test(uuid, text, integer, integer, numeric, date, text), public.list_run_tests(uuid), public.delete_run_test(uuid) from public, anon, authenticated;
grant execute on function wellness_private.save_run_test(uuid, text, integer, integer, numeric, date, text), wellness_private.list_run_tests(uuid), wellness_private.delete_run_test(uuid),
 public.save_run_test(uuid, text, integer, integer, numeric, date, text), public.list_run_tests(uuid), public.delete_run_test(uuid) to authenticated;

create or replace function wellness_private.valid_routine(p_kind text, s jsonb) returns boolean
 language plpgsql immutable set search_path = '' as $fn$
declare d jsonb; i jsonb; w jsonb; keys text[] := '{}'; n integer; mx integer;
begin
 if s is null or jsonb_typeof(s) <> 'object' or pg_column_size(s) > 60000 then return false; end if;
 if p_kind = 'treino' then
  if (select count(*) from jsonb_object_keys(s) k where k not in ('days','weeks')) > 0 or jsonb_typeof(s->'days') <> 'array' then return false; end if;
  -- SQL 72: periodização em semanas (opcional). Cada semana ajusta séries (-3 a +3), repetições, carga e observação.
  if s ? 'weeks' then
   w := s->'weeks';
   if jsonb_typeof(w) <> 'object' or (select count(*) from jsonb_object_keys(w) k where k not in ('start','model','list')) > 0 then return false; end if;
   if coalesce(w->>'start','') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(w->>'model','') not in ('linear','ondulatoria','blocos','reversa','livre') then return false; end if;
   begin perform (w->>'start')::date; exception when others then return false; end;
   if jsonb_typeof(w->'list') <> 'array' or jsonb_array_length(w->'list') not between 1 and 16 then return false; end if;
   for i in select * from jsonb_array_elements(w->'list') loop
    if jsonb_typeof(i) <> 'object' or (select count(*) from jsonb_object_keys(i) k where k not in ('phase','sets','reps','load','note','vol')) > 0 then return false; end if;
    -- SQL 73: "vol" = volume da semana (40% a 160%) nas modalidades de resistência (corrida, bike, natação…).
    if i ? 'vol' and jsonb_typeof(i->'vol') <> 'null' and (jsonb_typeof(i->'vol') <> 'number' or (i->>'vol')::numeric not between 40 and 160 or (i->>'vol')::numeric <> trunc((i->>'vol')::numeric)) then return false; end if;
    if char_length(coalesce(i->>'phase','')) not between 1 and 30 or char_length(coalesce(i->>'reps','')) > 20 or char_length(coalesce(i->>'load','')) > 40 or char_length(coalesce(i->>'note','')) > 200 then return false; end if;
    if i ? 'sets' and jsonb_typeof(i->'sets') <> 'null' and (jsonb_typeof(i->'sets') <> 'number' or (i->>'sets')::numeric not between -3 and 3 or (i->>'sets')::numeric <> trunc((i->>'sets')::numeric)) then return false; end if;
   end loop;
  end if;
  n := jsonb_array_length(s->'days'); if n not between 1 and 7 then return false; end if;
  for d in select * from jsonb_array_elements(s->'days') loop
   if jsonb_typeof(d) <> 'object' or (select count(*) from jsonb_object_keys(d) k where k not in ('key','name','items','mode')) > 0 then return false; end if;
   if d ? 'mode' and coalesce(d->>'mode','') not in ('musculacao','funcional','aerobico','corrida','bike','natacao') then return false; end if;
   mx := case when coalesce(d->>'mode','musculacao') = 'musculacao' then 10 else 30 end;
   if coalesce(d->>'key','') not in ('seg','ter','qua','qui','sex','sab','dom') or d->>'key' = any(keys) then return false; end if;
   keys := keys || (d->>'key');
   if char_length(coalesce(d->>'name','')) not between 1 and 60 or jsonb_typeof(d->'items') <> 'array' or jsonb_array_length(d->'items') not between 1 and 15 then return false; end if;
   for i in select * from jsonb_array_elements(d->'items') loop
    if jsonb_typeof(i) <> 'object' or (select count(*) from jsonb_object_keys(i) k where k not in ('name','sets','reps','rest','load','video','notes','dur','dist','intensity')) > 0 then return false; end if;
    if char_length(coalesce(i->>'name','')) not between 1 and 80 then return false; end if;
    if i ? 'sets' and jsonb_typeof(i->'sets') <> 'null' and (jsonb_typeof(i->'sets') <> 'number' or (i->>'sets')::numeric not between 1 and mx or (i->>'sets')::numeric <> trunc((i->>'sets')::numeric)) then return false; end if;
    if char_length(coalesce(i->>'reps','')) > 20 or char_length(coalesce(i->>'rest','')) > 20 or char_length(coalesce(i->>'load','')) > 40 or char_length(coalesce(i->>'notes','')) > 300
     or char_length(coalesce(i->>'dur','')) > 20 or char_length(coalesce(i->>'dist','')) > 20 or char_length(coalesce(i->>'intensity','')) > 40 then return false; end if;
    if i ? 'video' and jsonb_typeof(i->'video') <> 'null' and coalesce(i->>'video','') !~ '^[A-Za-z0-9_-]{11}$' then return false; end if;
   end loop;
  end loop;
  return true;
 elsif p_kind = 'dieta' then
  if (select count(*) from jsonb_object_keys(s) k where k <> 'meals') > 0 or jsonb_typeof(s->'meals') <> 'array' then return false; end if;
  n := jsonb_array_length(s->'meals'); if n not between 1 and 8 then return false; end if;
  for d in select * from jsonb_array_elements(s->'meals') loop
   if jsonb_typeof(d) <> 'object' or (select count(*) from jsonb_object_keys(d) k where k not in ('name','time','items')) > 0 then return false; end if;
   if char_length(coalesce(d->>'name','')) not between 1 and 60 or (d ? 'time' and jsonb_typeof(d->'time') <> 'null' and coalesce(d->>'time','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') then return false; end if;
   if jsonb_typeof(d->'items') <> 'array' or jsonb_array_length(d->'items') not between 1 and 15 then return false; end if;
   for i in select * from jsonb_array_elements(d->'items') loop
    if jsonb_typeof(i) <> 'object' or (select count(*) from jsonb_object_keys(i) k where k not in ('food','qty','notes','subs')) > 0 then return false; end if;
    if char_length(coalesce(i->>'food','')) not between 1 and 80 or char_length(coalesce(i->>'qty','')) > 40 or char_length(coalesce(i->>'notes','')) > 200 or char_length(coalesce(i->>'subs','')) > 200 then return false; end if;
   end loop;
  end loop;
  return true;
 end if;
 return false;
end $fn$;
revoke all on function wellness_private.valid_routine(text, jsonb) from public, anon, authenticated;

notify pgrst, 'reload schema';
