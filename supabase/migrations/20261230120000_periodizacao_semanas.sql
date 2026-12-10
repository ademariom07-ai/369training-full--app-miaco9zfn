-- SQL 72: periodização em semanas. O treino pode ter de 1 a 16 semanas a partir de uma data de início, com um modelo
-- (linear, ondulatória, em blocos, reversa ou livre). Cada semana tem a fase (ex.: Adaptação, Intensificação, Recuperação)
-- e ajusta as séries (-3 a +3), as repetições, a carga e uma observação. Os exercícios continuam nas mesmas fichas.
-- O aluno vê a semana atual; a Ísis ajusta a próxima semana pelos registros (o profissional confirma antes de enviar).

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
    if jsonb_typeof(i) <> 'object' or (select count(*) from jsonb_object_keys(i) k where k not in ('phase','sets','reps','load','note')) > 0 then return false; end if;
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
