-- SQL 75: ranking de exercícios (rascunho → revisão → publicado só pelo revisor). Tudo é desfeito no final.
do $test$
declare ad uuid := gen_random_uuid(); rv uuid := gen_random_uuid(); pa uuid := gen_random_uuid(); st uuid := gen_random_uuid(); checks integer := 0; r record; id1 uuid; id2 uuid; n integer;
 src jsonb := '[{"title":"Estudo de teste","ref":"Autor, Revista, 2024","url":"https://pubmed.ncbi.nlm.nih.gov/?term=teste"}]';
begin
  begin
    -- Rascunhos iniciais: 17 músculos, todos em rascunho, com fontes válidas.
    select count(distinct muscle) into n from public.exercise_rankings;
    if n <> 17 then raise exception 'músculos %', n; end if; checks := checks + 1;
    if exists (select 1 from public.exercise_rankings where status <> 'rascunho') or exists (select 1 from public.exercise_rankings where not wellness_private.valid_ranking_sources(sources)) then raise exception 'seed'; end if; checks := checks + 1;
    if wellness_private.valid_ranking_sources('[{"title":"x","url":"http://inseguro"}]') then raise exception 'fonte ruim aceita'; end if; checks := checks + 1;

    insert into auth.users(id, raw_user_meta_data) values (ad,'{"full_name":"Admin"}'),(rv,'{"full_name":"Rita Revisora"}'),(pa,'{"full_name":"Paulo Parceiro"}'),(st,'{"full_name":"Aluno"}');
    update public.profiles set role='admin' where id = ad;
    update public.profiles set role='profissional', approved=true where id in (rv, pa);
    insert into public.professional_applications(applicant_id, applicant_name, specialty, credential, status, reviewed_at, review_reason)
     select rv, 'Rita Revisora', 'educacao_fisica', 'CREF 000001-G/SP', 'approved', now(), 'ok';
    set local role authenticated;
    -- Admin indica a revisora e cria um exercício.
    perform set_config('request.jwt.claims', json_build_object('sub', ad, 'role','authenticated','is_anonymous',false)::text, true);
    begin perform public.admin_set_ranking_reviewer(pa, true); raise exception 'revisor sem educação física';
    exception when invalid_parameter_value then checks := checks + 1; end;
    perform public.admin_set_ranking_reviewer(rv, true);
    select count(*) into n from public.admin_ranking_reviewers() where reviewer; if n <> 1 then raise exception 'reviewers'; end if; checks := checks + 1;
    id1 := public.save_exercise_ranking(null, 'peitoral', 'Supino teste', 70, 'Porque sim.', 'Ajuste.', 'Erro.', 'moderada', src);
    begin perform public.save_exercise_ranking(null, 'peitoral', 'supino TESTE', 60, 'a', 'b', 'c', 'moderada', '[]'); raise exception 'duplicado';
    exception when unique_violation then checks := checks + 1; end;
    perform public.set_exercise_ranking_status(id1, 'enviar', null);
    begin perform public.set_exercise_ranking_status(id1, 'aprovar', null); raise exception 'admin publicou';
    exception when insufficient_privilege then checks := checks + 1; end;
    -- Parceiro não vê o que não foi publicado e não edita.
    perform set_config('request.jwt.claims', json_build_object('sub', pa, 'role','authenticated','is_anonymous',false)::text, true);
    if public.ranking_role() <> 'parceiro' then raise exception 'papel parceiro'; end if;
    select count(*) into n from public.list_exercise_ranking('peitoral'); if n <> 0 then raise exception 'parceiro vê rascunho %', n; end if; checks := checks + 1;
    begin perform public.save_exercise_ranking(null, 'peitoral', 'Intruso', 70, 'a', 'b', 'c', 'moderada', '[]'); raise exception 'parceiro editou';
    exception when insufficient_privilege then checks := checks + 1; end;
    -- Revisora devolve sem observação (erro), aprova e o parceiro passa a ver na posição certa.
    perform set_config('request.jwt.claims', json_build_object('sub', rv, 'role','authenticated','is_anonymous',false)::text, true);
    if public.ranking_role() <> 'revisor' then raise exception 'papel revisor'; end if;
    begin perform public.set_exercise_ranking_status(id1, 'devolver', ''); raise exception 'devolver sem nota';
    exception when invalid_parameter_value then checks := checks + 1; end;
    perform public.set_exercise_ranking_status(id1, 'aprovar', 'Conferido.');
    id2 := (select x.id from public.list_exercise_ranking('peitoral') x where x.name = 'Supino reto com barra');
    perform public.set_exercise_ranking_status(id2, 'enviar', null);
    perform public.set_exercise_ranking_status(id2, 'aprovar', null);
    perform set_config('request.jwt.claims', json_build_object('sub', pa, 'role','authenticated','is_anonymous',false)::text, true);
    select * into r from public.list_exercise_ranking('peitoral') x where x.id = id1;
    if r.place <> 2 or r.reviewer_name <> 'Rita Revisora' or r.review_note is not null then raise exception 'publicado %', r; end if; checks := checks + 1;
    select place into n from public.list_exercise_ranking('peitoral') x where x.id = id2; if n <> 1 then raise exception 'primeiro %', n; end if; checks := checks + 1;
    -- Admin muda a nota de um publicado: volta para revisão e some para o parceiro.
    perform set_config('request.jwt.claims', json_build_object('sub', ad, 'role','authenticated','is_anonymous',false)::text, true);
    perform public.save_exercise_ranking(id1, 'peitoral', 'Supino teste', 95, 'Porque sim.', 'Ajuste.', 'Erro.', 'moderada', src);
    if (select x.status from public.list_exercise_ranking('peitoral') x where x.id = id1) <> 'revisao' then raise exception 'não voltou para revisão'; end if; checks := checks + 1;
    -- Aluno não acessa o Radar.
    perform set_config('request.jwt.claims', json_build_object('sub', st, 'role','authenticated','is_anonymous',false)::text, true);
    begin perform public.list_exercise_ranking(null); raise exception 'aluno viu';
    exception when insufficient_privilege then checks := checks + 1; end;
    begin perform 1 from public.exercise_rankings; raise exception 'leitura direta';
    exception when insufficient_privilege then checks := checks + 1; end;
    reset role;
    if checks <> 15 then raise exception 'unexpected check count %', checks; end if;
    raise sqlstate 'W3690' using message = '15 ranking checks passed; rolling back fixtures';
  exception when sqlstate 'W3690' then null;
  end;
end $test$;
