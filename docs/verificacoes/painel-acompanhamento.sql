-- Verificação (somente leitura) do SQL 82: painel do profissional.
-- Cada linha deve mostrar "ok = true".
select 'Funções do painel (2) para quem está logado' as item,
  (select count(*) = 2 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
    and p.proname in ('pro_coaching_overview','pro_sessions_to_close') and has_function_privilege('authenticated', p.oid, 'execute')) as ok
union all
select 'Visitante sem login não acessa', not has_function_privilege('anon', 'public.pro_coaching_overview()', 'execute')
  and not has_function_privilege('anon', 'public.pro_sessions_to_close()', 'execute');
