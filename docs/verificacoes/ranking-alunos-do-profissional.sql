-- Conferência do SQL 79 (profissional vê o nome dos próprios alunos no ranking). Deve dar true.
select exists (select 1 from pg_proc where proname = 'points_ranking' and pronamespace = 'public'::regnamespace and 'my_student' = any(proargnames)) as ranking_com_alunos;
