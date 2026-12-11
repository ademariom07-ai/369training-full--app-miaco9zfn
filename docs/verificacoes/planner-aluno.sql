-- Verificação (somente leitura) do SQL 77: planner do aluno. Cada linha deve mostrar "ok = true".
select 'Tabelas do planner (4)' as item, (select count(*) = 4 from information_schema.tables where table_schema = 'public'
  and table_name in ('planner_events','planner_done','planner_sent','planner_settings')) as ok
union all
select 'Tabelas protegidas (RLS ligado)', (select bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname in ('planner_events','planner_done','planner_sent','planner_settings'))
union all
select 'Funções do app (6)', (select count(*) = 6 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
  and p.proname in ('my_planner','save_planner_event','delete_planner_event','set_planner_done','my_planner_settings','save_planner_settings'))
union all
select 'Notificação do planner liberada', (select pg_get_constraintdef(oid) like '%planner%' from pg_constraint where conname = 'push_queue_kind_check')
union all
select 'Agenda dos lembretes (a cada 5 min)', (select count(*) = 1 from cron.job where jobname = 'wellness-planner-reminders');
