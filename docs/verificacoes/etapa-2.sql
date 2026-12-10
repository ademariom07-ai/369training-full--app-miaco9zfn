-- Verificação (somente leitura) das etapas 1 e 2: SQL 69 e SQL 70.
-- Cada linha deve mostrar "ok = true".
select 'SQL 69: registro por série aceito' as item,
  wellness_private.valid_session_entries('[{"name":"Supino","done":true,"sets":2,"log":[{"reps":"10","load":"20 kg"},{"reps":"8","load":"22 kg"}],"effort":7,"note":"ok"}]'::jsonb) as ok
union all
select 'SQL 70: espaço chat-media privado', exists(select 1 from storage.buckets where id='chat-media' and public=false)
union all
select 'SQL 70: colunas de anexo no chat', (select count(*)=3 from information_schema.columns where table_schema='public' and table_name='chat_messages' and column_name in ('attachment_kind','attachment_path','attachment_seconds'))
union all
select 'SQL 70: função enviar anexo', to_regprocedure('public.send_chat_attachment(uuid,text,text,integer,text)') is not null
union all
select 'SQL 70: permissão dos arquivos', to_regprocedure('wellness_private.chat_media_can(text,boolean)') is not null
union all
select 'SQL 70: leitura do chat com anexo', exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='read_chat' and pg_get_function_result(p.oid) like '%attachment_path%')
union all
select 'SQL 70: regras de acesso aos arquivos', (select count(*)=3 from pg_policies where schemaname='storage' and tablename='objects' and policyname like 'chat-media:%');
