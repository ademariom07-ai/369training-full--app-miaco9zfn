-- Conferência do SQL 78 (ranking sem nomes). Cole no SQL Editor depois de rodar a migração; tudo deve dar true.
select
  (select count(*) = 0 from public.profiles where member_no is null) as todos_tem_numero,
  (select count(*) = count(distinct member_no) from public.profiles) as numeros_unicos,
  (select member_no = 1 from public.profiles order by created_at, id limit 1) as primeiro_cadastro_e_1,
  wellness_private.initials('Ana Paula Lima') = 'A.L.' as iniciais_ok,
  exists (select 1 from pg_proc where proname = 'my_member_no' and pronamespace = 'public'::regnamespace) as funcao_numero_ok,
  exists (select 1 from pg_proc where proname = 'points_ranking' and pronamespace = 'public'::regnamespace and 'my_pro' = any(proargnames)) as ranking_novo;
