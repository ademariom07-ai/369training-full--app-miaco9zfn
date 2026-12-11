-- Verificação (somente leitura) da etapa 6: SQL 74 (check-in automático e mensalidade).
-- Cada linha deve mostrar "ok = true".
select 'Tabelas de check-in e mensalidade' as item,
  (select count(*) = 5 from information_schema.tables where table_schema = 'public' and table_name in ('checkin_forms','checkin_assignments','checkin_answers','coaching_fees','coaching_charges')) as ok
union all
select 'Tabelas protegidas (RLS ligado)', (select bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname in ('checkin_forms','checkin_assignments','checkin_answers','coaching_fees','coaching_charges'))
union all
select 'Funções do app (11)', (select count(*) = 11 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in
  ('save_checkin_form','delete_checkin_form','my_checkin_forms','pro_checkin_overview','list_checkin_answers','my_pending_checkins','answer_checkin','save_coaching_fee','pro_coaching_fees','list_coaching_charges','set_coaching_charge'))
union all
select 'Funções da função pagamentos (3)', (select count(*) = 3 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('fee_worker_checkout_info','fee_worker_save_checkout','fee_worker_result'))
union all
select 'Período semanal calculado certo', wellness_private.checkin_period('semanal', 1, 1, '2026-12-09', '2026-12-20') = '2026-12-14'
union all
select 'Valor em reais', wellness_private.brl(123456) = 'R$ 1.234,56'
union all
select 'Avisos de check-in e mensalidade no celular', exists (select 1 from pg_constraint where conname = 'push_queue_kind_check' and pg_get_constraintdef(oid) like '%mensalidade%')
union all
select 'Agendador de hora em hora ligado', exists (select 1 from cron.job where jobname = 'wellness-routine-automations' and active)
union all
select 'Mensalidade sem tarifa da 369', position('coaching_fee_cut' in pg_get_functiondef('public.fee_worker_checkout_info(uuid,uuid)'::regprocedure)) = 0
union all
select 'Agendador já rodou sem erro (pode levar até 1 hora)', coalesce((select bool_and(d.status = 'succeeded') from cron.job_run_details d join cron.job j on j.jobid = d.jobid where j.jobname = 'wellness-routine-automations'), true);
