-- Agenda do parceiro com serviços e agendamentos.
--  * Serviços do parceiro: nome, duração, valor, sinal (% do valor pago adiantado) e modalidade (presencial/online).
--  * Regras: quem pode agendar (público ou só meus alunos), antecedência mínima, prazo para cancelar sem perder o sinal
--    e como pagar o sinal (ex.: chave PIX). A 369 ainda não cobra nada: o parceiro confirma quando recebe o sinal.
--  * Dia da agenda: horários de 1 hora de 00:00 a 23:00. "Liberar dia" libera todos; o parceiro bloqueia os que não quer.
--  * Agendamentos: o aluno agenda nos horários livres (respeitando duração do serviço e antecedência); o parceiro (ou a Ísis,
--    a pedido dele) agenda os próprios alunos em qualquer horário sem conflito. Sinal > 0 → "aguardando sinal" até o parceiro confirmar.

-- Dias com horários de 00 a 23 (antes: 05 a 23).
do $c$
declare c record;
begin
 for c in select conname from pg_constraint where conrelid = 'public.professional_availability_days'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%available_hours%' and pg_get_constraintdef(oid) like '%cardinality%' and pg_get_constraintdef(oid) not like '%released%' loop
  execute format('alter table public.professional_availability_days drop constraint %I', c.conname);
 end loop;
 for c in select conname from pg_constraint where conrelid = 'public.push_queue'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%kind%' loop
  execute format('alter table public.push_queue drop constraint %I', c.conname);
 end loop;
end $c$;
alter table public.professional_availability_days add constraint professional_availability_hours_0_23
 check (cardinality(available_hours) <= 24 and available_hours <@ array[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23]::smallint[]);
alter table public.push_queue add constraint push_queue_kind_check
 check (kind in ('mensagem','treino_novo','conteudo','vinculo','verificacao','agua','lembrete_treino','teste','agenda'));

-- A função antiga de salvar o dia (com versão) passa a aceitar 00 a 23.
create or replace function wellness_private.save_professional_availability(p_day date,p_expected_version bigint,p_hours smallint[],p_released boolean)
returns setof public.professional_availability_days language plpgsql security definer set search_path='' as $fn$
declare actor uuid:=auth.uid();current_row public.professional_availability_days;hours smallint[];today date:=(now() at time zone 'America/Sao_Paulo')::date;
begin
 if actor is null or coalesce(auth.jwt()->>'is_anonymous','false')<>'false' then raise insufficient_privilege using message='Professional required';end if;
 perform 1 from public.profiles where id=actor and role='profissional' and approved for update;
 if not found then raise insufficient_privilege using message='Approved professional required';end if;
 if p_day is null or p_day<today or p_day>today+366 or p_expected_version is null or p_expected_version<0 or p_expected_version>=9007199254740991 or p_hours is null or p_released is null or cardinality(p_hours)>24
 or array_ndims(p_hours)>1 or array_position(p_hours,null) is not null or not p_hours <@ array[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23]::smallint[] then raise invalid_parameter_value using message='Invalid availability';end if;
 select coalesce(array_agg(distinct h order by h),'{}'::smallint[]) into hours from unnest(p_hours) h;
 if cardinality(hours)<>cardinality(p_hours) or p_released and cardinality(hours)=0 then raise invalid_parameter_value using message='Invalid hours';end if;
 select * into current_row from public.professional_availability_days where professional_id=actor and day=p_day for update;
 if found then
  if current_row.version<>p_expected_version then raise serialization_failure using message='Availability changed; refresh';end if;
  update public.professional_availability_days set available_hours=hours,released=p_released,version=version+1,updated_at=clock_timestamp() where professional_id=actor and day=p_day returning * into current_row;
 else
  if p_expected_version<>0 then raise serialization_failure using message='Availability changed; refresh';end if;
  insert into public.professional_availability_days(professional_id,day,available_hours,released) values(actor,p_day,hours,p_released) returning * into current_row;
 end if;
 return next current_row;
end $fn$;

create table public.pro_services (
 id uuid primary key default gen_random_uuid(),
 professional_id uuid not null references public.profiles(id) on delete cascade,
 name text not null check (char_length(name) between 3 and 80),
 description text check (description is null or char_length(description) <= 300),
 duration_min integer not null check (duration_min between 15 and 240 and duration_min % 15 = 0),
 price_cents integer not null check (price_cents between 0 and 10000000),
 deposit_percent integer not null default 0 check (deposit_percent between 0 and 100),
 mode text not null default 'presencial' check (mode in ('presencial','online','ambos')),
 active boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index pro_services_pro on public.pro_services(professional_id, active);
create table public.pro_agenda_settings (
 professional_id uuid primary key references public.profiles(id) on delete cascade,
 public_booking boolean not null default true,
 min_notice_hours integer not null default 2 check (min_notice_hours between 0 and 168),
 cancel_hours integer not null default 24 check (cancel_hours between 0 and 168),
 payment_info text check (payment_info is null or char_length(payment_info) <= 400),
 updated_at timestamptz not null default now()
);
create table public.appointments (
 id uuid primary key default gen_random_uuid(),
 professional_id uuid not null references public.profiles(id) on delete cascade,
 student_id uuid not null references public.profiles(id) on delete cascade,
 service_id uuid references public.pro_services(id) on delete set null,
 service_name text not null check (char_length(service_name) between 1 and 80),
 mode text not null check (mode in ('presencial','online','ambos')),
 starts_at timestamptz not null,
 ends_at timestamptz not null check (ends_at > starts_at),
 price_cents integer not null check (price_cents >= 0),
 deposit_percent integer not null check (deposit_percent between 0 and 100),
 deposit_cents integer not null check (deposit_cents >= 0),
 status text not null check (status in ('aguardando_sinal','confirmado','cancelado','concluido','faltou')),
 origin text not null check (origin in ('aluno','profissional','isis')),
 note text check (note is null or char_length(note) <= 300),
 cancel_reason text check (cancel_reason is null or char_length(cancel_reason) <= 300),
 cancelled_by uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index appointments_pro on public.appointments(professional_id, starts_at);
create index appointments_student on public.appointments(student_id, starts_at desc);
alter table public.pro_services enable row level security;
alter table public.pro_agenda_settings enable row level security;
alter table public.appointments enable row level security;
revoke all on public.pro_services, public.pro_agenda_settings, public.appointments from public, anon, authenticated;
grant select, insert, update, delete on public.pro_services, public.pro_agenda_settings, public.appointments to service_role;

-- Parceiro aprovado logado.
create or replace function wellness_private.require_partner() returns uuid
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 if not exists (select 1 from public.profiles p where p.id = actor and p.role = 'profissional' and p.approved) then
  raise exception using errcode = '42501', message = 'A agenda é para parceiros aprovados.'; end if;
 return actor;
end $fn$;
revoke all on function wellness_private.require_partner() from public, anon, authenticated;

-- Horários (de 00 a 23) em que o serviço cabe inteiro, num dia: liberados (se p_only_released), sem conflito, com antecedência.
create or replace function wellness_private.agenda_free_starts(p_pro uuid, p_day date, p_duration integer, p_only_released boolean, p_notice_hours integer)
 returns smallint[] language plpgsql stable security definer set search_path = '' as $fn$
declare a public.professional_availability_days; need integer := ceil(p_duration / 60.0); h integer; k integer; ok boolean; s timestamptz; v_out smallint[] := '{}';
begin
 select * into a from public.professional_availability_days x where x.professional_id = p_pro and x.day = p_day;
 if p_only_released and (a.professional_id is null or not a.released) then return v_out; end if;
 for h in 0..(24 - need) loop
  ok := true;
  if p_only_released then for k in 0..need - 1 loop if not ((h + k)::smallint = any(a.available_hours)) then ok := false; end if; end loop; end if;
  s := (p_day + make_time(h, 0, 0)) at time zone 'America/Sao_Paulo';
  if ok and s < now() + make_interval(hours => coalesce(p_notice_hours, 0)) then ok := false; end if;
  if ok and exists (select 1 from public.appointments x where x.professional_id = p_pro and x.status in ('aguardando_sinal','confirmado')
   and tstzrange(x.starts_at, x.ends_at) && tstzrange(s, s + make_interval(mins => p_duration))) then ok := false; end if;
  if ok then v_out := v_out || h::smallint; end if;
 end loop;
 return v_out;
end $fn$;
revoke all on function wellness_private.agenda_free_starts(uuid,date,integer,boolean,integer) from public, anon, authenticated;

-- PARCEIRO ----------------------------------------------------------------------------------------------------
create or replace function wellness_private.list_my_services()
 returns table (service_id uuid, name text, description text, duration_min integer, price_cents integer, deposit_percent integer, mode text, active boolean)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_partner();
begin
 return query select s.id, s.name, s.description, s.duration_min, s.price_cents, s.deposit_percent, s.mode, s.active from public.pro_services s
  where s.professional_id = actor order by s.active desc, s.created_at;
end $fn$;

create or replace function wellness_private.save_service(p_id uuid, p_name text, p_description text, p_duration integer, p_price_cents integer, p_deposit_percent integer, p_mode text, p_active boolean)
 returns uuid language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_partner(); result uuid; v_desc text := nullif(btrim(coalesce(p_description,'')), '');
begin
 if char_length(btrim(coalesce(p_name,''))) not between 3 and 80 or char_length(coalesce(v_desc,'')) > 300 or p_duration is null or p_duration not between 15 and 240 or p_duration % 15 <> 0
  or p_price_cents is null or p_price_cents not between 0 and 10000000 or p_deposit_percent is null or p_deposit_percent not between 0 and 100 or p_mode not in ('presencial','online','ambos') then
  raise exception using errcode = '22023', message = 'Serviço inválido: confira nome, duração (15 a 240 min, de 15 em 15), valor e sinal (0 a 100%).'; end if;
 if p_id is null then
  if (select count(*) from public.pro_services s where s.professional_id = actor and s.active) >= 20 then raise exception using errcode = '22023', message = 'Limite de 20 serviços ativos.'; end if;
  insert into public.pro_services (professional_id, name, description, duration_min, price_cents, deposit_percent, mode, active)
   values (actor, btrim(p_name), v_desc, p_duration, p_price_cents, p_deposit_percent, p_mode, coalesce(p_active, true)) returning id into result;
 else
  update public.pro_services set name = btrim(p_name), description = v_desc, duration_min = p_duration, price_cents = p_price_cents, deposit_percent = p_deposit_percent,
   mode = p_mode, active = coalesce(p_active, true), updated_at = now() where id = p_id and professional_id = actor returning id into result;
  if result is null then raise exception using errcode = '42501', message = 'Serviço indisponível.'; end if;
 end if;
 return result;
end $fn$;

create or replace function wellness_private.my_agenda_settings()
 returns table (public_booking boolean, min_notice_hours integer, cancel_hours integer, payment_info text)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_partner();
begin
 return query select coalesce(s.public_booking, true), coalesce(s.min_notice_hours, 2), coalesce(s.cancel_hours, 24), s.payment_info
  from (select 1) one left join public.pro_agenda_settings s on s.professional_id = actor;
end $fn$;

create or replace function wellness_private.save_agenda_settings(p_public boolean, p_min_notice integer, p_cancel_hours integer, p_payment_info text) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_partner(); v_info text := nullif(btrim(coalesce(p_payment_info,'')), '');
begin
 if p_public is null or p_min_notice is null or p_min_notice not between 0 and 168 or p_cancel_hours is null or p_cancel_hours not between 0 and 168 or char_length(coalesce(v_info,'')) > 400 then
  raise exception using errcode = '22023', message = 'Regras inválidas: antecedência e prazo de cancelamento de 0 a 168 horas.'; end if;
 insert into public.pro_agenda_settings (professional_id, public_booking, min_notice_hours, cancel_hours, payment_info) values (actor, p_public, p_min_notice, p_cancel_hours, v_info)
  on conflict (professional_id) do update set public_booking = excluded.public_booking, min_notice_hours = excluded.min_notice_hours,
   cancel_hours = excluded.cancel_hours, payment_info = excluded.payment_info, updated_at = now();
end $fn$;

-- Salva o dia: horários livres (00 a 23) e se está liberado para agendamento.
create or replace function wellness_private.save_agenda_day(p_day date, p_hours smallint[], p_released boolean) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_partner(); today date := (now() at time zone 'America/Sao_Paulo')::date; hours smallint[];
begin
 if p_day is null or p_day < today or p_day > today + 366 or p_hours is null or p_released is null or array_position(p_hours, null) is not null
  or not p_hours <@ array[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23]::smallint[] then
  raise exception using errcode = '22023', message = 'Dia inválido.'; end if;
 select coalesce(array_agg(distinct h order by h), '{}'::smallint[]) into hours from unnest(p_hours) h;
 insert into public.professional_availability_days (professional_id, day, available_hours, released) values (actor, p_day, hours, p_released and cardinality(hours) > 0)
  on conflict (professional_id, day) do update set available_hours = excluded.available_hours, released = excluded.released, version = public.professional_availability_days.version + 1, updated_at = clock_timestamp();
end $fn$;

create or replace function wellness_private.pro_agenda_days(p_from date, p_to date)
 returns table (day date, available_hours smallint[], released boolean)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_partner();
begin
 if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then raise exception using errcode = '22023', message = 'Período inválido.'; end if;
 return query select a.day, a.available_hours, a.released from public.professional_availability_days a where a.professional_id = actor and a.day between p_from and p_to order by a.day;
end $fn$;

create or replace function wellness_private.pro_appointments(p_from date, p_to date)
 returns table (appointment_id uuid, student_id uuid, student_name text, service_name text, mode text, starts_at timestamptz, ends_at timestamptz,
  price_cents integer, deposit_cents integer, status text, origin text, note text, cancel_reason text)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_partner();
begin
 if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then raise exception using errcode = '22023', message = 'Período inválido.'; end if;
 return query select x.id, x.student_id, p.display_name, x.service_name, x.mode, x.starts_at, x.ends_at, x.price_cents, x.deposit_cents, x.status, x.origin, x.note, x.cancel_reason
  from public.appointments x join public.profiles p on p.id = x.student_id
  where x.professional_id = actor and x.starts_at >= (p_from::timestamp at time zone 'America/Sao_Paulo') and x.starts_at < ((p_to + 1)::timestamp at time zone 'America/Sao_Paulo')
  order by x.starts_at;
end $fn$;

-- Grava o agendamento (uso interno): confere serviço, horário e conflito com trava por parceiro.
create or replace function wellness_private.create_appointment(p_pro uuid, p_student uuid, p_service uuid, p_day date, p_hour integer, p_note text, p_origin text, p_only_released boolean, p_notice integer)
 returns uuid language plpgsql security definer set search_path = '' as $fn$
declare s public.pro_services; starts timestamptz; dep integer; result uuid; st text; v_note text := nullif(btrim(coalesce(p_note,'')), '');
begin
 select * into s from public.pro_services x where x.id = p_service and x.professional_id = p_pro and x.active;
 if not found then raise exception using errcode = '22023', message = 'Serviço indisponível.'; end if;
 if p_day is null or p_hour is null or p_hour not between 0 and 23 or char_length(coalesce(v_note,'')) > 300 then raise exception using errcode = '22023', message = 'Horário inválido.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_pro::text, 369));
 if not (p_hour::smallint = any(wellness_private.agenda_free_starts(p_pro, p_day, s.duration_min, p_only_released, p_notice))) then
  raise exception using errcode = '40001', message = 'Este horário não está mais livre. Escolha outro.'; end if;
 starts := (p_day + make_time(p_hour, 0, 0)) at time zone 'America/Sao_Paulo';
 dep := round(s.price_cents * s.deposit_percent / 100.0)::int;
 st := case when dep > 0 and p_origin = 'aluno' then 'aguardando_sinal' else 'confirmado' end;
 insert into public.appointments (professional_id, student_id, service_id, service_name, mode, starts_at, ends_at, price_cents, deposit_percent, deposit_cents, status, origin, note)
  values (p_pro, p_student, s.id, s.name, s.mode, starts, starts + make_interval(mins => s.duration_min), s.price_cents, s.deposit_percent, dep, st, p_origin, v_note) returning id into result;
 return result;
end $fn$;
revoke all on function wellness_private.create_appointment(uuid,uuid,uuid,date,integer,text,text,boolean,integer) from public, anon, authenticated;

-- Parceiro (ou a Ísis, a pedido dele) agenda um aluno com vínculo ativo, em qualquer horário sem conflito.
create or replace function wellness_private.pro_book_appointment(p_student uuid, p_service uuid, p_day date, p_hour integer, p_note text, p_origin text) returns uuid
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_partner(); result uuid;
begin
 if coalesce(p_origin,'') not in ('profissional','isis') then raise exception using errcode = '22023', message = 'Dados inválidos.'; end if;
 if not exists (select 1 from public.student_professional_links k where k.student_id = p_student and k.professional_id = actor and k.state = 'active') then
  raise exception using errcode = '42501', message = 'Só é possível agendar alunos com vínculo ativo.'; end if;
 if p_day < (now() at time zone 'America/Sao_Paulo')::date then raise exception using errcode = '22023', message = 'Horário inválido.'; end if;
 result := wellness_private.create_appointment(actor, p_student, p_service, p_day, p_hour, p_note, p_origin, false, 0);
 perform wellness_private.push_enqueue(p_student, 'agenda', 'Novo agendamento', 'Seu profissional marcou um horário: ' || to_char(p_day, 'DD/MM') || ' às ' || lpad(p_hour::text, 2, '0') || 'h.', '/acesso#agenda');
 return result;
end $fn$;

-- Parceiro muda a situação: confirmar (recebeu o sinal), cancelar, concluído, faltou.
create or replace function wellness_private.pro_set_appointment(p_id uuid, p_status text, p_reason text) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_partner(); x public.appointments; v_reason text := nullif(btrim(coalesce(p_reason,'')), '');
begin
 select * into x from public.appointments a where a.id = p_id and a.professional_id = actor for update;
 if not found then raise exception using errcode = '42501', message = 'Agendamento indisponível.'; end if;
 if char_length(coalesce(v_reason,'')) > 300 or not (
  (x.status = 'aguardando_sinal' and p_status in ('confirmado','cancelado')) or
  (x.status = 'confirmado' and (p_status = 'cancelado' or (p_status in ('concluido','faltou') and x.starts_at <= now())))) then
  raise exception using errcode = '22023', message = 'Mudança não permitida para este agendamento.'; end if;
 update public.appointments set status = p_status, updated_at = now(),
  cancel_reason = case when p_status = 'cancelado' then v_reason else cancel_reason end, cancelled_by = case when p_status = 'cancelado' then actor else cancelled_by end
  where id = p_id;
 if p_status in ('confirmado','cancelado') then
  perform wellness_private.push_enqueue(x.student_id, 'agenda', case when p_status = 'confirmado' then 'Agendamento confirmado' else 'Agendamento cancelado' end,
   x.service_name || ' em ' || to_char(x.starts_at at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24"h"') || case when p_status = 'cancelado' and v_reason is not null then '. ' || v_reason else '.' end, '/acesso#agenda');
 end if;
end $fn$;

-- ALUNO / PÚBLICO ---------------------------------------------------------------------------------------------
-- Pode agendar com este parceiro? (aluno logado; se o parceiro limitou, só alunos com vínculo ativo)
create or replace function wellness_private.can_book_with(p_actor uuid, p_pro uuid) returns boolean
 language sql stable security definer set search_path = '' as $fn$
 select exists (select 1 from public.profiles a where a.id = p_actor and a.role = 'aluno')
  and exists (select 1 from public.profiles p where p.id = p_pro and p.role = 'profissional' and p.approved)
  and (coalesce((select s.public_booking from public.pro_agenda_settings s where s.professional_id = p_pro), true)
   or exists (select 1 from public.student_professional_links k where k.student_id = p_actor and k.professional_id = p_pro and k.state = 'active'))
$fn$;
revoke all on function wellness_private.can_book_with(uuid,uuid) from public, anon, authenticated;

create or replace function wellness_private.bookable_services(p_pro uuid)
 returns table (service_id uuid, name text, description text, duration_min integer, price_cents integer, deposit_percent integer, mode text,
  can_book boolean, min_notice_hours integer, cancel_hours integer, payment_info text)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); ok boolean := wellness_private.can_book_with(actor, p_pro); cfg public.pro_agenda_settings;
begin
 select * into cfg from public.pro_agenda_settings s where s.professional_id = p_pro;
 return query select s.id, s.name, s.description, s.duration_min, s.price_cents, s.deposit_percent, s.mode, ok,
  coalesce(cfg.min_notice_hours, 2), coalesce(cfg.cancel_hours, 24), case when ok then cfg.payment_info end
  from public.pro_services s join public.profiles p on p.id = s.professional_id and p.role = 'profissional' and p.approved
  where s.professional_id = p_pro and s.active order by s.price_cents, s.name;
end $fn$;

-- Horários livres para o serviço nos próximos 14 dias a partir de p_from.
create or replace function wellness_private.bookable_slots(p_pro uuid, p_service uuid, p_from date)
 returns table (day date, hours smallint[])
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); s public.pro_services; notice integer; d date; today date := (now() at time zone 'America/Sao_Paulo')::date; hs smallint[];
begin
 if not wellness_private.can_book_with(actor, p_pro) then raise exception using errcode = '42501', message = 'Este profissional agenda só os próprios alunos.'; end if;
 select * into s from public.pro_services x where x.id = p_service and x.professional_id = p_pro and x.active;
 if not found then raise exception using errcode = '22023', message = 'Serviço indisponível.'; end if;
 if p_from is null or p_from < today or p_from > today + 366 then raise exception using errcode = '22023', message = 'Período inválido.'; end if;
 notice := coalesce((select c.min_notice_hours from public.pro_agenda_settings c where c.professional_id = p_pro), 2);
 for d in select g::date from generate_series(p_from, p_from + 13, interval '1 day') g loop
  hs := wellness_private.agenda_free_starts(p_pro, d, s.duration_min, true, notice);
  if cardinality(hs) > 0 then day := d; hours := hs; return next; end if;
 end loop;
end $fn$;

create or replace function wellness_private.book_appointment(p_pro uuid, p_service uuid, p_day date, p_hour integer, p_note text)
 returns table (appointment_id uuid, status text, deposit_cents integer)
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); v_id uuid; x public.appointments;
begin
 if not wellness_private.can_book_with(actor, p_pro) then raise exception using errcode = '42501', message = 'Este profissional agenda só os próprios alunos.'; end if;
 if (select count(*) from public.appointments a where a.student_id = actor and a.status in ('aguardando_sinal','confirmado') and a.starts_at > now()) >= 10 then
  raise exception using errcode = '22023', message = 'Você já tem 10 agendamentos em aberto.'; end if;
 v_id := wellness_private.create_appointment(p_pro, actor, p_service, p_day, p_hour, p_note, 'aluno', true,
  coalesce((select c.min_notice_hours from public.pro_agenda_settings c where c.professional_id = p_pro), 2));
 select * into x from public.appointments a where a.id = v_id;
 perform wellness_private.push_enqueue(p_pro, 'agenda', 'Novo agendamento', coalesce((select p.display_name from public.profiles p where p.id = actor), 'Aluno') || ': ' || x.service_name || ' em ' ||
  to_char(x.starts_at at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24"h"') || case when x.status = 'aguardando_sinal' then ' (aguardando sinal).' else '.' end, '/acesso#agenda');
 return query select x.id, x.status, x.deposit_cents;
end $fn$;

create or replace function wellness_private.my_appointments()
 returns table (appointment_id uuid, professional_id uuid, professional_name text, service_name text, mode text, starts_at timestamptz, ends_at timestamptz,
  price_cents integer, deposit_cents integer, status text, note text, cancel_reason text, cancel_hours integer, payment_info text)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 return query select x.id, x.professional_id, p.display_name, x.service_name, x.mode, x.starts_at, x.ends_at, x.price_cents, x.deposit_cents, x.status, x.note, x.cancel_reason,
  coalesce(c.cancel_hours, 24), c.payment_info
  from public.appointments x join public.profiles p on p.id = x.professional_id left join public.pro_agenda_settings c on c.professional_id = x.professional_id
  where x.student_id = actor and (x.starts_at > now() - interval '30 days')
  order by (x.starts_at < now()), case when x.starts_at >= now() then x.starts_at end, x.starts_at desc limit 40;
end $fn$;

create or replace function wellness_private.cancel_my_appointment(p_id uuid, p_reason text) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); x public.appointments; v_reason text := nullif(btrim(coalesce(p_reason,'')), '');
begin
 select * into x from public.appointments a where a.id = p_id and a.student_id = actor for update;
 if not found then raise exception using errcode = '42501', message = 'Agendamento indisponível.'; end if;
 if x.status not in ('aguardando_sinal','confirmado') or x.starts_at <= now() or char_length(coalesce(v_reason,'')) > 300 then
  raise exception using errcode = '22023', message = 'Este agendamento não pode mais ser cancelado.'; end if;
 update public.appointments set status = 'cancelado', cancel_reason = v_reason, cancelled_by = actor, updated_at = now() where id = p_id;
 perform wellness_private.push_enqueue(x.professional_id, 'agenda', 'Agendamento cancelado pelo aluno',
  x.service_name || ' em ' || to_char(x.starts_at at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24"h"') || coalesce('. ' || v_reason, '.'), '/acesso#agenda');
end $fn$;

-- Wrappers públicos ------------------------------------------------------------------------------------------
create or replace function public.list_my_services()
 returns table (service_id uuid, name text, description text, duration_min integer, price_cents integer, deposit_percent integer, mode text, active boolean)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.list_my_services()$$;
create or replace function public.save_service(p_id uuid, p_name text, p_description text, p_duration integer, p_price_cents integer, p_deposit_percent integer, p_mode text, p_active boolean)
 returns uuid language sql security invoker set search_path = '' as $$select wellness_private.save_service(p_id, p_name, p_description, p_duration, p_price_cents, p_deposit_percent, p_mode, p_active)$$;
create or replace function public.my_agenda_settings()
 returns table (public_booking boolean, min_notice_hours integer, cancel_hours integer, payment_info text)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.my_agenda_settings()$$;
create or replace function public.save_agenda_settings(p_public boolean, p_min_notice integer, p_cancel_hours integer, p_payment_info text) returns void
 language sql security invoker set search_path = '' as $$select wellness_private.save_agenda_settings(p_public, p_min_notice, p_cancel_hours, p_payment_info)$$;
create or replace function public.save_agenda_day(p_day date, p_hours smallint[], p_released boolean) returns void
 language sql security invoker set search_path = '' as $$select wellness_private.save_agenda_day(p_day, p_hours, p_released)$$;
create or replace function public.pro_agenda_days(p_from date, p_to date) returns table (day date, available_hours smallint[], released boolean)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.pro_agenda_days(p_from, p_to)$$;
create or replace function public.pro_appointments(p_from date, p_to date)
 returns table (appointment_id uuid, student_id uuid, student_name text, service_name text, mode text, starts_at timestamptz, ends_at timestamptz,
  price_cents integer, deposit_cents integer, status text, origin text, note text, cancel_reason text)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.pro_appointments(p_from, p_to)$$;
create or replace function public.pro_book_appointment(p_student uuid, p_service uuid, p_day date, p_hour integer, p_note text, p_origin text) returns uuid
 language sql security invoker set search_path = '' as $$select wellness_private.pro_book_appointment(p_student, p_service, p_day, p_hour, p_note, p_origin)$$;
create or replace function public.pro_set_appointment(p_id uuid, p_status text, p_reason text) returns void
 language sql security invoker set search_path = '' as $$select wellness_private.pro_set_appointment(p_id, p_status, p_reason)$$;
create or replace function public.bookable_services(p_pro uuid)
 returns table (service_id uuid, name text, description text, duration_min integer, price_cents integer, deposit_percent integer, mode text,
  can_book boolean, min_notice_hours integer, cancel_hours integer, payment_info text)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.bookable_services(p_pro)$$;
create or replace function public.bookable_slots(p_pro uuid, p_service uuid, p_from date) returns table (day date, hours smallint[])
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.bookable_slots(p_pro, p_service, p_from)$$;
create or replace function public.book_appointment(p_pro uuid, p_service uuid, p_day date, p_hour integer, p_note text)
 returns table (appointment_id uuid, status text, deposit_cents integer)
 language sql security invoker set search_path = '' as $$select * from wellness_private.book_appointment(p_pro, p_service, p_day, p_hour, p_note)$$;
create or replace function public.my_appointments()
 returns table (appointment_id uuid, professional_id uuid, professional_name text, service_name text, mode text, starts_at timestamptz, ends_at timestamptz,
  price_cents integer, deposit_cents integer, status text, note text, cancel_reason text, cancel_hours integer, payment_info text)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.my_appointments()$$;
create or replace function public.cancel_my_appointment(p_id uuid, p_reason text) returns void
 language sql security invoker set search_path = '' as $$select wellness_private.cancel_my_appointment(p_id, p_reason)$$;

revoke all on function
 wellness_private.list_my_services(), public.list_my_services(),
 wellness_private.save_service(uuid,text,text,integer,integer,integer,text,boolean), public.save_service(uuid,text,text,integer,integer,integer,text,boolean),
 wellness_private.my_agenda_settings(), public.my_agenda_settings(),
 wellness_private.save_agenda_settings(boolean,integer,integer,text), public.save_agenda_settings(boolean,integer,integer,text),
 wellness_private.save_agenda_day(date,smallint[],boolean), public.save_agenda_day(date,smallint[],boolean),
 wellness_private.pro_agenda_days(date,date), public.pro_agenda_days(date,date),
 wellness_private.pro_appointments(date,date), public.pro_appointments(date,date),
 wellness_private.pro_book_appointment(uuid,uuid,date,integer,text,text), public.pro_book_appointment(uuid,uuid,date,integer,text,text),
 wellness_private.pro_set_appointment(uuid,text,text), public.pro_set_appointment(uuid,text,text),
 wellness_private.bookable_services(uuid), public.bookable_services(uuid),
 wellness_private.bookable_slots(uuid,uuid,date), public.bookable_slots(uuid,uuid,date),
 wellness_private.book_appointment(uuid,uuid,date,integer,text), public.book_appointment(uuid,uuid,date,integer,text),
 wellness_private.my_appointments(), public.my_appointments(),
 wellness_private.cancel_my_appointment(uuid,text), public.cancel_my_appointment(uuid,text)
 from public, anon, authenticated;
grant execute on function
 wellness_private.list_my_services(), public.list_my_services(),
 wellness_private.save_service(uuid,text,text,integer,integer,integer,text,boolean), public.save_service(uuid,text,text,integer,integer,integer,text,boolean),
 wellness_private.my_agenda_settings(), public.my_agenda_settings(),
 wellness_private.save_agenda_settings(boolean,integer,integer,text), public.save_agenda_settings(boolean,integer,integer,text),
 wellness_private.save_agenda_day(date,smallint[],boolean), public.save_agenda_day(date,smallint[],boolean),
 wellness_private.pro_agenda_days(date,date), public.pro_agenda_days(date,date),
 wellness_private.pro_appointments(date,date), public.pro_appointments(date,date),
 wellness_private.pro_book_appointment(uuid,uuid,date,integer,text,text), public.pro_book_appointment(uuid,uuid,date,integer,text,text),
 wellness_private.pro_set_appointment(uuid,text,text), public.pro_set_appointment(uuid,text,text),
 wellness_private.bookable_services(uuid), public.bookable_services(uuid),
 wellness_private.bookable_slots(uuid,uuid,date), public.bookable_slots(uuid,uuid,date),
 wellness_private.book_appointment(uuid,uuid,date,integer,text), public.book_appointment(uuid,uuid,date,integer,text),
 wellness_private.my_appointments(), public.my_appointments(),
 wellness_private.cancel_my_appointment(uuid,text), public.cancel_my_appointment(uuid,text)
 to authenticated;

notify pgrst, 'reload schema';
