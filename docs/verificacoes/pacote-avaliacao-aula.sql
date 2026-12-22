-- Verificação (somente leitura) do SQL 80: pacote do aluno e avaliação por aula / do mês.
-- Cada linha deve mostrar "ok = true".
select 'Tabelas novas (3) com proteção (RLS)' as item,
  (select count(*) = 3 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public'
    and c.relname in ('coaching_packages','session_reviews','coaching_month_reviews') and c.relrowsecurity) as ok
union all
select 'Tabelas fechadas para acesso direto do app', not has_table_privilege('authenticated', 'public.session_reviews', 'select')
  and not has_table_privilege('authenticated', 'public.coaching_packages', 'select') and not has_table_privilege('authenticated', 'public.coaching_month_reviews', 'select')
union all
select 'Funções do app (5)', (select count(*) = 5 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
  and p.proname in ('save_coaching_package','coaching_package','my_pending_reviews','review_session','review_coaching_month') and has_function_privilege('authenticated', p.oid, 'execute'))
union all
select 'Visitante sem login não acessa', not has_function_privilege('anon', 'public.review_session(uuid, boolean, integer, text)', 'execute')
union all
select 'Pontos contam a avaliação da aula', (select pg_get_functiondef(p.oid) like '%session_reviews%' and pg_get_functiondef(p.oid) like '%coaching_month_reviews%'
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'wellness_private' and p.proname = 'points_of');
