-- Verificação (somente leitura) do SQL 81: pacotes criados por cada profissional.
-- Cada linha deve mostrar "ok = true".
select 'Tabela de pacotes com proteção (RLS) e fechada ao app' as item,
  (select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'pro_packages')
  and not has_table_privilege('authenticated', 'public.pro_packages', 'select') as ok
union all
select 'Pacote do aluno aponta para o pacote do profissional', (select count(*) = 3 from information_schema.columns where table_schema = 'public' and table_name = 'coaching_packages'
  and column_name in ('package_id','package_name','price_cents'))
union all
select 'Funções do app (5)', (select count(*) = 5 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
  and p.proname in ('list_my_packages','save_pro_package','pro_packages_of','assign_coaching_package','coaching_package') and has_function_privilege('authenticated', p.oid, 'execute'))
union all
select 'Pacote fixo de 4 tipos (SQL 80) retirado', not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'save_coaching_package');
