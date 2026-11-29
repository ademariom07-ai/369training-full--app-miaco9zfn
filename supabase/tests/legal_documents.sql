-- Termos e aceite único: rascunho → publicação, aceite do aluno e do parceiro, novo aceite quando muda,
-- página pública, configuração do pacote e funções do agente jurídico. Tudo é desfeito no final.
do $test$
declare adm uuid := gen_random_uuid(); pro uuid := gen_random_uuid(); a1 uuid := gen_random_uuid(); n integer; v integer; d uuid; r uuid; st record; checks integer := 0;
begin
  begin
    insert into auth.users(id, raw_user_meta_data) values (adm,'{"full_name":"Admin"}'),(pro,'{"full_name":"Paula"}'),(a1,'{"full_name":"Ana"}');
    update public.profiles set role = 'admin' where id = adm;
    update public.profiles set role = 'profissional', approved = true where id = pro;
    -- Os textos iniciais são rascunhos: ninguém precisa aceitar ainda e a página pública está vazia.
    if (select count(*) from public.legal_documents where status = 'rascunho' and origin = 'inicial') <> 4 then raise exception 'seed'; end if; checks := checks + 1;
    if exists (select 1 from public.legal_public_docs()) then raise exception 'public before publish'; end if; checks := checks + 1;
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role','authenticated','is_anonymous',false)::text, true);
    select * into st from public.my_legal_status();
    if st.role <> 'aluno' or st.required then raise exception 'not required yet'; end if; checks := checks + 1;
    begin perform public.admin_list_legal(); raise exception 'student admin';
    exception when insufficient_privilege then checks := checks + 1; end;
    -- Admin: não publica com [PREENCHER]; completa e publica os 4.
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role','authenticated','is_anonymous',false)::text, true);
    select doc_id into d from public.admin_list_legal() where slug = 'termos-de-uso' and status = 'rascunho';
    begin perform public.admin_publish_legal(d, true); raise exception 'published placeholder';
    exception when invalid_parameter_value then checks := checks + 1; end;
    reset role;
    update public.legal_documents set body = replace(replace(body, '[PREENCHER', 'Preenchido'), ']', '') where status = 'rascunho';
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role','authenticated','is_anonymous',false)::text, true);
    for d in select doc_id from public.admin_list_legal() where status = 'rascunho' loop perform public.admin_publish_legal(d, true); end loop;
    select version into v from public.admin_list_legal_bundles() where role = 'aluno';
    if v < 1 then raise exception 'bundle version %', v; end if; checks := checks + 1;
    -- Aluno: precisa aceitar 3 documentos de uma vez (sem os Termos do Parceiro).
    perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role','authenticated','is_anonymous',false)::text, true);
    select * into st from public.my_legal_status();
    if not st.required or jsonb_array_length(st.documents) <> 3 or st.documents->0->>'slug' <> 'termos-de-uso' then raise exception 'aluno bundle %', st.documents; end if; checks := checks + 1;
    begin perform public.accept_legal(st.bundle_version - 1, 'teste'); raise exception 'old version accepted';
    exception when serialization_failure then checks := checks + 1; end;
    perform public.accept_legal(st.bundle_version, 'teste');
    select * into st from public.my_legal_status();
    if st.required or st.last_accepted_at is null then raise exception 'still required'; end if; checks := checks + 1;
    -- Parceiro: 4 documentos, aceite único.
    perform set_config('request.jwt.claims', json_build_object('sub', pro, 'role','authenticated','is_anonymous',false)::text, true);
    select * into st from public.my_legal_status();
    if st.role <> 'parceiro' or not st.required or jsonb_array_length(st.documents) <> 4 then raise exception 'parceiro bundle'; end if; checks := checks + 1;
    perform public.accept_legal(st.bundle_version, null);
    -- Admin muda a Política (nova versão) e exige novo aceite: precisa dizer o que mudou.
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role','authenticated','is_anonymous',false)::text, true);
    d := public.admin_save_legal_draft('politica-de-privacidade', 'Política de Privacidade', 'todos', repeat('Texto novo da política. ', 10), null, 'admin');
    if (select version from public.admin_list_legal() where doc_id = d) <> 2 then raise exception 'draft version'; end if; checks := checks + 1;
    begin perform public.admin_publish_legal(d, true); raise exception 'no changes';
    exception when invalid_parameter_value then checks := checks + 1; end;
    perform public.admin_save_legal_draft('politica-de-privacidade', 'Política de Privacidade', 'todos', repeat('Texto novo da política. ', 10), 'Novo prestador de e-mail.', 'admin');
    perform public.admin_publish_legal(d, true);
    if (select count(*) from public.admin_list_legal() where slug = 'politica-de-privacidade' and status = 'publicado') <> 1
     or (select status from public.admin_list_legal() where slug = 'politica-de-privacidade' and version = 1) <> 'arquivado' then raise exception 'archive'; end if; checks := checks + 1;
    perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role','authenticated','is_anonymous',false)::text, true);
    select * into st from public.my_legal_status();
    if not st.required or (select x->>'changes' from jsonb_array_elements(st.documents) x where x->>'slug' = 'politica-de-privacidade') <> 'Novo prestador de e-mail.' then raise exception 'reaccept'; end if; checks := checks + 1;
    -- Correção pequena sem novo aceite: versão do pacote não muda.
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role','authenticated','is_anonymous',false)::text, true);
    select version into v from public.admin_list_legal_bundles() where role = 'parceiro';
    d := public.admin_save_legal_draft('termos-do-parceiro', 'Termos do Parceiro', 'parceiro', repeat('Correção de digitação. ', 10), null, 'admin');
    perform public.admin_publish_legal(d, false);
    if (select version from public.admin_list_legal_bundles() where role = 'parceiro') <> v then raise exception 'silent fix bumped'; end if; checks := checks + 1;
    -- Pacote: só documentos existentes; tirar o consentimento do parceiro pede novo aceite.
    begin perform public.admin_save_legal_bundle('parceiro', array['nao-existe'], null, true); raise exception 'bad slug';
    exception when invalid_parameter_value then checks := checks + 1; end;
    if public.admin_save_legal_bundle('parceiro', array['termos-de-uso','termos-do-parceiro','termos-de-uso','politica-de-privacidade'], 'Leia e aceite.', true) <> v + 1 then raise exception 'bundle bump'; end if; checks := checks + 1;
    if (select slugs from public.admin_list_legal_bundles() where role = 'parceiro') <> array['termos-de-uso','termos-do-parceiro','politica-de-privacidade'] then raise exception 'dedupe'; end if; checks := checks + 1;
    -- Página pública (sem login) mostra os publicados.
    reset role;
    set local role anon;
    perform set_config('request.jwt.claims', '', true);
    select count(*) into n from public.legal_public_docs(); if n <> 4 then raise exception 'public %', n; end if; checks := checks + 1;
    begin perform public.my_legal_status(); raise exception 'anon status';
    exception when insufficient_privilege then checks := checks + 1; end;
    reset role;
    -- Agente: um relatório por vez; termina com achados.
    r := public.legal_worker_start(adm, 'claude-sonnet-5-5');
    if r is null or public.legal_worker_start(adm, 'x') is not null then raise exception 'one at a time'; end if; checks := checks + 1;
    perform public.legal_worker_finish(r, 'Resumo.', '[{"title":"Nova resolução ANPD","url":"https://www.gov.br/anpd/x","impact":"medio"}]', '[]', '[{"url":"https://www.gov.br/anpd/x","title":"ANPD"}]');
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role','authenticated','is_anonymous',false)::text, true);
    if (select status from public.admin_list_legal_reports(1) where report_id = r) <> 'novo' then raise exception 'report'; end if; checks := checks + 1;
    perform public.admin_set_legal_report(r, 'visto');
    begin perform public.legal_worker_context(); raise exception 'worker exposed';
    exception when insufficient_privilege then checks := checks + 1; end;
    reset role;
    if (public.legal_worker_context()->'recent_findings'->>0) <> 'Nova resolução ANPD' then raise exception 'context'; end if; checks := checks + 1;
    if checks <> 24 then raise exception 'unexpected check count %', checks; end if;
    raise sqlstate 'W3690' using message = '24 legal checks passed; rolling back fixtures';
  exception when sqlstate 'W3690' then null;
  end;
end $test$;
