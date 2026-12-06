-- SQL 64: modalidades de treino no formato do plano e no registro.
do $test$
declare checks integer := 0;
begin
  if not wellness_private.valid_routine('treino', '{"days":[{"key":"seg","name":"Corrida","mode":"corrida","items":[{"name":"Tiros","sets":12,"reps":"","rest":"90s","load":"","video":null,"notes":"","dur":"","dist":"400 m","intensity":"4:30 /km"}]}]}') then raise exception 'corrida'; end if; checks := checks + 1;
  if not wellness_private.valid_routine('treino', '{"days":[{"key":"seg","name":"A","items":[{"name":"Supino","sets":4,"reps":"10"}]},{"key":"ter","name":"Bike","mode":"bike","items":[{"name":"Sprint","sets":6,"dur":"30s","intensity":"110 rpm"}]}]}') then raise exception 'misto'; end if; checks := checks + 1;
  if wellness_private.valid_routine('treino', '{"days":[{"key":"seg","name":"A","items":[{"name":"Supino","sets":12}]}]}') then raise exception 'musculacao 12 sets'; end if; checks := checks + 1;
  if wellness_private.valid_routine('treino', '{"days":[{"key":"seg","name":"A","mode":"xadrez","items":[{"name":"X"}]}]}') then raise exception 'bad mode'; end if; checks := checks + 1;
  if wellness_private.valid_routine('treino', ('{"days":[{"key":"seg","name":"A","mode":"bike","items":[{"name":"X","intensity":"' || repeat('x', 41) || '"}]}]}')::jsonb) then raise exception 'long intensity'; end if; checks := checks + 1;
  if not wellness_private.valid_session_entries('[{"name":"Tiros","done":true,"sets":12,"reps":"","load":""}]') then raise exception 'session 12'; end if; checks := checks + 1;
  if checks <> 6 then raise exception 'unexpected check count %', checks; end if;
end $test$;
