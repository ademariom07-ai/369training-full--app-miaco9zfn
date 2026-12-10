-- SQL 72: periodização em semanas dentro do treino. Só validação (nada é gravado).
do $test$
declare checks integer := 0;
 base jsonb := '{"days":[{"key":"seg","name":"Treino A","items":[{"name":"Supino","sets":3,"reps":"10"}]}]}';
 wk jsonb := '{"start":"2026-12-14","model":"linear","list":[{"phase":"Adaptação","sets":0,"reps":"12-15","load":"leve","note":""},{"phase":"Intensificação","sets":1,"reps":"6-8","load":"pesada"}]}';
begin
  if not wellness_private.valid_routine('treino', base) then raise exception 'base'; end if; checks := checks + 1;
  if not wellness_private.valid_routine('treino', base || jsonb_build_object('weeks', wk)) then raise exception 'weeks ok'; end if; checks := checks + 1;
  if wellness_private.valid_routine('treino', base || jsonb_build_object('weeks', jsonb_set(wk, '{model}', '"magica"'))) then raise exception 'model'; end if; checks := checks + 1;
  if wellness_private.valid_routine('treino', base || jsonb_build_object('weeks', jsonb_set(wk, '{start}', '"2026-02-31"'))) then raise exception 'date'; end if; checks := checks + 1;
  if wellness_private.valid_routine('treino', base || jsonb_build_object('weeks', jsonb_set(wk, '{list,0,sets}', '4'))) then raise exception 'sets'; end if; checks := checks + 1;
  if wellness_private.valid_routine('treino', base || jsonb_build_object('weeks', jsonb_set(wk, '{list,0,phase}', '""'))) then raise exception 'phase'; end if; checks := checks + 1;
  if wellness_private.valid_routine('treino', base || jsonb_build_object('weeks', jsonb_set(wk, '{list}', (select jsonb_agg(wk->'list'->0) from generate_series(1,17))))) then raise exception '17 weeks'; end if; checks := checks + 1;
  if wellness_private.valid_routine('treino', base || '{"extra":1}') then raise exception 'extra key'; end if; checks := checks + 1;
  if wellness_private.valid_routine('dieta', '{"meals":[{"name":"Almoço","items":[{"food":"Arroz"}]}],"weeks":{}}') then raise exception 'diet weeks'; end if; checks := checks + 1;
  if checks <> 9 then raise exception 'unexpected check count %', checks; end if;
end $test$;
