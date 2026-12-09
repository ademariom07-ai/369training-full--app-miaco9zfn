-- SQL 69: cada série, esforço e observação por exercício. Tudo é desfeito no final.
do $test$
declare ef uuid := gen_random_uuid(); st uuid := gen_random_uuid(); p1 uuid; n integer; checks integer := 0;
 today date := (now() at time zone 'America/Sao_Paulo')::date;
 treino jsonb := '{"days":[{"key":"seg","name":"Treino A","items":[{"name":"Supino","sets":3,"reps":"10","load":"20 kg"}]}]}';
 feito jsonb := '[{"name":"Supino","done":true,"sets":3,"reps":"8","load":"22 kg","effort":8,"note":"Ombro ok","log":[{"reps":"10","load":"20 kg"},{"reps":"9","load":"22 kg"},{"reps":"8","load":"22 kg"}]}]';
begin
  begin
    if not wellness_private.valid_session_entries(feito) then raise exception 'full entry'; end if; checks := checks + 1;
    if not wellness_private.valid_session_entries('[{"name":"X","done":true,"sets":3,"reps":"10","load":""}]') then raise exception 'old entry'; end if; checks := checks + 1;
    if wellness_private.valid_session_entries('[{"name":"X","done":true,"effort":11}]') then raise exception 'effort 11'; end if; checks := checks + 1;
    if wellness_private.valid_session_entries('[{"name":"X","done":true,"effort":7.5}]') then raise exception 'effort fraction'; end if; checks := checks + 1;
    if wellness_private.valid_session_entries(jsonb_build_array(jsonb_build_object('name','X','done',true,'note',repeat('a',201)))) then raise exception 'long note'; end if; checks := checks + 1;
    if wellness_private.valid_session_entries('[{"name":"X","done":true,"log":[{"reps":"10","kg":20}]}]') then raise exception 'log key'; end if; checks := checks + 1;
    if wellness_private.valid_session_entries('[{"name":"X","done":true,"log":[{"reps":10}]}]') then raise exception 'log reps number'; end if; checks := checks + 1;
    if wellness_private.valid_session_entries(jsonb_build_array(jsonb_build_object('name','X','done',true,'log',(select jsonb_agg('{"reps":"1"}'::jsonb) from generate_series(1,31))))) then raise exception 'log 31'; end if; checks := checks + 1;

    insert into auth.users(id, raw_user_meta_data) values (ef,'{"full_name":"Edu Personal"}'),(st,'{"full_name":"Sara Aluna"}');
    update public.profiles set role='profissional', approved=true where id = ef;
    insert into public.professional_applications(applicant_id, applicant_name, specialty, credential, status, reviewed_at, review_reason) values (ef,'Edu','educacao_fisica','CREF 1','approved',now(),'ok');
    insert into public.student_professional_links(student_id, professional_id, state, accepted_at) values (st, ef, 'active', now());
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', ef, 'role','authenticated','is_anonymous',false)::text, true);
    p1 := public.save_routine(null, st, 'treino', 'profissional', 'Semana 1', null, treino);
    perform public.publish_routine(p1);
    perform set_config('request.jwt.claims', json_build_object('sub', st, 'role','authenticated','is_anonymous',false)::text, true);
    perform public.save_routine_session(p1, 'seg', today, 7, 0, null, feito);
    -- O profissional vê cada série, o esforço e a observação do exercício.
    perform set_config('request.jwt.claims', json_build_object('sub', ef, 'role','authenticated','is_anonymous',false)::text, true);
    select count(*) into n from public.list_routine_sessions(st) s
     where jsonb_array_length(s.entries->0->'log') = 3 and (s.entries->0->>'effort')::int = 8 and s.entries->0->>'note' = 'Ombro ok';
    if n <> 1 then raise exception 'pro sees sets'; end if; checks := checks + 1;

    reset role;
    if checks <> 9 then raise exception 'unexpected check count %', checks; end if;
    raise sqlstate 'W3690' using message = '9 set-log checks passed; rolling back fixtures';
  exception when sqlstate 'W3690' then null;
  end;
end $test$;
