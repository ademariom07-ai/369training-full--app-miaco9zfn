-- SQL 65: registros profissionais, fotos guardadas (troca em análise) e vídeos em arquivo. Tudo é desfeito no final.
do $test$
declare adm uuid := gen_random_uuid(); pro uuid := gen_random_uuid(); pro2 uuid := gen_random_uuid(); al uuid := gen_random_uuid();
 r1 uuid; r2 uuid; orphans text[]; v public.feed_videos; checks integer := 0;
begin
  begin
    insert into auth.users(id, raw_user_meta_data) values (adm,'{"full_name":"Admin"}'),(pro,'{"full_name":"Paula"}'),(pro2,'{"full_name":"Rui"}'),(al,'{"full_name":"Ana"}');
    update public.profiles set role = 'admin' where id = adm;
    update public.profiles set role = 'profissional', approved = true where id in (pro, pro2);
    set local role authenticated;
    perform set_config('wellness.applying', 'on', true); -- alterações de parceiro tratadas como já aprovadas (SQL 68)
    -- Registros
    perform set_config('request.jwt.claims', json_build_object('sub', al, 'role','authenticated','is_anonymous',false)::text, true);
    begin perform public.save_my_registration(null, 'cref', '123456-G', 'SP', null, null, null); raise exception 'student saved registration';
    exception when insufficient_privilege then checks := checks + 1; end;
    perform set_config('request.jwt.claims', json_build_object('sub', pro, 'role','authenticated','is_anonymous',false)::text, true);
    begin perform public.save_my_registration(null, 'cref', '123456-G', null, null, null, null); raise exception 'no uf';
    exception when invalid_parameter_value then checks := checks + 1; end;
    r1 := public.save_my_registration(null, 'cref', '123456-G', 'sp', null, null, null);
    begin perform public.save_my_registration(null, 'arte_marcial', null, null, 'CBJJ', 'Jiu-jitsu', null); raise exception 'no graduation';
    exception when invalid_parameter_value then checks := checks + 1; end;
    r2 := public.save_my_registration(null, 'arte_marcial', '4567', null, 'CBJJ', 'Jiu-jitsu', 'Faixa preta 2º grau');
    if (select count(*) from public.my_registrations() where status = 'em_analise') <> 2 then raise exception 'pending regs'; end if; checks := checks + 1;
    -- Outro parceiro não usa o mesmo CREF.
    perform set_config('request.jwt.claims', json_build_object('sub', pro2, 'role','authenticated','is_anonymous',false)::text, true);
    begin perform public.save_my_registration(null, 'cref', '0123456/G', 'RJ', null, null, null); raise exception 'duplicate cref';
    exception when unique_violation then checks := checks + 1; end;
    -- Admin aprova; alterar volta para análise; salvar igual não muda.
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role','authenticated','is_anonymous',false)::text, true);
    if (select count(*) from public.admin_list_registrations() where user_id = pro) <> 2 then raise exception 'admin list regs'; end if; checks := checks + 1;
    perform public.admin_review_registration(r1, true, 'CREF conferido no site');
    perform set_config('request.jwt.claims', json_build_object('sub', pro, 'role','authenticated','is_anonymous',false)::text, true);
    perform public.save_my_registration(r1, 'cref', '123456-G', 'SP', null, null, null);
    if (select status from public.my_registrations() where id = r1) <> 'aprovado' then raise exception 'unchanged reset'; end if; checks := checks + 1;
    perform public.save_my_registration(r1, 'cref', '123457-G', 'SP', null, null, null);
    if (select status from public.my_registrations() where id = r1) <> 'em_analise' then raise exception 'change not pending'; end if; checks := checks + 1;
    perform public.delete_my_registration(r2);
    if (select count(*) from public.my_registrations()) <> 1 then raise exception 'delete'; end if; checks := checks + 1;

    -- Fotos: enviadas, aprovadas, continuam guardadas; troca fica em análise sem perder a verificação.
    perform public.set_my_cpf('52998224725', false);
    orphans := public.submit_partner_verification(pro::text || '/aaaaaaaa1.jpg', pro::text || '/aaaaaaaa2.jpg', pro::text || '/aaaaaaaa3.jpg');
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role','authenticated','is_anonymous',false)::text, true);
    if not wellness_private.admin_can_read_verification(pro::text || '/aaaaaaaa1.jpg') then raise exception 'admin cannot read pending'; end if; checks := checks + 1;
    perform public.admin_review_partner(pro, true, 'Documento conferido');
    if wellness_private.admin_can_read_verification(pro::text || '/aaaaaaaa1.jpg') then raise exception 'admin reads approved photo'; end if; checks := checks + 1;
    perform set_config('request.jwt.claims', json_build_object('sub', pro, 'role','authenticated','is_anonymous',false)::text, true);
    if (select doc_path from public.my_verification()) <> pro::text || '/aaaaaaaa1.jpg' then raise exception 'photo not kept'; end if; checks := checks + 1;
    orphans := public.submit_partner_verification(null, pro::text || '/bbbbbbbb2.jpg', null);
    if (select partner_status from public.my_verification()) <> 'verificado' or not (select change_pending from public.my_verification()) then raise exception 'change state'; end if; checks := checks + 1;
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role','authenticated','is_anonymous',false)::text, true);
    if not (select is_change from public.admin_list_partner_verifications() where user_id = pro) then raise exception 'is_change'; end if; checks := checks + 1;
    if not wellness_private.admin_can_read_verification(pro::text || '/bbbbbbbb2.jpg') then raise exception 'admin cannot read change'; end if; checks := checks + 1;
    orphans := public.admin_review_partner(pro, true, 'Nova selfie conferida');
    if orphans <> array[pro::text || '/aaaaaaaa2.jpg'] then raise exception 'orphans %', orphans; end if; checks := checks + 1;
    perform set_config('request.jwt.claims', json_build_object('sub', pro, 'role','authenticated','is_anonymous',false)::text, true);
    if (select selfie_path from public.my_verification()) <> pro::text || '/bbbbbbbb2.jpg' or (select change_pending from public.my_verification()) then raise exception 'change applied'; end if; checks := checks + 1;
    -- Troca recusada: continua com as fotos atuais.
    perform public.submit_partner_verification(pro::text || '/cccccccc1.jpg', null, null);
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role','authenticated','is_anonymous',false)::text, true);
    orphans := public.admin_review_partner(pro, false, 'Foto ilegível');
    if orphans <> array[pro::text || '/cccccccc1.jpg'] then raise exception 'reject orphans %', orphans; end if; checks := checks + 1;
    perform set_config('request.jwt.claims', json_build_object('sub', pro, 'role','authenticated','is_anonymous',false)::text, true);
    if (select doc_path from public.my_verification()) <> pro::text || '/aaaaaaaa1.jpg' or (select change_reason from public.my_verification()) <> 'Foto ilegível' then raise exception 'reject kept'; end if; checks := checks + 1;

    -- Vídeo em arquivo: só na própria pasta; pendente até o admin aprovar; aparece no feed com storage_path.
    begin perform public.submit_feed_video_file(pro2::text || '/videoaaaa1.mp4', 'Treino curto', null); raise exception 'foreign folder';
    exception when invalid_parameter_value then checks := checks + 1; end;
    select * into v from public.submit_feed_video_file(pro::text || '/videoaaaa1.mp4', 'Treino curto', 'Aquecimento');
    if v.status <> 'pending' or v.youtube_id is not null then raise exception 'video pending'; end if; checks := checks + 1;
    if wellness_private.feed_file_visible(v.storage_path) then raise exception 'pending visible'; end if; checks := checks + 1;
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role','authenticated','is_anonymous',false)::text, true);
    if (select storage_path from public.list_feed_videos_for_review('pending', 1) where video_id = v.id) is null then raise exception 'review path'; end if; checks := checks + 1;
    perform public.review_feed_video(v.id, 'approved', 'ok');
    perform set_config('request.jwt.claims', json_build_object('sub', al, 'role','authenticated','is_anonymous',false)::text, true);
    if not wellness_private.feed_file_visible(v.storage_path) then raise exception 'approved not visible'; end if; checks := checks + 1;
    if (select storage_path from public.student_video_feed(null, null, 1) where video_id = v.id) is null then raise exception 'feed path'; end if; checks := checks + 1;
    begin perform public.submit_feed_video_file(al::text || '/videoaaaa2.mp4', 'Aluno', null); raise exception 'student uploaded';
    exception when insufficient_privilege then checks := checks + 1; end;
    reset role;
    if checks <> 26 then raise exception 'unexpected check count %', checks; end if;
    raise sqlstate 'W3690' using message = '26 registration/photo/video checks passed; rolling back fixtures';
  exception when sqlstate 'W3690' then null;
  end;
end $test$;

-- SQL 66: número sem UF repetida; aprovação substitui o registro do pedido; admin vê os registros.
do $test$
declare adm uuid := gen_random_uuid(); pro uuid := gen_random_uuid(); r1 uuid; checks integer := 0;
begin
  begin
    insert into auth.users(id, raw_user_meta_data) values (adm,'{"full_name":"Admin"}'),(pro,'{"full_name":"Paula"}');
    update public.profiles set role = 'admin' where id = adm;
    update public.profiles set role = 'profissional', approved = true where id = pro;
    insert into public.professional_applications(applicant_id, applicant_name, specialty, credential, status, reviewed_at, review_reason)
     values (pro, 'Paula', 'educacao_fisica', 'CREF antigo 111111-G/SP', 'approved', now(), 'ok');
    set local role authenticated;
    perform set_config('wellness.applying', 'on', true); -- alterações de parceiro tratadas como já aprovadas (SQL 68)
    perform set_config('request.jwt.claims', json_build_object('sub', pro, 'role','authenticated','is_anonymous',false)::text, true);
    r1 := public.save_my_registration(null, 'cref', '456456g/sp', null, null, null, null);
    if (select number || '/' || uf from public.my_registrations() where id = r1) <> '456456G/SP' then raise exception 'normalize'; end if; checks := checks + 1;
    begin perform public.save_my_registration(null, 'arte_marcial', 'CBJJ', null, 'CBJJ', 'Jiu-jitsu', 'Faixa preta'); raise exception 'number without digits';
    exception when invalid_parameter_value then checks := checks + 1; end;
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role','authenticated','is_anonymous',false)::text, true);
    if (select label from public.admin_user_registrations(array[pro]) where id = r1) <> 'CREF 456456G/SP' then raise exception 'admin label'; end if; checks := checks + 1;
    perform public.admin_review_registration(r1, true, 'Conferido');
    reset role;
    if (select credential from public.professional_applications where applicant_id = pro) <> 'CREF 456456G/SP' then raise exception 'credential not replaced'; end if; checks := checks + 1;
    if checks <> 4 then raise exception 'unexpected check count %', checks; end if;
    raise sqlstate 'W3690' using message = '4 admin registration checks passed; rolling back fixtures';
  exception when sqlstate 'W3690' then null;
  end;
end $test$;

-- SQL 67: excluir registro aprovado vira pedido; admin confirma e o registro do pedido de parceiro é atualizado.
do $test$
declare adm uuid := gen_random_uuid(); pro uuid := gen_random_uuid(); r1 uuid; checks integer := 0;
begin
  begin
    insert into auth.users(id, raw_user_meta_data) values (adm,'{"full_name":"Admin"}'),(pro,'{"full_name":"Paula"}');
    update public.profiles set role = 'admin' where id = adm;
    update public.profiles set role = 'profissional', approved = true where id = pro;
    insert into public.professional_applications(applicant_id, applicant_name, specialty, credential, status, reviewed_at, review_reason)
     values (pro, 'Paula', 'educacao_fisica', 'CREF antigo 222222-G/SP', 'approved', now(), 'ok');
    set local role authenticated;
    perform set_config('wellness.applying', 'on', true); -- alterações de parceiro tratadas como já aprovadas (SQL 68)
    perform set_config('request.jwt.claims', json_build_object('sub', pro, 'role','authenticated','is_anonymous',false)::text, true);
    r1 := public.save_my_registration(null, 'cref', '777777-G', 'SP', null, null, null);
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role','authenticated','is_anonymous',false)::text, true);
    perform public.admin_review_registration(r1, true, 'Conferido');
    perform set_config('request.jwt.claims', json_build_object('sub', pro, 'role','authenticated','is_anonymous',false)::text, true);
    perform public.delete_my_registration(r1);
    if (select status from public.my_registrations() where id = r1) <> 'exclusao' then raise exception 'not a request'; end if; checks := checks + 1;
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role','authenticated','is_anonymous',false)::text, true);
    if (select action from public.admin_list_registrations() where id = r1) <> 'exclusao' then raise exception 'admin action'; end if; checks := checks + 1;
    if (public.menu_badges()->>'verificacoes')::int < 1 then raise exception 'badge'; end if; checks := checks + 1;
    perform public.admin_review_registration(r1, true, 'Exclusão confirmada');
    reset role;
    if exists (select 1 from public.professional_registrations where id = r1) then raise exception 'not deleted'; end if; checks := checks + 1;
    if (select credential from public.professional_applications where applicant_id = pro) not like 'Excluído pelo parceiro%' then raise exception 'credential kept'; end if; checks := checks + 1;
    if checks <> 5 then raise exception 'unexpected check count %', checks; end if;
    raise sqlstate 'W3690' using message = '5 deletion checks passed; rolling back fixtures';
  exception when sqlstate 'W3690' then null;
  end;
end $test$;

-- SQL 68: parceiro altera dados → pedido conferido na hora; vale o dado antigo até o admin aprovar. Aluno altera direto.
do $test$
declare adm uuid := gen_random_uuid(); pro uuid := gen_random_uuid(); al uuid := gen_random_uuid(); rid uuid; checks integer := 0;
begin
  begin
    insert into auth.users(id, raw_user_meta_data) values (adm,'{"full_name":"Admin"}'),(pro,'{"full_name":"Paula Souza"}'),(al,'{"full_name":"Ana Lima"}');
    update public.profiles set role = 'admin' where id = adm;
    update public.profiles set role = 'profissional', approved = true where id = pro;
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', al, 'role','authenticated','is_anonymous',false)::text, true);
    perform public.set_my_location('SP', 'Campinas', null, null, null); checks := checks + 1;
    perform set_config('request.jwt.claims', json_build_object('sub', pro, 'role','authenticated','is_anonymous',false)::text, true);
    begin perform public.set_my_location('SP', 'Louveira', null, null, null); raise exception 'partner changed directly';
    exception when insufficient_privilege then checks := checks + 1; end;
    begin update public.profiles set display_name = 'Outra Pessoa' where id = pro; raise exception 'partner renamed directly';
    exception when insufficient_privilege then checks := checks + 1; end;
    begin perform public.request_data_change('regiao', '{"uf":"XX","city":"Louveira"}'); raise exception 'invalid accepted';
    exception when invalid_parameter_value then checks := checks + 1; end;
    rid := public.request_data_change('regiao', '{"uf":"SP","city":"Louveira","neighborhood":"Centro"}');
    perform public.request_data_change('nome', '{"name":"Paula Souza Lima"}');
    if exists (select 1 from public.account_locations where user_id = pro) then raise exception 'applied before approval'; end if; checks := checks + 1;
    if (select count(*) from public.my_data_requests() where status = 'pendente') <> 2 then raise exception 'my requests'; end if; checks := checks + 1;
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role','authenticated','is_anonymous',false)::text, true);
    if (public.menu_badges()->>'verificacoes')::int < 2 then raise exception 'badge'; end if; checks := checks + 1;
    if public.admin_decide_data_request(rid, true, 'Conferido') <> 'aprovado' then raise exception 'approve'; end if;
    perform public.admin_decide_data_request((select id from public.admin_list_data_requests() where user_id = pro and field = 'nome'), false, 'Nome não confere');
    if auth.uid() <> adm then raise exception 'claims not restored'; end if; checks := checks + 1;
    reset role;
    if (select city from public.account_locations where user_id = pro) <> 'Louveira' then raise exception 'not applied'; end if; checks := checks + 1;
    if (select display_name from public.profiles where id = pro) <> 'Paula Souza' then raise exception 'rejected applied'; end if; checks := checks + 1;
    if checks <> 10 then raise exception 'unexpected check count %', checks; end if;
    raise sqlstate 'W3690' using message = '10 data change checks passed; rolling back fixtures';
  exception when sqlstate 'W3690' then null;
  end;
end $test$;
