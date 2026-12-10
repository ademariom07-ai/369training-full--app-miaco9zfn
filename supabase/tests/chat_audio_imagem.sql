-- SQL 70: áudio e imagem no chat. Tudo é desfeito no final.
do $test$
declare pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid(); st uuid := gen_random_uuid();
 th uuid; m bigint; n integer; checks integer := 0; r record; path text;
begin
  begin
    insert into auth.users(id, raw_user_meta_data) values (pa,'{"full_name":"Ana Personal"}'),(pb,'{"full_name":"Beto Personal"}'),(st,'{"full_name":"Sara Aluna"}');
    update public.profiles set role='profissional', approved=true where id in (pa,pb);
    insert into public.student_professional_links(student_id, professional_id, state, accepted_at) values (st, pa, 'active', now());
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', pa, 'role','authenticated','is_anonymous',false)::text, true);
    th := public.open_chat(st);
    path := th::text || '/' || pa::text || '/' || repeat('ab', 12) || '.webm';
    -- Quem participa envia na própria pasta; outro profissional não.
    if not wellness_private.chat_media_can(path, true) then raise exception 'pro cannot upload'; end if; checks := checks + 1;
    if wellness_private.chat_media_can(th::text || '/' || st::text || '/' || repeat('ab', 12) || '.webm', true) then raise exception 'upload in other folder'; end if; checks := checks + 1;
    m := public.send_chat_attachment(th, path, 'audio', 75, null);
    begin perform public.send_chat_attachment(th, path, 'audio', 75, null); raise exception 'same file twice';
    exception when unique_violation then checks := checks + 1; end;
    begin perform public.send_chat_attachment(th, th::text || '/' || pa::text || '/' || repeat('cd', 12) || '.png', 'audio', 10, null); raise exception 'kind mismatch';
    exception when invalid_parameter_value then checks := checks + 1; end;
    begin perform public.send_chat_attachment(th, th::text || '/' || pa::text || '/' || repeat('cd', 12) || '.webm', 'audio', 0, null); raise exception 'no seconds';
    exception when invalid_parameter_value then checks := checks + 1; end;
    perform public.send_chat_attachment(th, th::text || '/' || pa::text || '/' || repeat('ef', 12) || '.png', 'imagem', null, 'Seu gráfico da semana');
    -- A aluna lê o áudio e a imagem.
    perform set_config('request.jwt.claims', json_build_object('sub', st, 'role','authenticated','is_anonymous',false)::text, true);
    if not wellness_private.chat_media_can(path, false) then raise exception 'student cannot read'; end if; checks := checks + 1;
    select * into r from public.read_chat(th, 0) where message_id = m;
    if r.attachment_kind <> 'audio' or r.attachment_seconds <> 75 or r.body <> '🎤 Mensagem de voz (1:15)' or r.mine then raise exception 'audio message %', r; end if; checks := checks + 1;
    select count(*) into n from public.read_chat(th, 0) where attachment_kind = 'imagem' and body = 'Seu gráfico da semana'; if n <> 1 then raise exception 'image message'; end if; checks := checks + 1;
    -- Outro profissional não abre nem envia.
    perform set_config('request.jwt.claims', json_build_object('sub', pb, 'role','authenticated','is_anonymous',false)::text, true);
    if wellness_private.chat_media_can(path, false) then raise exception 'outsider reads'; end if; checks := checks + 1;
    begin perform public.send_chat_attachment(th, th::text || '/' || pb::text || '/' || repeat('ab', 12) || '.webm', 'audio', 5, null); raise exception 'outsider sent';
    exception when insufficient_privilege then checks := checks + 1; end;
    -- Vínculo encerrado: ninguém envia mais arquivo.
    reset role;
    update public.student_professional_links set state = 'revoked', revoked_at = now() where student_id = st and professional_id = pa;
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', pa, 'role','authenticated','is_anonymous',false)::text, true);
    if wellness_private.chat_media_can(th::text || '/' || pa::text || '/' || repeat('aa', 12) || '.webm', true) then raise exception 'closed upload'; end if; checks := checks + 1;
    reset role;
    if checks <> 11 then raise exception 'unexpected check count %', checks; end if;
    raise sqlstate 'W3690' using message = '11 chat media checks passed; rolling back fixtures';
  exception when sqlstate 'W3690' then null;
  end;
end $test$;
