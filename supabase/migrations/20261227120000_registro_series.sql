-- SQL 69: registro completo do treino.
-- Cada exercício registrado pode trazer, além do resumo (séries, repetições, carga):
--   log    = todas as séries feitas, na ordem: [{"reps":"10","load":"20 kg"}, ...] (até 30)
--   effort = esforço do aluno naquele exercício (1 a 10)
--   note   = observação do aluno naquele exercício (até 200 caracteres)
-- O resumo continua igual, então a Ísis, os gráficos e a sugestão de carga seguem funcionando com registros antigos.
create or replace function wellness_private.valid_session_entries(e jsonb) returns boolean
 language plpgsql immutable set search_path = '' as $fn$
declare i jsonb; s jsonb;
begin
 if e is null or jsonb_typeof(e) <> 'array' or jsonb_array_length(e) not between 1 and 15 or pg_column_size(e) > 40000 then return false; end if;
 for i in select * from jsonb_array_elements(e) loop
  if jsonb_typeof(i) <> 'object' or (select count(*) from jsonb_object_keys(i) k where k not in ('name','done','sets','reps','load','log','effort','note')) > 0 then return false; end if;
  if char_length(coalesce(i->>'name','')) not between 1 and 80 or jsonb_typeof(i->'done') is distinct from 'boolean' then return false; end if;
  if i ? 'sets' and jsonb_typeof(i->'sets') <> 'null' and (jsonb_typeof(i->'sets') <> 'number' or (i->>'sets')::numeric not between 0 and 30 or (i->>'sets')::numeric <> trunc((i->>'sets')::numeric)) then return false; end if;
  if char_length(coalesce(i->>'reps','')) > 20 or char_length(coalesce(i->>'load','')) > 40 then return false; end if;
  if i ? 'effort' and jsonb_typeof(i->'effort') <> 'null' and (jsonb_typeof(i->'effort') <> 'number' or (i->>'effort')::numeric not between 1 and 10 or (i->>'effort')::numeric <> trunc((i->>'effort')::numeric)) then return false; end if;
  if i ? 'note' and (jsonb_typeof(i->'note') <> 'string' or char_length(i->>'note') > 200) then return false; end if;
  if i ? 'log' then
   if jsonb_typeof(i->'log') <> 'array' or jsonb_array_length(i->'log') > 30 then return false; end if;
   for s in select * from jsonb_array_elements(i->'log') loop
    if jsonb_typeof(s) <> 'object' or (select count(*) from jsonb_object_keys(s) k where k not in ('reps','load')) > 0 then return false; end if;
    if jsonb_typeof(coalesce(s->'reps','""')) <> 'string' or jsonb_typeof(coalesce(s->'load','""')) <> 'string'
     or char_length(coalesce(s->>'reps','')) > 20 or char_length(coalesce(s->>'load','')) > 40 then return false; end if;
   end loop;
  end if;
 end loop;
 return true;
end $fn$;
revoke all on function wellness_private.valid_session_entries(jsonb) from public, anon, authenticated;

notify pgrst, 'reload schema';
