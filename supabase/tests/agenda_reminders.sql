-- Lembretes da agenda: 24h (só se marcado com antecedência) e 1h, para aluno e parceiro, uma vez só. Tudo é desfeito no final.
do $test$
declare pro uuid := gen_random_uuid(); a1 uuid := gen_random_uuid(); svc uuid; ap1 uuid; ap2 uuid; ap3 uuid; n integer; checks integer := 0;
begin
  begin
    insert into auth.users(id, raw_user_meta_data) values (pro,'{"full_name":"Paula"}'),(a1,'{"full_name":"Ana"}');
    update public.profiles set role = 'profissional', approved = true where id = pro;
    insert into public.push_subscriptions(user_id, endpoint, p256dh, auth) values
     (pro, 'https://push.example/'||pro, repeat('p', 60), repeat('a', 20)), (a1, 'https://push.example/'||a1, repeat('p', 60), repeat('a', 20));
    insert into public.pro_services(professional_id, name, duration_min, price_cents, deposit_percent) values (pro, 'Aula individual', 60, 10000, 0) returning id into svc;
    -- Marcado há 3 dias, para daqui a 20h → lembrete de 24h.
    insert into public.appointments(professional_id, student_id, service_id, service_name, mode, starts_at, ends_at, price_cents, deposit_percent, deposit_cents, status, origin, created_at)
     values (pro, a1, svc, 'Aula individual', 'presencial', now() + interval '20 hours', now() + interval '21 hours', 10000, 0, 0, 'confirmado', 'aluno', now() - interval '3 days') returning id into ap1;
    -- Marcado agora para daqui a 10h → sem lembrete de 24h (acabou de marcar).
    insert into public.appointments(professional_id, student_id, service_id, service_name, mode, starts_at, ends_at, price_cents, deposit_percent, deposit_cents, status, origin)
     values (pro, a1, svc, 'Aula individual', 'presencial', now() + interval '10 hours', now() + interval '11 hours', 10000, 0, 0, 'confirmado', 'aluno') returning id into ap2;
    -- Daqui a 50 min → lembrete de 1h.
    insert into public.appointments(professional_id, student_id, service_id, service_name, mode, starts_at, ends_at, price_cents, deposit_percent, deposit_cents, status, origin, created_at)
     values (pro, a1, svc, 'Aula individual', 'online', now() + interval '50 minutes', now() + interval '110 minutes', 10000, 0, 0, 'confirmado', 'profissional', now() - interval '2 days') returning id into ap3;
    n := wellness_private.agenda_reminders();
    if n <> 2 then raise exception 'count %', n; end if; checks := checks + 1;
    if (select count(*) from public.push_queue where kind = 'agenda' and url like '%' || ap1 || '%') <> 2 then raise exception '24h both'; end if; checks := checks + 1;
    if exists (select 1 from public.push_queue where url like '%' || ap2 || '%') then raise exception 'late 24h'; end if; checks := checks + 1;
    if (select body from public.push_queue where user_id = a1 and url like '%' || ap3 || '%') not like '%(online).' then raise exception '1h text'; end if; checks := checks + 1;
    -- Rodar de novo não repete.
    if wellness_private.agenda_reminders() <> 0 then raise exception 'repeat'; end if; checks := checks + 1;
    -- Cancelado não recebe.
    update public.appointments set status = 'cancelado', reminded_1h_at = null where id = ap3;
    delete from public.push_queue where url like '%' || ap3 || '%';
    perform wellness_private.agenda_reminders();
    if exists (select 1 from public.push_queue where url like '%' || ap3 || '%') then raise exception 'cancelled reminded'; end if; checks := checks + 1;
    if checks <> 6 then raise exception 'unexpected check count %', checks; end if;
    raise sqlstate 'W3690' using message = '6 reminder checks passed; rolling back fixtures';
  exception when sqlstate 'W3690' then null;
  end;
end $test$;
