-- Verificação (somente leitura) do SQL 76: ranking de exercícios com três fontes.
-- Cada linha deve mostrar "ok = true".
select 'Revisão retirada (tudo publicado ou oculto)' as item,
  (select bool_and(status in ('publicado','arquivado')) from public.exercise_rankings) and not exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'ranking_reviewers') as ok
union all
select 'Colunas das três fontes', (select count(*) = 5 from information_schema.columns where table_schema = 'public' and table_name = 'exercise_rankings'
  and column_name in ('science_score','web_score','platform_score','platform_pros','aliases'))
union all
select 'Todos os 63 iniciais com nota final', (select count(*) >= 63 from public.exercise_rankings where score is not null)
union all
select 'Funções do app (6)', (select count(*) = 6 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in
  ('list_exercise_ranking','save_exercise_ranking','hide_exercise_ranking','admin_ranking_settings','admin_set_ranking_settings','ranking_suggestions'))
union all
select 'Funções da pesquisa na web (2, só do servidor)', (select count(*) = 2 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
  and p.proname in ('ranking_worker_next','ranking_worker_save') and not has_function_privilege('authenticated', p.oid, 'execute'))
union all
select 'Pesos configurados (4)', (select count(*) = 4 from wellness_private.app_settings where key in ('ranking_peso_ciencia','ranking_peso_web','ranking_peso_plataforma','ranking_min_profissionais'))
union all
select 'Agendas do ranking (recálculo e pesquisa na web)', (select count(*) = 2 from cron.job where jobname in ('wellness-ranking-recompute','wellness-ranking-web'));
