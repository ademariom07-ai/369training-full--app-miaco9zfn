-- SQL 75 + 76: ranking de exercícios com três fontes (ciência, profissionais da web, profissionais da plataforma).
-- Tudo é desfeito no final.
do $test$
declare ad uuid := gen_random_uuid(); p1 uuid := gen_random_uuid(); p2 uuid := gen_random_uuid(); p3 uuid := gen_random_uuid(); st uuid := gen_random_uuid();
 checks integer := 0; r record; id1 uuid; n integer; j jsonb;
 src jsonb := '[{"title":"Estudo de teste","ref":"Autor, Revista, 2024","url":"https://pubmed.ncbi.nlm.nih.gov/?term=teste"}]';
begin
  begin
    -- Base inicial: 17 músculos, tudo publicado, notas separadas por fonte e nota final calculada.
    select count(distinct muscle) into n from public.exercise_rankings;
    if n <> 17 then raise exception 'músculos %', n; end if; checks := checks + 1;
    if exists (select 1 from public.exercise_rankings where status <> 'publicado' or score is null or (science_score is null and web_score is null))
     or exists (select 1 from public.exercise_rankings where not wellness_private.valid_ranking_sources(sources)) then raise exception 'seed'; end if; checks := checks + 1;
    if exists (select 1 from public.exercise_rankings where jsonb_array_length(sources) > 0 and science_score is null) then raise exception 'ciência'; end if; checks := checks + 1;
    if wellness_private.valid_ranking_sources('[{"title":"x","url":"http://inseguro"}]') then raise exception 'fonte ruim aceita'; end if; checks := checks + 1;
    if wellness_private.ranking_norm(' Supino  Inclinado (30°) ') <> 'supino inclinado 30' then raise exception 'norm %', wellness_private.ranking_norm(' Supino  Inclinado (30°) '); end if; checks := checks + 1;

    insert into auth.users(id, raw_user_meta_data) values (ad,'{"full_name":"Admin"}'),(p1,'{"full_name":"P1"}'),(p2,'{"full_name":"P2"}'),(p3,'{"full_name":"P3"}'),(st,'{"full_name":"Aluno"}');
    update public.profiles set role='admin' where id = ad;
    update public.profiles set role='profissional', approved=true where id in (p1, p2, p3);

    -- Admin cria um exercício só com nota da ciência; parceiro vê, aluno não.
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', ad, 'role','authenticated','is_anonymous',false)::text, true);
    id1 := public.save_exercise_ranking(null, 'peitoral', 'Supino teste', array['Supino do teste','  '], 60, 'Porque sim.', 'Ajuste.', 'Erro.', 'moderada', src);
    select * into r from public.list_exercise_ranking('peitoral') x where x.id = id1;
    if r.score <> 60 or r.aliases <> array['Supino do teste'] or r.origin <> 'equipe' then raise exception 'novo %', r; end if; checks := checks + 1;
    begin perform public.save_exercise_ranking(null, 'peitoral', 'supino TESTE', null, 50, 'a', 'b', 'c', 'moderada', '[]'); raise exception 'duplicado';
    exception when unique_violation then checks := checks + 1; end;
    -- Sem nota nenhuma: aparece para o admin, não para o parceiro.
    perform public.save_exercise_ranking(null, 'peitoral', 'Crucifixo sem nota', null, null, 'a', 'b', 'c', 'pratica', '[]');
    perform set_config('request.jwt.claims', json_build_object('sub', p1, 'role','authenticated','is_anonymous',false)::text, true);
    if public.ranking_role() <> 'parceiro' then raise exception 'papel parceiro'; end if;
    if exists (select 1 from public.list_exercise_ranking('peitoral') x where x.name = 'Crucifixo sem nota') then raise exception 'parceiro vê sem nota'; end if;
    if not exists (select 1 from public.list_exercise_ranking('peitoral') x where x.id = id1 and x.place is not null) then raise exception 'parceiro não vê'; end if; checks := checks + 1;
    begin perform public.save_exercise_ranking(null, 'peitoral', 'Intruso', null, 70, 'a', 'b', 'c', 'moderada', '[]'); raise exception 'parceiro editou';
    exception when insufficient_privilege then checks := checks + 1; end;
    begin perform public.ranking_suggestions(); raise exception 'parceiro viu sugestões';
    exception when insufficient_privilege then checks := checks + 1; end;
    reset role;

    -- Profissionais da plataforma prescrevem: 3 usam "supino do teste" (apelido), 2 usam "Remada maluca" (fora do ranking).
    insert into public.routine_plans (student_id, author_id, kind, source, status, title, structure, published_at)
     select st, p, 'treino', 'profissional', 'publicado', 'Treino A',
      jsonb_build_object('days', jsonb_build_array(jsonb_build_object('key','seg','name','A','items', jsonb_build_array(jsonb_build_object('name','Supino do Teste'), jsonb_build_object('name', case when p <> p3 then 'Remada maluca' else 'Outro' end))))), now()
     from unnest(array[p1, p2, p3]) p;
    -- Rascunho não conta.
    insert into public.routine_plans (student_id, author_id, kind, source, status, title, structure)
     values (st, p1, 'treino', 'profissional', 'rascunho', 'Rascunho', '{"days":[{"key":"seg","name":"A","items":[{"name":"Crucifixo sem nota"}]}]}');
    perform wellness_private.ranking_recompute();
    select * into r from public.exercise_rankings where id = id1;
    -- Único com 3 profissionais no peitoral: plataforma 100; final = (60*50 + 100*25)/75 = 73.
    if r.platform_pros <> 3 or r.platform_score <> 100 or r.score <> 73 then raise exception 'plataforma %', row(r.platform_pros, r.platform_score, r.score); end if;
    if (select platform_pros from public.exercise_rankings where name = 'Crucifixo sem nota') <> 0 then raise exception 'rascunho contou'; end if; checks := checks + 1;

    -- Admin: sugestões (2+ profissionais, fora do ranking) e pesos.
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', ad, 'role','authenticated','is_anonymous',false)::text, true);
    select * into r from public.ranking_suggestions() s limit 1;
    if r.name <> 'Remada maluca' or r.pros <> 2 then raise exception 'sugestões %', r; end if; checks := checks + 1;
    begin perform public.admin_set_ranking_settings(0, 0, 0, 3); raise exception 'pesos zerados';
    exception when invalid_parameter_value then checks := checks + 1; end;
    perform public.admin_set_ranking_settings(100, 0, 0, 3);
    if (select x.score from public.list_exercise_ranking('peitoral') x where x.id = id1) <> 60 then raise exception 'peso ciência'; end if;
    select * into r from public.admin_ranking_settings(); if r.ciencia <> 100 or r.web <> 0 then raise exception 'settings %', r; end if; checks := checks + 1;
    perform public.admin_set_ranking_settings(50, 25, 25, 3);
    -- Ocultar tira do ranking do parceiro.
    perform public.hide_exercise_ranking(id1, true);
    perform set_config('request.jwt.claims', json_build_object('sub', p1, 'role','authenticated','is_anonymous',false)::text, true);
    if exists (select 1 from public.list_exercise_ranking('peitoral') x where x.id = id1) then raise exception 'oculto aparece'; end if; checks := checks + 1;
    perform set_config('request.jwt.claims', json_build_object('sub', ad, 'role','authenticated','is_anonymous',false)::text, true);
    perform public.hide_exercise_ranking(id1, false);
    reset role;

    -- Pesquisa na web (service_role): atualiza existente pelo apelido, não troca a ciência da equipe, inclui novo e ignora link inseguro.
    j := public.ranking_worker_next('peitoral', 2);
    if jsonb_array_length(j->'muscles') <> 1 or j->'muscles'->0->>'muscle' <> 'peitoral' or not (j->'suggestions' @> '[{"name":"Remada maluca"}]') then raise exception 'next %', j; end if; checks := checks + 1;
    n := public.ranking_worker_save('peitoral', jsonb_build_array(
     jsonb_build_object('name','supino do teste','aliases', jsonb_build_array('Supino T'),'web_score', 90,'science_score', 10,'sources', src,
      'web_sources', jsonb_build_array(jsonb_build_object('title','Guia do treinador','ref','Site','url','https://exemplo.org/guia'))),
     jsonb_build_object('name','Remada maluca','web_score', 70,'why','Muito usada.','tip','Costas retas.','mistake','Puxar com os braços.','evidence','pratica','from_platform', true,
      'web_sources', jsonb_build_array(jsonb_build_object('title','Link ruim','ref','','url','http://inseguro'))),
     jsonb_build_object('name','Sem textos','web_score', 70)));
    if n <> 2 then raise exception 'worker salvou %', n; end if;
    select * into r from public.exercise_rankings where id = id1;
    if r.web_score <> 90 or r.science_score <> 60 or not ('Supino T' = any(r.aliases)) or jsonb_array_length(r.web_sources) <> 1 then raise exception 'web existente %', r; end if;
    -- final = (60*50 + 90*25 + 100*25)/100 = 77,5 → 78.
    if r.score <> 78 then raise exception 'final %', r.score; end if; checks := checks + 1;
    select * into r from public.exercise_rankings where muscle = 'peitoral' and name = 'Remada maluca';
    if r.origin <> 'plataforma' or r.web_score <> 70 or jsonb_array_length(r.web_sources) <> 0 or r.score is null then raise exception 'novo web %', r; end if;
    if exists (select 1 from public.exercise_rankings where name = 'Sem textos') then raise exception 'entrou sem textos'; end if; checks := checks + 1;
    -- Já pesquisado: não volta na fila automática.
    j := public.ranking_worker_next(null, 4);
    if j->'muscles' @> '[{"muscle":"peitoral"}]' or jsonb_array_length(j->'muscles') <> 4 then raise exception 'fila %', j->'muscles'; end if; checks := checks + 1;

    -- Aluno não acessa; tabela não é lida direto; worker não é do app.
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', st, 'role','authenticated','is_anonymous',false)::text, true);
    begin perform public.list_exercise_ranking(null); raise exception 'aluno viu';
    exception when insufficient_privilege then checks := checks + 1; end;
    begin perform 1 from public.exercise_rankings; raise exception 'leitura direta';
    exception when insufficient_privilege then checks := checks + 1; end;
    begin perform public.ranking_worker_save('peitoral', '[]'); raise exception 'worker pelo app';
    exception when insufficient_privilege then checks := checks + 1; end;
    reset role;
    if checks <> 22 then raise exception 'unexpected check count %', checks; end if;
    raise sqlstate 'W3690' using message = '22 ranking checks passed; rolling back fixtures';
  exception when sqlstate 'W3690' then null;
  end;
end $test$;
