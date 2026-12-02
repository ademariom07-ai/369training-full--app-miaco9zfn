-- CRM (SQL 53).
--  * PARCEIRO: cada profissional tem o seu CRM, só dele (ninguém mais lê, nem o admin).
--     - Contatos entram sozinhos (alunos vinculados e quem agendou com ele) ou à mão (interessados de fora do app).
--     - Funil: novo → em contato → ativo → inativo. Etiquetas, observações privadas, dados da área (personal, nutrição,
--       fisioterapia, psicologia e artes marciais), aniversário, dia de vencimento da mensalidade e histórico de contatos.
--     - Retorno marcado com aviso no celular na hora certa (a cada 10 minutos o banco confere).
--     - Listas inteligentes, sem IA e sem custo: sumidos há 7 dias, retornos de hoje, aniversariantes e vencimentos da
--       semana, sem avaliação física há 30 dias, e por situação.
--     - Faz parte do recurso "crm" do plano (Admin › Planos e cotas).
--  * ADMIN: CRM de alunos e parceiros da plataforma (plano, teste acabando, sumidos, parceiros sem plano ou pendentes),
--    com situação, observações e retorno com aviso.

alter table public.push_queue drop constraint if exists push_queue_kind_check;
alter table public.push_queue add constraint push_queue_kind_check
 check (kind in ('mensagem','treino_novo','conteudo','vinculo','verificacao','agua','lembrete_treino','teste','agenda','plano','crm'));

create table if not exists public.crm_contacts (
 id uuid primary key default gen_random_uuid(),
 professional_id uuid not null references public.profiles(id) on delete cascade,
 student_id uuid references public.profiles(id) on delete cascade,
 name text not null check (char_length(btrim(name)) between 1 and 120),
 phone text check (phone is null or phone ~ '^\+?[0-9 ()-]{8,20}$'),
 email text check (email is null or (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
 status text not null default 'novo' check (status in ('novo','em_contato','ativo','inativo')),
 origin text not null default 'manual' check (origin in ('vinculo','agenda','manual')),
 tags text[] not null default '{}' check (cardinality(tags) <= 10),
 fields jsonb not null default '{}' check (jsonb_typeof(fields) = 'object' and pg_column_size(fields) <= 4000),
 notes text not null default '' check (char_length(notes) <= 4000),
 birthday date,
 due_day smallint check (due_day is null or due_day between 1 and 31),
 next_followup_at timestamptz,
 followup_note text not null default '' check (char_length(followup_note) <= 200),
 followup_notified_at timestamptz,
 last_contact_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create unique index if not exists crm_contacts_student on public.crm_contacts(professional_id, student_id) where student_id is not null;
create index if not exists crm_contacts_pro on public.crm_contacts(professional_id, updated_at desc);
create index if not exists crm_contacts_followup on public.crm_contacts(next_followup_at) where next_followup_at is not null;

create table if not exists public.crm_events (
 id uuid primary key default gen_random_uuid(),
 contact_id uuid not null references public.crm_contacts(id) on delete cascade,
 kind text not null check (kind in ('nota','whatsapp','ligacao','email','encontro','retorno')),
 note text not null default '' check (char_length(note) <= 1000),
 created_at timestamptz not null default now()
);
create index if not exists crm_events_contact on public.crm_events(contact_id, created_at desc);

create table if not exists public.crm_admin_notes (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 status text not null default 'novo' check (status in ('novo','em_contato','ativo','inativo','risco')),
 tags text[] not null default '{}' check (cardinality(tags) <= 10),
 notes text not null default '' check (char_length(notes) <= 4000),
 next_followup_at timestamptz,
 followup_notified_at timestamptz,
 updated_by uuid references public.profiles(id) on delete set null,
 updated_at timestamptz not null default now()
);
alter table public.crm_contacts enable row level security;
alter table public.crm_events enable row level security;
alter table public.crm_admin_notes enable row level security;
revoke all on public.crm_contacts, public.crm_events, public.crm_admin_notes from public, anon, authenticated;

-- Parceiro aprovado com o recurso no plano.
create or replace function wellness_private.require_feature(p_feature text) returns uuid
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_partner(); e record;
begin
 select * into e from wellness_private.effective_plan(actor);
 if e.source = 'admin' or exists (select 1 from public.plan_catalog c where c.audience = e.audience and c.tier = e.tier and p_feature = any(c.features)) then return actor; end if;
 raise exception using errcode = '42501', message = 'Este recurso faz parte de outros planos. Veja em "Meu plano".';
end $fn$;
revoke all on function wellness_private.require_feature(text) from public, anon, authenticated;

-- Traz para o CRM os alunos vinculados e quem agendou; ajusta a situação quando o vínculo começa ou termina.
create or replace function wellness_private.crm_sync(p_pro uuid) returns void
 language plpgsql security definer set search_path = '' as $fn$
begin
 insert into public.crm_contacts (professional_id, student_id, name, status, origin)
  select p_pro, l.student_id, coalesce(nullif(btrim(p.display_name), ''), 'Aluno'), case l.state when 'active' then 'ativo' else 'novo' end, 'vinculo'
  from public.student_professional_links l join public.profiles p on p.id = l.student_id
  where l.professional_id = p_pro and l.state in ('active','pending')
 on conflict (professional_id, student_id) where student_id is not null do nothing;
 insert into public.crm_contacts (professional_id, student_id, name, status, origin)
  select distinct on (a.student_id) p_pro, a.student_id, coalesce(nullif(btrim(p.display_name), ''), 'Aluno'), 'em_contato', 'agenda'
  from public.appointments a join public.profiles p on p.id = a.student_id
  where a.professional_id = p_pro and a.student_id <> p_pro
 on conflict (professional_id, student_id) where student_id is not null do nothing;
 update public.crm_contacts c set status = 'ativo', updated_at = now()
  where c.professional_id = p_pro and c.status in ('novo','em_contato')
   and exists (select 1 from public.student_professional_links l where l.student_id = c.student_id and l.professional_id = p_pro and l.state = 'active');
 update public.crm_contacts c set status = 'inativo', updated_at = now()
  where c.professional_id = p_pro and c.status = 'ativo' and c.origin = 'vinculo'
   and not exists (select 1 from public.student_professional_links l where l.student_id = c.student_id and l.professional_id = p_pro and l.state = 'active');
end $fn$;
revoke all on function wellness_private.crm_sync(uuid) from public, anon, authenticated;

-- Contatos com os dados calculados, já filtrados pela lista escolhida.
create or replace function wellness_private.crm_list(p_list text, p_query text)
 returns table (id uuid, student_id uuid, name text, phone text, email text, status text, origin text, tags text[], fields jsonb, notes text,
  birthday date, due_day smallint, next_followup_at timestamptz, followup_note text, last_contact_at timestamptz,
  last_activity date, last_assessment date, next_appointment timestamptz, linked boolean, lists text[], created_at timestamptz)
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_feature('crm'); q text := nullif(lower(btrim(coalesce(p_query, ''))), '');
 today date := (now() at time zone 'America/Sao_Paulo')::date; day_end timestamptz := ((now() at time zone 'America/Sao_Paulo')::date + 1)::timestamp at time zone 'America/Sao_Paulo';
begin
 perform wellness_private.crm_sync(actor);
 return query with base as (
  select c.*,
   (select max(s.done_on) from public.routine_sessions s where s.student_id = c.student_id) as act,
   (select max(b.measured_on) from public.body_assessments b where b.student_id = c.student_id) as assess,
   (select min(a.starts_at) from public.appointments a where a.professional_id = actor and a.student_id = c.student_id and a.starts_at > now() and a.status in ('aguardando_sinal','confirmado')) as nextap,
   exists (select 1 from public.student_professional_links l where l.student_id = c.student_id and l.professional_id = actor and l.state = 'active') as lk
  from public.crm_contacts c where c.professional_id = actor
 ), tagged as (
  select b.*, array_remove(array[
   case when b.lk and coalesce(b.act, (b.created_at at time zone 'America/Sao_Paulo')::date) < today - 7 then 'sumidos' end,
   case when b.next_followup_at is not null and b.next_followup_at < day_end then 'retornos' end,
   case when b.birthday is not null and ((make_date(extract(year from today)::int, extract(month from b.birthday)::int, least(extract(day from b.birthday)::int, 28)) - today) between 0 and 7
     or (make_date(extract(year from today)::int + 1, extract(month from b.birthday)::int, least(extract(day from b.birthday)::int, 28)) - today) between 0 and 7) then 'aniversariantes' end,
   case when b.due_day is not null and b.status in ('ativo','em_contato') and ((b.due_day - extract(day from today)::int + 31) % 31) between 0 and 7 then 'vencimentos' end,
   case when b.lk and (b.assess is null or b.assess < today - 30) then 'sem_avaliacao' end
  ], null) as lst
  from base b
 )
 select t.id, t.student_id, t.name, t.phone, t.email, t.status, t.origin, t.tags, t.fields, t.notes, t.birthday, t.due_day, t.next_followup_at, t.followup_note,
  t.last_contact_at, t.act, t.assess, t.nextap, t.lk, t.lst, t.created_at
 from tagged t
 where (coalesce(p_list, 'todos') = 'todos' or t.status = p_list or p_list = any(t.lst))
  and (q is null or lower(t.name) like '%' || q || '%' or lower(coalesce(t.email, '')) like '%' || q || '%' or coalesce(t.phone, '') like '%' || q || '%' or exists (select 1 from unnest(t.tags) g where lower(g) = q))
 order by (t.next_followup_at is null), t.next_followup_at, t.updated_at desc
 limit 300;
end $fn$;

create or replace function wellness_private.crm_save(p_id uuid, p_name text, p_phone text, p_email text, p_status text, p_tags text[], p_fields jsonb, p_notes text,
 p_birthday date, p_due_day integer, p_next_followup_at timestamptz, p_followup_note text) returns uuid
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_feature('crm'); result uuid; tg text[];
begin
 tg := (select coalesce(array_agg(distinct left(btrim(x), 30)), '{}') from unnest(coalesce(p_tags, '{}')) x where btrim(x) <> '');
 if btrim(coalesce(p_name, '')) = '' or char_length(btrim(p_name)) > 120 or p_status not in ('novo','em_contato','ativo','inativo') or cardinality(tg) > 10
  or (p_fields is not null and (jsonb_typeof(p_fields) <> 'object' or pg_column_size(p_fields) > 4000)) or char_length(coalesce(p_notes, '')) > 4000
  or (p_due_day is not null and p_due_day not between 1 and 31) or char_length(coalesce(p_followup_note, '')) > 200
  or (nullif(btrim(p_phone), '') is not null and btrim(p_phone) !~ '^\+?[0-9 ()-]{8,20}$')
  or (nullif(btrim(p_email), '') is not null and btrim(p_email) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
  raise exception using errcode = '22023', message = 'Confira os dados do contato.'; end if;
 if p_id is null then
  insert into public.crm_contacts (professional_id, name, phone, email, status, origin, tags, fields, notes, birthday, due_day, next_followup_at, followup_note)
   values (actor, btrim(p_name), nullif(btrim(p_phone), ''), nullif(lower(btrim(p_email)), ''), p_status, 'manual', tg, coalesce(p_fields, '{}'), coalesce(p_notes, ''),
    p_birthday, p_due_day, p_next_followup_at, coalesce(btrim(p_followup_note), '')) returning id into result;
  return result;
 end if;
 update public.crm_contacts c set name = btrim(p_name), phone = nullif(btrim(p_phone), ''), email = nullif(lower(btrim(p_email)), ''), status = p_status, tags = tg,
  fields = coalesce(p_fields, '{}'), notes = coalesce(p_notes, ''), birthday = p_birthday, due_day = p_due_day,
  followup_notified_at = case when c.next_followup_at is distinct from p_next_followup_at then null else c.followup_notified_at end,
  next_followup_at = p_next_followup_at, followup_note = coalesce(btrim(p_followup_note), ''), updated_at = now()
  where c.id = p_id and c.professional_id = actor returning c.id into result;
 if result is null then raise exception using errcode = '22023', message = 'Contato não encontrado.'; end if;
 return result;
end $fn$;

-- Só contatos cadastrados à mão são apagados; alunos do app ficam (marque como inativo).
create or replace function wellness_private.crm_delete(p_id uuid) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_feature('crm');
begin
 delete from public.crm_contacts c where c.id = p_id and c.professional_id = actor and c.student_id is null;
 if not found then raise exception using errcode = '22023', message = 'Só contatos cadastrados à mão podem ser apagados. Marque como inativo.'; end if;
end $fn$;

-- Registra um contato feito (WhatsApp, ligação, nota…). "Novo" passa a "em contato".
create or replace function wellness_private.crm_log(p_id uuid, p_kind text, p_note text) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_feature('crm');
begin
 if p_kind not in ('nota','whatsapp','ligacao','email','encontro','retorno') or char_length(coalesce(p_note, '')) > 1000 then raise exception using errcode = '22023', message = 'Confira o registro.'; end if;
 if not exists (select 1 from public.crm_contacts c where c.id = p_id and c.professional_id = actor) then raise exception using errcode = '22023', message = 'Contato não encontrado.'; end if;
 insert into public.crm_events (contact_id, kind, note) values (p_id, p_kind, btrim(coalesce(p_note, '')));
 update public.crm_contacts set last_contact_at = case when p_kind = 'nota' then last_contact_at else now() end,
  status = case when status = 'novo' and p_kind <> 'nota' then 'em_contato' else status end,
  next_followup_at = case when p_kind = 'retorno' then null else next_followup_at end, updated_at = now() where id = p_id;
end $fn$;

create or replace function wellness_private.crm_events(p_id uuid) returns table (id uuid, kind text, note text, created_at timestamptz)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_feature('crm');
begin
 return query select e.id, e.kind, e.note, e.created_at from public.crm_events e join public.crm_contacts c on c.id = e.contact_id
  where e.contact_id = p_id and c.professional_id = actor order by e.created_at desc limit 50;
end $fn$;

-- ADMIN: alunos e parceiros da plataforma.
create or replace function wellness_private.admin_crm_list(p_segment text, p_query text)
 returns table (user_id uuid, name text, email text, phone text, role text, approved boolean, tier text, source text, trial_ends_at timestamptz, valid_until timestamptz,
  created_at timestamptz, last_sign_in_at timestamptz, active_links integer, status text, tags text[], notes text, next_followup_at timestamptz)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin(); q text := nullif(lower(btrim(coalesce(p_query, ''))), '');
 day_end timestamptz := ((now() at time zone 'America/Sao_Paulo')::date + 1)::timestamp at time zone 'America/Sao_Paulo';
begin
 return query with people as (
  select p.id, p.display_name, to_jsonb(u)->>'email' as mail, (select ac.phone from public.account_contacts ac where ac.user_id = p.id) as tel, p.role, p.approved,
   p.created_at, (to_jsonb(u)->>'last_sign_in_at')::timestamptz as seen,
   (select count(*)::int from public.student_professional_links l where l.state = 'active' and (l.student_id = p.id or l.professional_id = p.id)) as links,
   n.status as st, n.tags as tg, n.notes as nt, n.next_followup_at as fu
  from public.profiles p join auth.users u on u.id = p.id left join public.crm_admin_notes n on n.user_id = p.id
  where p.role <> 'admin' and (q is null or lower(p.display_name) like '%' || q || '%' or lower(to_jsonb(u)->>'email') like '%' || q || '%')
 ), planned as (
  select x.*, e.tier as et, e.source as es, e.trial_ends_at as te, e.valid_until as ev from people x cross join lateral wellness_private.effective_plan(x.id) e
 )
 select y.id, y.display_name, y.mail, y.tel, y.role, y.approved, y.et, y.es, y.te, y.ev, y.created_at, y.seen, y.links, coalesce(y.st, 'novo'), coalesce(y.tg, '{}'::text[]), coalesce(y.nt, ''), y.fu
 from planned y
 where case coalesce(p_segment, 'todos')
  when 'todos' then true
  when 'alunos' then y.role = 'aluno'
  when 'parceiros' then y.role = 'profissional' and y.approved
  when 'pendentes' then y.role = 'profissional' and not y.approved
  when 'teste_acabando' then y.es = 'teste' and y.te < now() + interval '7 days'
  when 'sem_plano' then y.role = 'profissional' and y.approved and y.es = 'gratis'
  when 'assinantes' then y.es = 'assinatura'
  when 'sumidos' then coalesce(y.seen, y.created_at) < now() - interval '14 days'
  when 'retornos' then y.fu is not null and y.fu < day_end
  when 'risco' then y.st = 'risco'
  else false end
 order by (y.fu is null), y.fu, y.created_at desc
 limit 300;
end $fn$;

create or replace function wellness_private.admin_crm_save(p_user uuid, p_status text, p_tags text[], p_notes text, p_next_followup_at timestamptz) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin(); tg text[];
begin
 tg := (select coalesce(array_agg(distinct left(btrim(x), 30)), '{}') from unnest(coalesce(p_tags, '{}')) x where btrim(x) <> '');
 if p_status not in ('novo','em_contato','ativo','inativo','risco') or cardinality(tg) > 10 or char_length(coalesce(p_notes, '')) > 4000
  or not exists (select 1 from public.profiles p where p.id = p_user and p.role <> 'admin') then
  raise exception using errcode = '22023', message = 'Confira os dados.'; end if;
 insert into public.crm_admin_notes (user_id, status, tags, notes, next_followup_at, updated_by)
  values (p_user, p_status, tg, coalesce(p_notes, ''), p_next_followup_at, actor)
 on conflict (user_id) do update set status = excluded.status, tags = excluded.tags, notes = excluded.notes,
  followup_notified_at = case when public.crm_admin_notes.next_followup_at is distinct from excluded.next_followup_at then null else public.crm_admin_notes.followup_notified_at end,
  next_followup_at = excluded.next_followup_at, updated_by = actor, updated_at = now();
end $fn$;

-- Aviso no celular na hora do retorno (parceiro e admin). Roda a cada 10 minutos.
create or replace function wellness_private.crm_followup_reminders() returns integer
 language plpgsql security definer set search_path = '' as $fn$
declare x record; n integer := 0;
begin
 for x in select c.id, c.professional_id, c.name, c.followup_note from public.crm_contacts c
  where c.next_followup_at is not null and c.next_followup_at <= now() and c.next_followup_at > now() - interval '1 day' and c.followup_notified_at is null
  for update skip locked loop
  update public.crm_contacts set followup_notified_at = now() where id = x.id;
  perform wellness_private.push_enqueue(x.professional_id, 'crm', 'Retorno: ' || x.name, coalesce(nullif(x.followup_note, ''), 'Hora de falar com ' || x.name || '.'), '/acesso?crm=' || x.id || '#crm');
  n := n + 1;
 end loop;
 for x in select a.user_id, a.updated_by, p.display_name from public.crm_admin_notes a join public.profiles p on p.id = a.user_id
  where a.next_followup_at is not null and a.next_followup_at <= now() and a.next_followup_at > now() - interval '1 day' and a.followup_notified_at is null and a.updated_by is not null
  for update of a skip locked loop
  update public.crm_admin_notes set followup_notified_at = now() where user_id = x.user_id;
  perform wellness_private.push_enqueue(x.updated_by, 'crm', 'Retorno: ' || coalesce(x.display_name, 'conta'), 'Hora de falar com ' || coalesce(x.display_name, 'esta conta') || '.', '/acesso#crm-admin');
  n := n + 1;
 end loop;
 return n;
end $fn$;
revoke all on function wellness_private.crm_followup_reminders() from public, anon, authenticated;
do $sched$
begin
 if exists (select 1 from pg_namespace where nspname = 'cron') then
  perform cron.schedule('wellness-crm-followups', '*/10 * * * *', 'select wellness_private.crm_followup_reminders()');
 end if;
end $sched$;

-- Wrappers do app (invoker)
create or replace function public.crm_list(p_list text, p_query text)
 returns table (id uuid, student_id uuid, name text, phone text, email text, status text, origin text, tags text[], fields jsonb, notes text,
  birthday date, due_day smallint, next_followup_at timestamptz, followup_note text, last_contact_at timestamptz,
  last_activity date, last_assessment date, next_appointment timestamptz, linked boolean, lists text[], created_at timestamptz)
 language sql security invoker set search_path = '' as $$select * from wellness_private.crm_list(p_list, p_query)$$;
create or replace function public.crm_save(p_id uuid, p_name text, p_phone text, p_email text, p_status text, p_tags text[], p_fields jsonb, p_notes text,
 p_birthday date, p_due_day integer, p_next_followup_at timestamptz, p_followup_note text) returns uuid
 language sql security invoker set search_path = '' as
 $$select wellness_private.crm_save(p_id, p_name, p_phone, p_email, p_status, p_tags, p_fields, p_notes, p_birthday, p_due_day, p_next_followup_at, p_followup_note)$$;
create or replace function public.crm_delete(p_id uuid) returns void language sql security invoker set search_path = '' as $$select wellness_private.crm_delete(p_id)$$;
create or replace function public.crm_log(p_id uuid, p_kind text, p_note text) returns void language sql security invoker set search_path = '' as $$select wellness_private.crm_log(p_id, p_kind, p_note)$$;
create or replace function public.crm_events(p_id uuid) returns table (id uuid, kind text, note text, created_at timestamptz)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.crm_events(p_id)$$;
create or replace function public.admin_crm_list(p_segment text, p_query text)
 returns table (user_id uuid, name text, email text, phone text, role text, approved boolean, tier text, source text, trial_ends_at timestamptz, valid_until timestamptz,
  created_at timestamptz, last_sign_in_at timestamptz, active_links integer, status text, tags text[], notes text, next_followup_at timestamptz)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.admin_crm_list(p_segment, p_query)$$;
create or replace function public.admin_crm_save(p_user uuid, p_status text, p_tags text[], p_notes text, p_next_followup_at timestamptz) returns void
 language sql security invoker set search_path = '' as $$select wellness_private.admin_crm_save(p_user, p_status, p_tags, p_notes, p_next_followup_at)$$;

revoke all on function wellness_private.crm_list(text,text), public.crm_list(text,text),
 wellness_private.crm_save(uuid,text,text,text,text,text[],jsonb,text,date,integer,timestamptz,text), public.crm_save(uuid,text,text,text,text,text[],jsonb,text,date,integer,timestamptz,text),
 wellness_private.crm_delete(uuid), public.crm_delete(uuid), wellness_private.crm_log(uuid,text,text), public.crm_log(uuid,text,text),
 wellness_private.crm_events(uuid), public.crm_events(uuid), wellness_private.admin_crm_list(text,text), public.admin_crm_list(text,text),
 wellness_private.admin_crm_save(uuid,text,text[],text,timestamptz), public.admin_crm_save(uuid,text,text[],text,timestamptz) from public, anon, authenticated;
grant execute on function wellness_private.crm_list(text,text), public.crm_list(text,text),
 wellness_private.crm_save(uuid,text,text,text,text,text[],jsonb,text,date,integer,timestamptz,text), public.crm_save(uuid,text,text,text,text,text[],jsonb,text,date,integer,timestamptz,text),
 wellness_private.crm_delete(uuid), public.crm_delete(uuid), wellness_private.crm_log(uuid,text,text), public.crm_log(uuid,text,text),
 wellness_private.crm_events(uuid), public.crm_events(uuid), wellness_private.admin_crm_list(text,text), public.admin_crm_list(text,text),
 wellness_private.admin_crm_save(uuid,text,text[],text,timestamptz), public.admin_crm_save(uuid,text,text[],text,timestamptz) to authenticated;

notify pgrst, 'reload schema';
