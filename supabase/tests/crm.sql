-- CRM: contatos sincronizados (vínculo e agenda), cadastro manual, listas inteligentes, registro de contato,
-- privacidade entre parceiros, recurso do plano, CRM do admin e aviso de retorno. Tudo é desfeito no final.
do $test$
declare pro uuid := gen_random_uuid(); pro2 uuid := gen_random_uuid(); a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); adm uuid := gen_random_uuid();
 r record; cid uuid; mid uuid; n integer; checks integer := 0;
begin
  begin
    insert into auth.users(id, email, raw_user_meta_data) values (pro,'p@x.com','{"full_name":"Paula"}'),(pro2,'q@x.com','{"full_name":"Quel"}'),(a1,'ana@x.com','{"full_name":"Ana"}'),(a2,'b@x.com','{"full_name":"Bia"}'),(adm,'adm@x.com','{"full_name":"Adm"}');
    update public.profiles set role = 'profissional', approved = true where id in (pro, pro2);
    update public.profiles set role = 'admin' where id = adm;
    insert into public.student_professional_links(student_id, professional_id, state, accepted_at, requested_at) values (a1, pro, 'active', now() - interval '20 days', now() - interval '20 days');
    update public.crm_contacts set created_at = created_at; -- nada ainda
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', pro, 'role','authenticated','is_anonymous',false)::text, true);
    -- Aluno vinculado entra sozinho, ativo; sem treino registrado há mais de 7 dias e sem avaliação: sumido e sem avaliação.
    select * into r from public.crm_list('todos', null) where student_id = a1;
    if r.status <> 'ativo' or r.origin <> 'vinculo' or not r.linked then raise exception 'sync %', r; end if; checks := checks + 1;
    cid := r.id;
    reset role;
    update public.crm_contacts set created_at = now() - interval '20 days' where id = cid;
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', pro, 'role','authenticated','is_anonymous',false)::text, true);
    if not exists (select 1 from public.crm_list('sumidos', null) where id = cid) or not exists (select 1 from public.crm_list('sem_avaliacao', null) where id = cid) then raise exception 'smart lists'; end if; checks := checks + 1;
    -- Contato manual com retorno hoje, aniversário daqui a 3 dias e vencimento.
    mid := public.crm_save(null, 'Carlos interessado', '+55 11 98765-4321', 'Carlos@X.com', 'novo', array['indicação','indicação',' '], '{"objetivo":"hipertrofia"}', 'nota privada',
      (((now() at time zone 'America/Sao_Paulo')::date + 3) - interval '30 years')::date, extract(day from now() at time zone 'America/Sao_Paulo')::int, now() - interval '5 minutes', 'Ligar sobre o pacote');
    select * into r from public.crm_list('todos', 'carlos') where id = mid;
    if r.email <> 'carlos@x.com' or r.tags <> array['indicação'] or not ('retornos' = any(r.lists)) or not ('aniversariantes' = any(r.lists)) or 'vencimentos' = any(r.lists) then raise exception 'manual %', r; end if; checks := checks + 1;
    begin perform public.crm_save(null, 'X', 'abc', null, 'novo', null, null, null, null, null, null, null); raise exception 'bad phone';
    exception when invalid_parameter_value then checks := checks + 1; end;
    -- Registrar WhatsApp: novo vira em contato; registrar retorno limpa a data.
    perform public.crm_log(mid, 'whatsapp', 'Mandei a proposta');
    perform public.crm_log(mid, 'retorno', '');
    select * into r from public.crm_list('todos', null) where id = mid;
    if r.status <> 'em_contato' or r.next_followup_at is not null or r.last_contact_at is null or not ('vencimentos' = any(r.lists)) then raise exception 'log %', r; end if; checks := checks + 1;
    if (select count(*) from public.crm_events(mid)) <> 2 then raise exception 'events'; end if; checks := checks + 1;
    -- Aluno do app não é apagado; manual é.
    begin perform public.crm_delete(cid); raise exception 'deleted linked';
    exception when invalid_parameter_value then checks := checks + 1; end;
    -- Outro parceiro não vê nem mexe nos contatos.
    perform set_config('request.jwt.claims', json_build_object('sub', pro2, 'role','authenticated','is_anonymous',false)::text, true);
    if exists (select 1 from public.crm_list('todos', null)) then raise exception 'leak'; end if; checks := checks + 1;
    begin perform public.crm_log(mid, 'nota', 'x'); raise exception 'other pro log';
    exception when invalid_parameter_value then checks := checks + 1; end;
    -- Aluno não usa o CRM de parceiro; tabelas fechadas.
    perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role','authenticated','is_anonymous',false)::text, true);
    begin perform public.crm_list('todos', null); raise exception 'student crm';
    exception when insufficient_privilege then checks := checks + 1; end;
    begin perform 1 from public.crm_contacts; raise exception 'table open';
    exception when insufficient_privilege then checks := checks + 1; end;
    reset role;
    -- Parceiro sem o recurso no plano (fim do teste, sem plano): bloqueado.
    update public.profiles set created_at = now() - interval '90 days' where id = pro2;
    update wellness_private.app_settings set value = '2020-01-01T00:00:00Z' where key = 'planos_lancamento';
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', pro2, 'role','authenticated','is_anonymous',false)::text, true);
    begin perform public.crm_list('todos', null); raise exception 'no feature';
    exception when insufficient_privilege then checks := checks + 1; end;
    -- Admin: segmentos e anotações.
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role','authenticated','is_anonymous',false)::text, true);
    if not exists (select 1 from public.admin_crm_list('sem_plano', null) where user_id = pro2) or exists (select 1 from public.admin_crm_list('alunos', null) where role <> 'aluno') then raise exception 'segments'; end if; checks := checks + 1;
    perform public.admin_crm_save(pro2, 'risco', array['sem plano'], 'Ligar para oferecer o básico', now() - interval '1 minute');
    select * into r from public.admin_crm_list('retornos', 'quel');
    if r.status <> 'risco' or r.notes <> 'Ligar para oferecer o básico' then raise exception 'admin save %', r; end if; checks := checks + 1;
    perform set_config('request.jwt.claims', json_build_object('sub', pro, 'role','authenticated','is_anonymous',false)::text, true);
    begin perform public.admin_crm_list('todos', null); raise exception 'pro admin';
    exception when insufficient_privilege then checks := checks + 1; end;
    reset role;
    -- Avisos de retorno (só uma vez).
    update public.crm_contacts set next_followup_at = now() - interval '1 minute', followup_notified_at = null where id = mid;
    insert into public.push_subscriptions(user_id, endpoint, p256dh, auth) values (pro, 'https://push.example/1', repeat('k',60), repeat('a',16)), (adm, 'https://push.example/2', repeat('k',60), repeat('a',16));
    n := wellness_private.crm_followup_reminders();
    if n <> 2 or wellness_private.crm_followup_reminders() <> 0 then raise exception 'reminders %', n; end if; checks := checks + 1;
    if (select count(*) from public.push_queue where kind = 'crm') <> 2 then raise exception 'push'; end if; checks := checks + 1;
    if checks <> 17 then raise exception 'unexpected check count %', checks; end if;
    raise sqlstate 'W3690' using message = '17 CRM checks passed; rolling back fixtures';
  exception when sqlstate 'W3690' then null;
  end;
end $test$;
