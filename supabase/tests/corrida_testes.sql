-- SQL 73: testes de corrida (VO2 máx e VAM) e volume semanal na periodização. Tudo é desfeito no final.
do $test$
declare pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid(); st uuid := gen_random_uuid(); checks integer := 0; r record; id1 uuid; n integer;
begin
  begin
    -- Cálculos.
    select * into r from wellness_private.run_test_calc('cooper', 2800, 720, null); if r.vo2 <> 51.3 or r.vam <> 14.7 then raise exception 'cooper %', r; end if; checks := checks + 1;
    select * into r from wellness_private.run_test_calc('prova', 5000, 1200, null); if r.vo2 <> 49.8 or r.vam <> 14.2 then raise exception 'vdot %', r; end if; checks := checks + 1;
    select * into r from wellness_private.run_test_calc('tempo', 1500, 360, null); if r.vo2 <> 52.5 or r.vam <> 15.0 then raise exception 'tempo %', r; end if; checks := checks + 1;
    select * into r from wellness_private.run_test_calc('esteira', null, null, 16); if r.vo2 <> 56.0 or r.vam <> 16.0 then raise exception 'esteira %', r; end if; checks := checks + 1;
    begin perform wellness_private.run_test_calc('prova', 5000, 300, null); raise exception 'absurd';
    exception when invalid_parameter_value then checks := checks + 1; end;

    insert into auth.users(id, raw_user_meta_data) values (pa,'{"full_name":"Ana Personal"}'),(pb,'{"full_name":"Beto Personal"}'),(st,'{"full_name":"Sara Aluna"}');
    update public.profiles set role='profissional', approved=true where id in (pa,pb);
    insert into public.student_professional_links(student_id, professional_id, state, accepted_at) values (st, pa, 'active', now());
    set local role authenticated;
    -- Profissional com vínculo registra; outro profissional não vê nem registra.
    perform set_config('request.jwt.claims', json_build_object('sub', pa, 'role','authenticated','is_anonymous',false)::text, true);
    id1 := public.save_run_test(st, 'cooper', 2800, null, null, current_date - 1, 'Pista oficial');
    select * into r from public.list_run_tests(st); if r.vo2 <> 51.3 or r.seconds <> 720 or not r.mine or r.author_name <> 'Ana Personal' then raise exception 'listed %', r; end if; checks := checks + 1;
    begin perform public.save_run_test(st, 'cooper', 2800, null, null, current_date + 1, null); raise exception 'future date';
    exception when invalid_parameter_value then checks := checks + 1; end;
    perform set_config('request.jwt.claims', json_build_object('sub', pb, 'role','authenticated','is_anonymous',false)::text, true);
    begin perform public.list_run_tests(st); raise exception 'outsider list';
    exception when insufficient_privilege then checks := checks + 1; end;
    begin perform public.save_run_test(st, 'esteira', null, null, 15, current_date, null); raise exception 'outsider save';
    exception when insufficient_privilege then checks := checks + 1; end;
    -- Aluna registra a prova dela e vê os dois testes.
    perform set_config('request.jwt.claims', json_build_object('sub', st, 'role','authenticated','is_anonymous',false)::text, true);
    perform public.save_run_test(null, 'prova', 10000, 2700, null, current_date, null);
    select count(*) into n from public.list_run_tests(null); if n <> 2 then raise exception 'student sees %', n; end if; checks := checks + 1;
    -- A aluna pode apagar um teste dela (mesmo feito pela profissional).
    perform public.delete_run_test(id1);
    select count(*) into n from public.list_run_tests(null); if n <> 1 then raise exception 'delete'; end if; checks := checks + 1;
    begin perform 1 from public.run_tests; raise exception 'direct read';
    exception when insufficient_privilege then checks := checks + 1; end;
    reset role;
    -- Volume semanal na periodização.
    if not wellness_private.valid_routine('treino', '{"days":[{"key":"seg","name":"Corrida","mode":"corrida","items":[{"name":"Rodagem","dist":"8 km"}]}],"weeks":{"start":"2026-12-14","model":"linear","list":[{"phase":"Base","sets":0,"reps":"","load":"","note":"","vol":110}]}}') then raise exception 'vol ok'; end if; checks := checks + 1;
    if wellness_private.valid_routine('treino', '{"days":[{"key":"seg","name":"Corrida","items":[{"name":"Rodagem"}]}],"weeks":{"start":"2026-12-14","model":"linear","list":[{"phase":"Base","vol":200}]}}') then raise exception 'vol too big'; end if; checks := checks + 1;
    if checks <> 14 then raise exception 'unexpected check count %', checks; end if;
    raise sqlstate 'W3690' using message = '14 run test checks passed; rolling back fixtures';
  exception when sqlstate 'W3690' then null;
  end;
end $test$;
