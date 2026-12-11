-- SQL 77: planner do aluno (calendário do mês com os compromissos).
-- * Junta num calendário: os atendimentos marcados com o profissional, os dias de treino do plano publicado e os
--   compromissos que o próprio aluno cria (título, categoria, dia, horário, duração, repetição, observação).
-- * Cada dia mostra quantos compromissos faltam; marcar como feito (ou registrar o treino) diminui o número.
-- * Lembretes: o aluno escolhe 2 h, 1 h, 30 min, 15 min antes ou na hora (vários). Vão como notificação no celular
--   (push) e, com o app aberto, tocam o som escolhido. Os atendimentos já têm 24 h e 1 h; ele pode somar 2 h e 30 min.
-- * Só o dono vê e mexe nos próprios compromissos. Acesso só pelas funções abaixo.

create table if not exists public.planner_events (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles(id) on delete cascade,
 title text not null check (char_length(title) between 2 and 80),
 category text not null default 'pessoal' check (category in ('treino','consulta','alimentacao','saude','pessoal','outro')),
 day date not null,
 start_time time,
 duration_min smallint check (duration_min is null or duration_min between 5 and 720),
 notes text check (notes is null or char_length(notes) <= 300),
 repeat text not null default 'nao' check (repeat in ('nao','diario','semanal','mensal')),
 repeat_until date,
 reminders smallint[] not null default '{}' check (reminders <@ array[120,60,30,15,0]::smallint[]),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check (repeat_until is null or repeat_until >= day)
);
create index if not exists planner_events_user on public.planner_events(user_id, day);
-- Feito por dia (compromisso próprio ou atendimento). "ref" é o id do compromisso ou do atendimento.
create table if not exists public.planner_done (
 user_id uuid not null references public.profiles(id) on delete cascade,
 ref uuid not null,
 day date not null,
 created_at timestamptz not null default now(),
 primary key (user_id, ref, day)
);
-- Lembretes já enviados (para não repetir).
create table if not exists public.planner_sent (
 ref uuid not null,
 day date not null,
 lead smallint not null,
 sent_at timestamptz not null default now(),
 primary key (ref, day, lead)
);
create table if not exists public.planner_settings (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 appt_reminders smallint[] not null default '{}' check (appt_reminders <@ array[120,30]::smallint[]),
 sound text not null default 'sino' check (sound in ('sino','suave','alerta','nenhum')),
 updated_at timestamptz not null default now()
);
alter table public.planner_events enable row level security;
alter table public.planner_done enable row level security;
alter table public.planner_sent enable row level security;
alter table public.planner_settings enable row level security;
revoke all on public.planner_events, public.planner_done, public.planner_sent, public.planner_settings from public, anon, authenticated;
grant select, insert, update, delete on public.planner_events, public.planner_done, public.planner_sent, public.planner_settings to service_role;

alter table public.push_queue drop constraint if exists push_queue_kind_check;
alter table public.push_queue add constraint push_queue_kind_check
 check (kind in ('mensagem','treino_novo','conteudo','vinculo','verificacao','agua','lembrete_treino','teste','agenda','plano','crm','checkin','mensalidade','planner'));

-- Datas em que um compromisso acontece dentro de um período.
create or replace function wellness_private.planner_dates(e public.planner_events, p_from date, p_to date) returns setof date
 language sql stable set search_path = '' as $fn$
 select d::date from generate_series(greatest(e.day, p_from)::timestamp,
   least(case when e.repeat = 'nao' then e.day else coalesce(e.repeat_until, p_to) end, p_to)::timestamp, interval '1 day') d
  where e.repeat in ('nao','diario')
   or (e.repeat = 'semanal' and extract(dow from d) = extract(dow from e.day))
   or (e.repeat = 'mensal' and extract(day from d) = extract(day from e.day))
$fn$;
revoke all on function wellness_private.planner_dates(public.planner_events, date, date) from public, anon, authenticated;

-- Tudo do aluno num período (até 62 dias): compromissos, atendimentos e dias de treino.
create or replace function wellness_private.my_planner(p_from date, p_to date)
 returns table (ref uuid, source text, day date, start_time text, duration_min integer, title text, category text, notes text, done boolean,
  reminders smallint[], repeat text, repeat_until date, base_day date, detail text)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
 dows text[] := array['dom','seg','ter','qua','qui','sex','sab'];
begin
 if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then raise exception using errcode = '22023', message = 'Período inválido.'; end if;
 return query
 -- Compromissos do aluno.
 select e.id, 'compromisso'::text, d, to_char(e.start_time, 'HH24:MI'), e.duration_min::int, e.title, e.category, e.notes,
  exists (select 1 from public.planner_done x where x.user_id = actor and x.ref = e.id and x.day = d), e.reminders, e.repeat, e.repeat_until, e.day, null::text
  from public.planner_events e cross join lateral wellness_private.planner_dates(e, p_from, p_to) d
  where e.user_id = actor
 union all
 -- Atendimentos com o profissional (cancelados não entram).
 select a.id, 'atendimento', (a.starts_at at time zone 'America/Sao_Paulo')::date, to_char(a.starts_at at time zone 'America/Sao_Paulo', 'HH24:MI'),
  (extract(epoch from a.ends_at - a.starts_at) / 60)::int, a.service_name, 'consulta', a.note,
  a.status = 'concluido' or exists (select 1 from public.planner_done x where x.user_id = actor and x.ref = a.id),
  coalesce((select s.appt_reminders from public.planner_settings s where s.user_id = actor), '{}'::smallint[]), 'nao', null::date, null::date,
  coalesce(p.display_name, 'seu profissional') || '|' || a.status || '|' || a.mode
  from public.appointments a left join public.profiles p on p.id = a.professional_id
  where a.student_id = actor and a.status <> 'cancelado'
   and (a.starts_at at time zone 'America/Sao_Paulo')::date between p_from and p_to
 union all
 -- Dias de treino do plano publicado (feito = treino registrado no dia).
 select rp.id, 'treino', d::date, null::text, null::int, coalesce(nullif(dd->>'name', ''), 'Treino'), 'treino', null::text,
  exists (select 1 from public.routine_logs l where l.plan_id = rp.id and l.done_on = d::date), '{}'::smallint[], 'semanal', null::date, null::date, rp.title
  from public.routine_plans rp
  cross join lateral jsonb_array_elements(case when jsonb_typeof(rp.structure->'days') = 'array' then rp.structure->'days' else '[]' end) dd
  cross join lateral generate_series(greatest(p_from, coalesce(rp.published_at, rp.created_at)::date)::timestamp, p_to::timestamp, interval '1 day') d
  where rp.student_id = actor and rp.kind = 'treino' and rp.status = 'publicado' and dd->>'key' = dows[extract(dow from d)::int + 1]
 order by 3, 4 nulls first, 6;
end $fn$;
revoke all on function wellness_private.my_planner(date, date) from public, anon, authenticated;

create or replace function wellness_private.save_planner_event(p_id uuid, p_title text, p_category text, p_day date, p_time text, p_duration integer, p_notes text,
 p_repeat text, p_repeat_until date, p_reminders integer[]) returns uuid
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); result uuid; t time; rem smallint[];
begin
 if char_length(btrim(coalesce(p_title, ''))) not between 2 and 80 then raise exception using errcode = '22023', message = 'Dê um nome de 2 a 80 letras.'; end if;
 if coalesce(p_category, '') not in ('treino','consulta','alimentacao','saude','pessoal','outro') then raise exception using errcode = '22023', message = 'Escolha a categoria.'; end if;
 if p_day is null or p_day < wellness_private.today_sp() - 366 or p_day > wellness_private.today_sp() + 730 then raise exception using errcode = '22023', message = 'Escolha um dia válido.'; end if;
 if nullif(btrim(coalesce(p_time, '')), '') is not null then
  if p_time !~ '^([01]\d|2[0-3]):[0-5]\d$' then raise exception using errcode = '22023', message = 'Horário inválido.'; end if;
  t := p_time::time;
 end if;
 if p_duration is not null and p_duration not between 5 and 720 then raise exception using errcode = '22023', message = 'Duração de 5 minutos a 12 horas.'; end if;
 if char_length(coalesce(p_notes, '')) > 300 then raise exception using errcode = '22023', message = 'Observação até 300 letras.'; end if;
 if coalesce(p_repeat, '') not in ('nao','diario','semanal','mensal') then raise exception using errcode = '22023', message = 'Repetição inválida.'; end if;
 if p_repeat_until is not null and (p_repeat_until < p_day or p_repeat_until > p_day + 730) then raise exception using errcode = '22023', message = 'A repetição termina depois do primeiro dia (até 2 anos).'; end if;
 rem := (select coalesce(array_agg(distinct r::smallint order by r::smallint desc), '{}') from unnest(coalesce(p_reminders, '{}')) r);
 if not (rem <@ array[120,60,30,15,0]::smallint[]) then raise exception using errcode = '22023', message = 'Lembretes: 2 h, 1 h, 30 min, 15 min ou na hora.'; end if;
 if cardinality(rem) > 0 and t is null then raise exception using errcode = '22023', message = 'Para ter lembrete, escolha o horário.'; end if;
 if p_id is null then
  if (select count(*) from public.planner_events e where e.user_id = actor) >= 500 then raise exception using errcode = '22023', message = 'Limite de 500 compromissos. Apague alguns antigos.'; end if;
  insert into public.planner_events (user_id, title, category, day, start_time, duration_min, notes, repeat, repeat_until, reminders)
   values (actor, btrim(p_title), p_category, p_day, t, p_duration, nullif(btrim(coalesce(p_notes, '')), ''), p_repeat, case when p_repeat = 'nao' then null else p_repeat_until end, rem)
   returning id into result;
 else
  update public.planner_events e set title = btrim(p_title), category = p_category, day = p_day, start_time = t, duration_min = p_duration,
   notes = nullif(btrim(coalesce(p_notes, '')), ''), repeat = p_repeat, repeat_until = case when p_repeat = 'nao' then null else p_repeat_until end, reminders = rem, updated_at = now()
   where e.id = p_id and e.user_id = actor returning e.id into result;
  if result is null then raise exception using errcode = '42501', message = 'Compromisso indisponível.'; end if;
  -- Mudou o horário: os lembretes podem tocar de novo.
  delete from public.planner_sent s where s.ref = result;
 end if;
 return result;
end $fn$;
revoke all on function wellness_private.save_planner_event(uuid, text, text, date, text, integer, text, text, date, integer[]) from public, anon, authenticated;

create or replace function wellness_private.delete_planner_event(p_id uuid) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 delete from public.planner_events where id = p_id and user_id = actor;
 if not found then raise exception using errcode = '42501', message = 'Compromisso indisponível.'; end if;
 delete from public.planner_done where user_id = actor and ref = p_id;
 delete from public.planner_sent where ref = p_id;
end $fn$;
revoke all on function wellness_private.delete_planner_event(uuid) from public, anon, authenticated;

-- Marca/desmarca feito (compromisso do aluno ou atendimento dele).
create or replace function wellness_private.set_planner_done(p_ref uuid, p_day date, p_done boolean) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 if not exists (select 1 from public.planner_events e where e.id = p_ref and e.user_id = actor)
  and not exists (select 1 from public.appointments a where a.id = p_ref and a.student_id = actor) then
  raise exception using errcode = '42501', message = 'Compromisso indisponível.'; end if;
 if p_day is null then raise exception using errcode = '22023', message = 'Dia inválido.'; end if;
 if p_done then insert into public.planner_done (user_id, ref, day) values (actor, p_ref, p_day) on conflict do nothing;
 else delete from public.planner_done where user_id = actor and ref = p_ref and day = p_day; end if;
end $fn$;
revoke all on function wellness_private.set_planner_done(uuid, date, boolean) from public, anon, authenticated;

create or replace function wellness_private.my_planner_settings() returns table (appt_reminders smallint[], sound text)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 return query select coalesce(s.appt_reminders, '{}'::smallint[]), coalesce(s.sound, 'sino') from (select 1) x left join public.planner_settings s on s.user_id = actor;
end $fn$;
revoke all on function wellness_private.my_planner_settings() from public, anon, authenticated;
create or replace function wellness_private.save_planner_settings(p_appt integer[], p_sound text) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); rem smallint[] := (select coalesce(array_agg(distinct r::smallint order by r::smallint desc), '{}') from unnest(coalesce(p_appt, '{}')) r);
begin
 if not (rem <@ array[120,30]::smallint[]) then raise exception using errcode = '22023', message = 'Lembretes extras dos atendimentos: 2 h ou 30 min.'; end if;
 if coalesce(p_sound, '') not in ('sino','suave','alerta','nenhum') then raise exception using errcode = '22023', message = 'Escolha o som.'; end if;
 insert into public.planner_settings (user_id, appt_reminders, sound) values (actor, rem, p_sound)
  on conflict (user_id) do update set appt_reminders = excluded.appt_reminders, sound = excluded.sound, updated_at = now();
end $fn$;
revoke all on function wellness_private.save_planner_settings(integer[], text) from public, anon, authenticated;

-- Lembretes (a cada 5 minutos): coloca na fila do push o que vence agora (até 10 min de atraso, nunca depois do início).
create or replace function wellness_private.planner_reminders() returns integer
 language plpgsql security definer set search_path = '' as $fn$
declare x record; n integer := 0; today date := wellness_private.today_sp(); quando text;
begin
 for x in
  select e.id as ref, e.user_id, d as day, e.title, lv, ((d + e.start_time) at time zone 'America/Sao_Paulo') as starts
   from public.planner_events e cross join lateral wellness_private.planner_dates(e, today, today + 1) d cross join lateral unnest(e.reminders) lv
   where e.start_time is not null and cardinality(e.reminders) > 0
  union all
  select a.id, a.student_id, (a.starts_at at time zone 'America/Sao_Paulo')::date, a.service_name, lv, a.starts_at
   from public.appointments a join public.planner_settings s on s.user_id = a.student_id cross join lateral unnest(s.appt_reminders) lv
   where a.status in ('aguardando_sinal','confirmado') and a.starts_at > now() and a.starts_at < now() + interval '3 hours'
 loop
  continue when not (now() >= x.starts - make_interval(mins => x.lv) and now() < x.starts - make_interval(mins => x.lv) + interval '10 minutes' and now() <= x.starts);
  continue when exists (select 1 from public.planner_done dn where dn.user_id = x.user_id and dn.ref = x.ref and dn.day = x.day);
  insert into public.planner_sent (ref, day, lead) values (x.ref, x.day, x.lv) on conflict do nothing;
  continue when not found;
  quando := case x.lv when 0 then 'Agora' when 15 then 'Em 15 minutos' when 30 then 'Em 30 minutos' when 60 then 'Em 1 hora' else 'Em 2 horas' end;
  perform wellness_private.push_enqueue(x.user_id, 'planner', quando || ': ' || x.title,
   to_char(x.starts at time zone 'America/Sao_Paulo', 'HH24:MI') || ' · toque para ver o seu dia.', '/acesso?pl=' || x.ref || '&d=' || x.day || '&l=' || x.lv || '#agenda');
  n := n + 1;
 end loop;
 delete from public.planner_sent where sent_at < now() - interval '3 days';
 return n;
end $fn$;
revoke all on function wellness_private.planner_reminders() from public, anon, authenticated;

-- Wrappers públicos.
create or replace function public.my_planner(p_from date, p_to date)
 returns table (ref uuid, source text, day date, start_time text, duration_min integer, title text, category text, notes text, done boolean,
  reminders smallint[], repeat text, repeat_until date, base_day date, detail text)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.my_planner(p_from, p_to)$$;
create or replace function public.save_planner_event(p_id uuid, p_title text, p_category text, p_day date, p_time text, p_duration integer, p_notes text,
 p_repeat text, p_repeat_until date, p_reminders integer[]) returns uuid
 language sql security invoker set search_path = '' as $$select wellness_private.save_planner_event(p_id, p_title, p_category, p_day, p_time, p_duration, p_notes, p_repeat, p_repeat_until, p_reminders)$$;
create or replace function public.delete_planner_event(p_id uuid) returns void language sql security invoker set search_path = '' as $$select wellness_private.delete_planner_event(p_id)$$;
create or replace function public.set_planner_done(p_ref uuid, p_day date, p_done boolean) returns void
 language sql security invoker set search_path = '' as $$select wellness_private.set_planner_done(p_ref, p_day, p_done)$$;
create or replace function public.my_planner_settings() returns table (appt_reminders smallint[], sound text)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.my_planner_settings()$$;
create or replace function public.save_planner_settings(p_appt integer[], p_sound text) returns void
 language sql security invoker set search_path = '' as $$select wellness_private.save_planner_settings(p_appt, p_sound)$$;
revoke all on function public.my_planner(date, date), public.save_planner_event(uuid, text, text, date, text, integer, text, text, date, integer[]), public.delete_planner_event(uuid),
 public.set_planner_done(uuid, date, boolean), public.my_planner_settings(), public.save_planner_settings(integer[], text) from public, anon, authenticated;
grant execute on function wellness_private.my_planner(date, date), wellness_private.save_planner_event(uuid, text, text, date, text, integer, text, text, date, integer[]),
 wellness_private.delete_planner_event(uuid), wellness_private.set_planner_done(uuid, date, boolean), wellness_private.my_planner_settings(), wellness_private.save_planner_settings(integer[], text),
 public.my_planner(date, date), public.save_planner_event(uuid, text, text, date, text, integer, text, text, date, integer[]), public.delete_planner_event(uuid),
 public.set_planner_done(uuid, date, boolean), public.my_planner_settings(), public.save_planner_settings(integer[], text) to authenticated;

-- Agenda (só no Supabase): a cada 5 minutos.
do $sched$
begin
 if exists (select 1 from pg_namespace where nspname = 'cron') then
  perform cron.schedule('wellness-planner-reminders', '*/5 * * * *', 'select wellness_private.planner_reminders()');
 end if;
end $sched$;

notify pgrst, 'reload schema';
