-- SQL 71: "Meu jeito de prescrever" e "Minha academia". Tudo é desfeito no final.
do $test$
declare pa uuid := gen_random_uuid(); st uuid := gen_random_uuid(); checks integer := 0; r record; n integer;
begin
  begin
    insert into auth.users(id, raw_user_meta_data) values (pa,'{"full_name":"Ana Personal"}'),(st,'{"full_name":"Sara Aluna"}');
    update public.profiles set role='profissional', approved=true where id = pa;
    set local role authenticated;
    -- Sem login: nada.
    perform set_config('request.jwt.claims', '', true);
    begin perform public.my_prescription_style(); raise exception 'anonymous read';
    exception when insufficient_privilege then checks := checks + 1; end;
    -- Profissional grava o estilo; listas limpas (espaços e repetidos).
    perform set_config('request.jwt.claims', json_build_object('sub', pa, 'role','authenticated','is_anonymous',false)::text, true);
    perform public.save_prescription_style('Sempre começo com mobilidade.', array['Agachamento livre',' agachamento  LIVRE','Leg press 45°',''], array['Levantamento terra'],
      '[{"name":"Academia Centro","equipment":"Halteres; Leg press"}]', '[{"name":"Hipertrofia ABC","text":"A: peito e tríceps; B: costas e bíceps; C: pernas"}]');
    select * into r from public.my_prescription_style();
    if r.rules <> 'Sempre começo com mobilidade.' or r.favorites <> array['Agachamento livre','Leg press 45°'] or r.avoid <> array['Levantamento terra']
      or r.gyms->0->>'name' <> 'Academia Centro' or jsonb_array_length(r.models) <> 1 then raise exception 'saved style %', r; end if; checks := checks + 1;
    -- Mesmo exercício nas duas listas: recusado.
    begin perform public.save_prescription_style('', array['Prancha'], array['prancha'], null, null); raise exception 'both lists';
    exception when invalid_parameter_value then checks := checks + 1; end;
    -- Academia sem nome, campo estranho e modelo grande demais: recusados.
    begin perform public.save_prescription_style('', null, null, '[{"name":"","equipment":"x"}]', null); raise exception 'gym without name';
    exception when invalid_parameter_value then checks := checks + 1; end;
    begin perform public.save_prescription_style('', null, null, '[{"name":"A","equipment":"x","extra":1}]', null); raise exception 'gym extra key';
    exception when invalid_parameter_value then checks := checks + 1; end;
    begin perform public.save_prescription_style('', null, null, null, jsonb_build_array(jsonb_build_object('name','X','text',repeat('a',1501)))); raise exception 'big model';
    exception when invalid_parameter_value then checks := checks + 1; end;
    -- Sem enviar academias/modelos (null): mantém os que existem.
    perform public.save_prescription_style('Regra nova', null, null, null, null);
    select * into r from public.my_prescription_style();
    if r.rules <> 'Regra nova' or jsonb_array_length(r.gyms) <> 1 or jsonb_array_length(r.models) <> 1 or r.favorites <> '{}' then raise exception 'keep gyms/models %', r; end if; checks := checks + 1;
    -- Aluna salva só a academia dela e não enxerga o estilo da profissional.
    perform set_config('request.jwt.claims', json_build_object('sub', st, 'role','authenticated','is_anonymous',false)::text, true);
    select count(*) into n from public.my_prescription_style(); if n <> 0 then raise exception 'student sees style'; end if; checks := checks + 1;
    perform public.save_my_gyms('[{"name":"Academia do condomínio","equipment":"Halteres até 10 kg; Esteira"}]');
    select * into r from public.my_prescription_style();
    if r.gyms->0->>'equipment' <> 'Halteres até 10 kg; Esteira' or r.rules <> '' then raise exception 'student gyms %', r; end if; checks := checks + 1;
    begin perform public.save_my_gyms('[{"name":"A"},{"name":"a"}]'); raise exception 'duplicate gym';
    exception when invalid_parameter_value then checks := checks + 1; end;
    -- Tabela fechada para leitura direta.
    begin perform 1 from public.prescription_styles; raise exception 'direct read';
    exception when insufficient_privilege then checks := checks + 1; end;
    reset role;
    if checks <> 11 then raise exception 'unexpected check count %', checks; end if;
    raise sqlstate 'W3690' using message = '11 prescription style checks passed; rolling back fixtures';
  exception when sqlstate 'W3690' then null;
  end;
end $test$;
