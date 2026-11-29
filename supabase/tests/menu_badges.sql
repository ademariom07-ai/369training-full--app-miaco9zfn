-- Números do menu: começam zerados, contam o novo e zeram ao abrir. Tudo é desfeito no final.
do $test$
declare pro uuid := gen_random_uuid(); a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); adm uuid := gen_random_uuid(); svc uuid; b jsonb; checks integer := 0;
begin
  begin
    insert into auth.users(id, raw_user_meta_data) values (pro,'{"full_name":"Paula"}'),(a1,'{"full_name":"Ana"}'),(a2,'{"full_name":"Bia"}'),(adm,'{"full_name":"Adm"}');
    update public.profiles set role = 'profissional', approved = true where id = pro;
    update public.profiles set role = 'admin' where id = adm;
    insert into public.professional_applications(applicant_id, applicant_name, specialty, credential, status, reviewed_at, review_reason) values (pro,'Paula','educacao_fisica','CREF 778899','approved',now(),'ok');
    insert into public.student_professional_links(student_id, professional_id, state, accepted_at) values (a1, pro, 'active', now());
    insert into public.student_professional_links(student_id, professional_id, state) values (a2, pro, 'pending');
    insert into public.pro_services(professional_id, name, duration_min, price_cents) values (pro, 'Aula', 60, 1000) returning id into svc;
    set local role authenticated;
    -- Primeira leitura: sem números antigos; pedido pendente conta.
    perform set_config('request.jwt.claims', json_build_object('sub', pro, 'role','authenticated','is_anonymous',false)::text, true);
    b := public.menu_badges();
    if (b->>'alunos')::int <> 1 or (b->>'agenda')::int <> 0 or (b->>'radar')::int <> 0 then raise exception 'pro first %', b; end if; checks := checks + 1;
    perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role','authenticated','is_anonymous',false)::text, true);
    b := public.menu_badges();
    if (b->>'agenda')::int <> 0 or (b->>'treino')::int <> 0 then raise exception 'aluno first %', b; end if; checks := checks + 1;
    reset role;
    -- Novidades: aluno agenda; parceiro agenda o aluno; estudo novo no Radar.
    insert into public.appointments(professional_id, student_id, service_id, service_name, mode, starts_at, ends_at, price_cents, deposit_percent, deposit_cents, status, origin, created_at)
     values (pro, a1, svc, 'Aula', 'presencial', now() + interval '3 days', now() + interval '3 days 1 hour', 1000, 0, 0, 'confirmado', 'aluno', now() + interval '1 second'),
            (pro, a1, svc, 'Aula', 'presencial', now() + interval '4 days', now() + interval '4 days 1 hour', 1000, 0, 0, 'confirmado', 'profissional', now() + interval '1 second');
    perform public.radar_worker_save('[{"specialty":"educacao_fisica","pmid":"39991111","title_original":"Strength meta-analysis","title_pt":"Força: metanálise","evidence":"metanalise","summary_pt":"Resumo do estudo para o teste."}]');
    update public.radar_items set created_at = now() + interval '1 second' where pmid = '39991111';
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', pro, 'role','authenticated','is_anonymous',false)::text, true);
    b := public.menu_badges();
    if (b->>'agenda')::int <> 1 or (b->>'radar')::int <> 1 then raise exception 'pro news %', b; end if; checks := checks + 1;
    -- Abrir zera (o "agora" do teste é o mesmo da transação, então o seen fica depois das novidades simuladas com +1s).
    reset role;
    update public.menu_seen set seen_at = now() + interval '1 minute' where user_id = pro and area = 'agenda';
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', pro, 'role','authenticated','is_anonymous',false)::text, true);
    if (public.menu_badges()->>'agenda')::int <> 0 then raise exception 'seen'; end if; checks := checks + 1;
    perform public.mark_menu_seen('radar');
    perform public.mark_menu_seen('nao-existe');
    perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role','authenticated','is_anonymous',false)::text, true);
    if (public.menu_badges()->>'agenda')::int <> 1 then raise exception 'aluno agenda'; end if; checks := checks + 1;
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role','authenticated','is_anonymous',false)::text, true);
    if not (public.menu_badges() ? 'aprovacoes') then raise exception 'admin'; end if; checks := checks + 1;
    reset role;
    if checks <> 6 then raise exception 'unexpected check count %', checks; end if;
    raise sqlstate 'W3690' using message = '6 badge checks passed; rolling back fixtures';
  exception when sqlstate 'W3690' then null;
  end;
end $test$;
