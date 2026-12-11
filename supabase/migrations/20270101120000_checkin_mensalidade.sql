-- SQL 74: check-in automático e mensalidade recorrente (etapa 6).
-- * Check-in: o profissional cria formulários (até 12 perguntas: nota 0 a 10, sim/não, número ou texto), escolhe a
--   frequência (semanal, quinzenal ou mensal, com o dia) e os alunos. O check-in "abre" sozinho em cada período:
--   o aluno vê o pendente na tela inicial e recebe um aviso no celular; responde uma vez por período.
--   O profissional vê as respostas (e a Ísis resume quando ele pedir). Tudo dentro do app.
-- * Mensalidade: o profissional define valor e dia do vencimento de cada aluno. A cobrança do mês é criada sozinha
--   5 dias antes do vencimento; o aluno recebe aviso e paga pelo app (Mercado Pago do profissional, quando conectado)
--   ou combina e o profissional marca "recebido". Avisos no vencimento e 3 dias depois (aluno e profissional).
--   A tarifa da 369 segue a mesma regra das aulas (tarifa por serviço do plano do parceiro ou % configurado).
-- * Agendador do banco: a cada hora cria as cobranças e coloca os avisos na fila (quem envia é a função "push").

alter table public.push_queue drop constraint if exists push_queue_kind_check;
alter table public.push_queue add constraint push_queue_kind_check
 check (kind in ('mensagem','treino_novo','conteudo','vinculo','verificacao','agua','lembrete_treino','teste','agenda','plano','crm','checkin','mensalidade'));

-- ===================== Tabelas =====================
create table if not exists public.checkin_forms (
 id uuid primary key default gen_random_uuid(),
 professional_id uuid not null references public.profiles(id) on delete cascade,
 title text not null check (char_length(title) between 1 and 80),
 questions jsonb not null,
 every text not null check (every in ('semanal','quinzenal','mensal')),
 weekday smallint not null default 1 check (weekday between 0 and 6),
 monthday smallint not null default 1 check (monthday between 1 and 28),
 active boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists checkin_forms_pro on public.checkin_forms(professional_id);
create table if not exists public.checkin_assignments (
 form_id uuid not null references public.checkin_forms(id) on delete cascade,
 student_id uuid not null references public.profiles(id) on delete cascade,
 starts_on date not null,
 reminded_period date,
 late_period date,
 primary key (form_id, student_id)
);
create index if not exists checkin_assignments_student on public.checkin_assignments(student_id);
create table if not exists public.checkin_answers (
 id uuid primary key default gen_random_uuid(),
 form_id uuid references public.checkin_forms(id) on delete set null,
 professional_id uuid not null references public.profiles(id) on delete cascade,
 student_id uuid not null references public.profiles(id) on delete cascade,
 title text not null,
 questions jsonb not null,
 period_start date not null,
 answers jsonb not null,
 seen_at timestamptz,
 created_at timestamptz not null default now()
);
create unique index if not exists checkin_answers_once on public.checkin_answers(form_id, student_id, period_start) where form_id is not null;
create index if not exists checkin_answers_student on public.checkin_answers(student_id, created_at desc);
create index if not exists checkin_answers_pro on public.checkin_answers(professional_id, created_at desc);

create table if not exists public.coaching_fees (
 id uuid primary key default gen_random_uuid(),
 professional_id uuid not null references public.profiles(id) on delete cascade,
 student_id uuid not null references public.profiles(id) on delete cascade,
 amount_cents integer not null check (amount_cents between 1000 and 1000000),
 due_day smallint not null check (due_day between 1 and 28),
 starts_on date not null,
 active boolean not null default true,
 note text check (note is null or char_length(note) <= 120),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique (professional_id, student_id)
);
create table if not exists public.coaching_charges (
 id uuid primary key default gen_random_uuid(),
 fee_id uuid not null references public.coaching_fees(id) on delete cascade,
 professional_id uuid not null references public.profiles(id) on delete cascade,
 student_id uuid not null references public.profiles(id) on delete cascade,
 month date not null,
 due_on date not null,
 amount_cents integer not null check (amount_cents > 0),
 fee_cents integer not null default 0 check (fee_cents >= 0),
 status text not null default 'aberta' check (status in ('aberta','pago','cancelada')),
 paid_via text check (paid_via is null or paid_via in ('mercadopago','manual')),
 provider_payment_id text check (provider_payment_id is null or char_length(provider_payment_id) <= 80),
 checkout_id text check (checkout_id is null or char_length(checkout_id) <= 120),
 checkout_url text check (checkout_url is null or (checkout_url ~ '^https://' and char_length(checkout_url) <= 600)),
 paid_at timestamptz,
 due_reminded_at timestamptz,
 late_reminded_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique (fee_id, month)
);
create index if not exists coaching_charges_student on public.coaching_charges(student_id, due_on desc);
create index if not exists coaching_charges_pro on public.coaching_charges(professional_id, due_on desc);
create unique index if not exists coaching_charges_payment on public.coaching_charges(provider_payment_id) where provider_payment_id is not null;

alter table public.checkin_forms enable row level security;
alter table public.checkin_assignments enable row level security;
alter table public.checkin_answers enable row level security;
alter table public.coaching_fees enable row level security;
alter table public.coaching_charges enable row level security;
revoke all on public.checkin_forms, public.checkin_assignments, public.checkin_answers, public.coaching_fees, public.coaching_charges from public, anon, authenticated;
grant select, insert, update, delete on public.checkin_forms, public.checkin_assignments, public.checkin_answers, public.coaching_fees, public.coaching_charges to service_role;

-- ===================== Regras comuns =====================
create or replace function wellness_private.today_sp() returns date
 language sql stable set search_path = '' as $fn$ select (now() at time zone 'America/Sao_Paulo')::date $fn$;
revoke all on function wellness_private.today_sp() from public, anon, authenticated;

-- Profissional aprovado com vínculo ativo com o aluno.
create or replace function wellness_private.pro_has_student(p_pro uuid, p_student uuid) returns boolean
 language sql stable security definer set search_path = '' as $fn$
 select exists (select 1 from public.student_professional_links k join public.profiles p on p.id = k.professional_id
  where k.student_id = p_student and k.professional_id = p_pro and k.state = 'active' and p.role = 'profissional' and p.approved)
$fn$;
revoke all on function wellness_private.pro_has_student(uuid, uuid) from public, anon, authenticated;

create or replace function wellness_private.require_pro() returns uuid
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 if not exists (select 1 from public.profiles p where p.id = actor and p.role = 'profissional' and p.approved) then
  raise exception using errcode = '42501', message = 'Disponível para parceiros aprovados.'; end if;
 return actor;
end $fn$;
revoke all on function wellness_private.require_pro() from public, anon, authenticated;

-- Início do período atual do check-in (ou null se ainda não abriu nenhum desde o início).
create or replace function wellness_private.checkin_period(p_every text, p_weekday integer, p_monthday integer, p_starts date, p_today date) returns date
 language plpgsql immutable set search_path = '' as $fn$
declare f date; c date; step integer;
begin
 if p_every = 'mensal' then
  f := make_date(extract(year from p_starts)::int, extract(month from p_starts)::int, p_monthday);
  if f < p_starts then f := (f + interval '1 month')::date; end if;
  c := make_date(extract(year from p_today)::int, extract(month from p_today)::int, p_monthday);
  if c > p_today then c := (c - interval '1 month')::date; end if;
  return case when c < f then null else c end;
 end if;
 step := case when p_every = 'quinzenal' then 14 else 7 end;
 f := p_starts + ((p_weekday - extract(dow from p_starts)::int + 7) % 7);
 if p_today < f then return null; end if;
 return f + step * ((p_today - f) / step);
end $fn$;
revoke all on function wellness_private.checkin_period(text, integer, integer, date, date) from public, anon, authenticated;

-- Perguntas: [{id, label, type: escala|sim_nao|numero|texto, unit?}], de 1 a 12.
create or replace function wellness_private.valid_checkin_questions(q jsonb) returns boolean
 language plpgsql immutable set search_path = '' as $fn$
declare i jsonb; ids text[] := '{}';
begin
 if q is null or jsonb_typeof(q) <> 'array' or jsonb_array_length(q) not between 1 and 12 then return false; end if;
 for i in select * from jsonb_array_elements(q) loop
  if jsonb_typeof(i) <> 'object' or (select count(*) from jsonb_object_keys(i) k where k not in ('id','label','type','unit')) > 0 then return false; end if;
  if coalesce(i->>'id','') !~ '^[a-z0-9_]{1,12}$' or (i->>'id') = any(ids) then return false; end if;
  if char_length(btrim(coalesce(i->>'label',''))) not between 1 and 140 or coalesce(i->>'type','') not in ('escala','sim_nao','numero','texto') then return false; end if;
  if i ? 'unit' and jsonb_typeof(i->'unit') <> 'null' and (jsonb_typeof(i->'unit') <> 'string' or char_length(i->>'unit') > 10) then return false; end if;
  ids := ids || (i->>'id');
 end loop;
 return true;
end $fn$;
revoke all on function wellness_private.valid_checkin_questions(jsonb) from public, anon, authenticated;

-- ===================== Check-in: profissional =====================
create or replace function wellness_private.save_checkin_form(p_id uuid, p_title text, p_questions jsonb, p_every text, p_weekday integer, p_monthday integer, p_active boolean, p_students uuid[])
 returns uuid language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_pro(); result uuid; s uuid;
begin
 if char_length(btrim(coalesce(p_title, ''))) not between 1 and 80 then raise exception using errcode = '22023', message = 'Dê um nome ao check-in (até 80 letras).'; end if;
 if not wellness_private.valid_checkin_questions(p_questions) then raise exception using errcode = '22023', message = 'Confira as perguntas (de 1 a 12, cada uma com texto e tipo).'; end if;
 if coalesce(p_every, '') not in ('semanal','quinzenal','mensal') or coalesce(p_weekday, -1) not between 0 and 6 or coalesce(p_monthday, 0) not between 1 and 28 then
  raise exception using errcode = '22023', message = 'Frequência inválida.'; end if;
 if coalesce(array_length(p_students, 1), 0) > 200 then raise exception using errcode = '22023', message = 'Alunos demais.'; end if;
 foreach s in array coalesce(p_students, '{}') loop
  if not wellness_private.pro_has_student(actor, s) then raise exception using errcode = '42501', message = 'Escolha só alunos com vínculo ativo.'; end if;
 end loop;
 if p_id is null then
  if (select count(*) from public.checkin_forms f where f.professional_id = actor) >= 10 then raise exception using errcode = '54000', message = 'Limite de 10 check-ins.'; end if;
  insert into public.checkin_forms (professional_id, title, questions, every, weekday, monthday, active)
   values (actor, btrim(p_title), p_questions, p_every, p_weekday, p_monthday, coalesce(p_active, true)) returning id into result;
 else
  update public.checkin_forms f set title = btrim(p_title), questions = p_questions, every = p_every, weekday = p_weekday, monthday = p_monthday,
   active = coalesce(p_active, true), updated_at = now() where f.id = p_id and f.professional_id = actor returning f.id into result;
  if result is null then raise exception using errcode = '42501', message = 'Check-in indisponível.'; end if;
 end if;
 delete from public.checkin_assignments a where a.form_id = result and not (a.student_id = any(coalesce(p_students, '{}')));
 insert into public.checkin_assignments (form_id, student_id, starts_on)
  select result, x, wellness_private.today_sp() from unnest(coalesce(p_students, '{}')) x on conflict do nothing;
 return result;
end $fn$;
revoke all on function wellness_private.save_checkin_form(uuid, text, jsonb, text, integer, integer, boolean, uuid[]) from public, anon, authenticated;

create or replace function wellness_private.delete_checkin_form(p_id uuid) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_pro();
begin
 delete from public.checkin_forms f where f.id = p_id and f.professional_id = actor;
 if not found then raise exception using errcode = '42501', message = 'Check-in indisponível.'; end if;
end $fn$;
revoke all on function wellness_private.delete_checkin_form(uuid) from public, anon, authenticated;

create or replace function wellness_private.my_checkin_forms()
 returns table (id uuid, title text, questions jsonb, every text, weekday smallint, monthday smallint, active boolean, students uuid[], answers_count integer)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_pro();
begin
 return query select f.id, f.title, f.questions, f.every, f.weekday, f.monthday, f.active,
  coalesce((select array_agg(a.student_id order by a.student_id) from public.checkin_assignments a where a.form_id = f.id and wellness_private.pro_has_student(actor, a.student_id)), '{}'),
  (select count(*)::int from public.checkin_answers r where r.form_id = f.id)
  from public.checkin_forms f where f.professional_id = actor order by f.created_at;
end $fn$;
revoke all on function wellness_private.my_checkin_forms() from public, anon, authenticated;

-- Painel: cada aluno com check-in, se o período atual está pendente, a última resposta e quantas não vistas.
create or replace function wellness_private.pro_checkin_overview()
 returns table (student_id uuid, student_name text, form_id uuid, title text, period_start date, answered boolean, last_answer_at timestamptz, unseen integer)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_pro(); today date := wellness_private.today_sp();
begin
 return query with x as (
  select a.student_id as sid, f.id as fid, f.title as ftitle, wellness_private.checkin_period(f.every, f.weekday, f.monthday, a.starts_on, today) as per
  from public.checkin_assignments a join public.checkin_forms f on f.id = a.form_id
  where f.professional_id = actor and f.active and wellness_private.pro_has_student(actor, a.student_id))
 select x.sid, coalesce(p.display_name, 'Aluno'), x.fid, x.ftitle, x.per,
  x.per is not null and exists (select 1 from public.checkin_answers r where r.form_id = x.fid and r.student_id = x.sid and r.period_start = x.per),
  (select max(r.created_at) from public.checkin_answers r where r.form_id = x.fid and r.student_id = x.sid),
  (select count(*)::int from public.checkin_answers r where r.professional_id = actor and r.student_id = x.sid and r.seen_at is null)
 from x left join public.profiles p on p.id = x.sid order by p.display_name, x.ftitle;
end $fn$;
revoke all on function wellness_private.pro_checkin_overview() from public, anon, authenticated;

-- Respostas: o aluno vê as próprias (p_student null); o profissional vê as dos alunos dele (e marca como vistas).
create or replace function wellness_private.list_checkin_answers(p_student uuid, p_limit integer)
 returns table (id uuid, student_id uuid, professional_name text, title text, questions jsonb, answers jsonb, period_start date, created_at timestamptz, seen boolean)
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); s uuid := coalesce(p_student, actor); lim integer := least(greatest(coalesce(p_limit, 20), 1), 60);
begin
 if s = actor then
  return query select r.id, r.student_id, coalesce(p.display_name, ''), r.title, r.questions, r.answers, r.period_start, r.created_at, r.seen_at is not null
   from public.checkin_answers r left join public.profiles p on p.id = r.professional_id where r.student_id = actor order by r.created_at desc limit lim;
  return;
 end if;
 if not wellness_private.pro_has_student(actor, s) then raise exception using errcode = '42501', message = 'Check-in disponível só para o aluno e o profissional dele.'; end if;
 return query select r.id, r.student_id, coalesce(p.display_name, ''), r.title, r.questions, r.answers, r.period_start, r.created_at, r.seen_at is not null
  from public.checkin_answers r left join public.profiles p on p.id = r.professional_id where r.student_id = s and r.professional_id = actor order by r.created_at desc limit lim;
 update public.checkin_answers r set seen_at = now() where r.student_id = s and r.professional_id = actor and r.seen_at is null;
end $fn$;
revoke all on function wellness_private.list_checkin_answers(uuid, integer) from public, anon, authenticated;

-- ===================== Check-in: aluno =====================
create or replace function wellness_private.my_pending_checkins()
 returns table (form_id uuid, title text, questions jsonb, period_start date, professional_name text)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); today date := wellness_private.today_sp();
begin
 return query with x as (
  select f.*, wellness_private.checkin_period(f.every, f.weekday, f.monthday, a.starts_on, today) as per
  from public.checkin_assignments a join public.checkin_forms f on f.id = a.form_id
  where a.student_id = actor and f.active and wellness_private.pro_has_student(f.professional_id, actor))
 select x.id, x.title, x.questions, x.per, coalesce(p.display_name, '') from x left join public.profiles p on p.id = x.professional_id
 where x.per is not null and not exists (select 1 from public.checkin_answers r where r.form_id = x.id and r.student_id = actor and r.period_start = x.per)
 order by x.per, x.title;
end $fn$;
revoke all on function wellness_private.my_pending_checkins() from public, anon, authenticated;

create or replace function wellness_private.answer_checkin(p_form uuid, p_answers jsonb) returns uuid
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); f public.checkin_forms; a public.checkin_assignments; per date; q jsonb; v jsonb; clean jsonb := '{}'; result uuid; who text;
begin
 select * into f from public.checkin_forms x where x.id = p_form and x.active;
 select * into a from public.checkin_assignments x where x.form_id = p_form and x.student_id = actor;
 if f.id is null or a.form_id is null or not wellness_private.pro_has_student(f.professional_id, actor) then
  raise exception using errcode = '42501', message = 'Check-in indisponível.'; end if;
 per := wellness_private.checkin_period(f.every, f.weekday, f.monthday, a.starts_on, wellness_private.today_sp());
 if per is null then raise exception using errcode = '22023', message = 'Este check-in ainda não abriu.'; end if;
 if exists (select 1 from public.checkin_answers r where r.form_id = f.id and r.student_id = actor and r.period_start = per) then
  raise exception using errcode = '23505', message = 'Você já respondeu este check-in.'; end if;
 if p_answers is null or jsonb_typeof(p_answers) <> 'object' then raise exception using errcode = '22023', message = 'Respostas inválidas.'; end if;
 for q in select * from jsonb_array_elements(f.questions) loop
  v := p_answers->(q->>'id');
  if v is null or jsonb_typeof(v) = 'null' or (jsonb_typeof(v) = 'string' and btrim(v#>>'{}') = '') then continue; end if;
  if q->>'type' = 'escala' and not (jsonb_typeof(v) = 'number' and (v#>>'{}')::numeric between 0 and 10 and (v#>>'{}')::numeric = trunc((v#>>'{}')::numeric)) then
   raise exception using errcode = '22023', message = 'Nota de 0 a 10 em "' || (q->>'label') || '".'; end if;
  if q->>'type' = 'sim_nao' and jsonb_typeof(v) <> 'boolean' then raise exception using errcode = '22023', message = 'Responda sim ou não em "' || (q->>'label') || '".'; end if;
  if q->>'type' = 'numero' and not (jsonb_typeof(v) = 'number' and (v#>>'{}')::numeric between -9999 and 99999) then
   raise exception using errcode = '22023', message = 'Número inválido em "' || (q->>'label') || '".'; end if;
  if q->>'type' = 'texto' then
   if jsonb_typeof(v) <> 'string' or char_length(v#>>'{}') > 500 then raise exception using errcode = '22023', message = 'Texto até 500 letras em "' || (q->>'label') || '".'; end if;
   v := to_jsonb(btrim(v#>>'{}'));
  end if;
  clean := clean || jsonb_build_object(q->>'id', v);
 end loop;
 if clean = '{}'::jsonb then raise exception using errcode = '22023', message = 'Responda pelo menos uma pergunta.'; end if;
 insert into public.checkin_answers (form_id, professional_id, student_id, title, questions, period_start, answers)
  values (f.id, f.professional_id, actor, f.title, f.questions, per, clean) returning id into result;
 select coalesce(p.display_name, 'Seu aluno') into who from public.profiles p where p.id = actor;
 perform wellness_private.push_enqueue(f.professional_id, 'checkin', 'Check-in respondido ✅', coalesce(who, 'Seu aluno') || ' respondeu "' || f.title || '".', '/acesso?checkin=' || result || '#rotina');
 return result;
end $fn$;
revoke all on function wellness_private.answer_checkin(uuid, jsonb) from public, anon, authenticated;

-- ===================== Mensalidade =====================
-- Tarifa da 369 sobre a mensalidade paga pelo app: a mesma regra do sinal das aulas.
create or replace function wellness_private.coaching_fee_cut(p_pro uuid, p_amount integer) returns integer
 language sql stable security definer set search_path = '' as $fn$
 select least(greatest(0, case when wellness_private.service_fee_for(p_pro) > 0 then wellness_private.service_fee_for(p_pro)
  else round(p_amount * coalesce((select v.value::int from wellness_private.app_settings v where v.key = 'comissao_sinal_percent'), 0) / 100.0)::int end), p_amount - 1)
$fn$;
revoke all on function wellness_private.coaching_fee_cut(uuid, integer) from public, anon, authenticated;

create or replace function wellness_private.brl(p_cents integer) returns text
 language sql immutable set search_path = '' as $fn$ select 'R$ ' || replace(to_char(p_cents / 100, 'FM999,999,990'), ',', '.') || ',' || lpad((p_cents % 100)::text, 2, '0') $fn$;
revoke all on function wellness_private.brl(integer) from public, anon, authenticated;

-- Cria as cobranças (5 dias antes do vencimento) e coloca os avisos na fila. p_fee: só uma mensalidade; null: todas.
create or replace function wellness_private.coaching_generate(p_fee uuid default null) returns integer
 language plpgsql security definer set search_path = '' as $fn$
declare today date := wellness_private.today_sp(); hour int := extract(hour from now() at time zone 'America/Sao_Paulo'); r record; m date; due date; n integer := 0; cid uuid;
begin
 for r in select f.*, p.display_name as pro_name, s.display_name as student_name from public.coaching_fees f
   join public.profiles p on p.id = f.professional_id join public.profiles s on s.id = f.student_id
  where f.active and (p_fee is null or f.id = p_fee) and wellness_private.pro_has_student(f.professional_id, f.student_id) loop
  foreach m in array array[date_trunc('month', today)::date, (date_trunc('month', today) + interval '1 month')::date] loop
   due := make_date(extract(year from m)::int, extract(month from m)::int, r.due_day);
   if today >= due - 5 and due >= r.starts_on then
    insert into public.coaching_charges (fee_id, professional_id, student_id, month, due_on, amount_cents)
     values (r.id, r.professional_id, r.student_id, m, due, r.amount_cents) on conflict (fee_id, month) do nothing returning id into cid;
    if cid is not null then
     n := n + 1;
     perform wellness_private.push_enqueue(r.student_id, 'mensalidade', 'Mensalidade disponível',
      'Mensalidade de ' || wellness_private.brl(r.amount_cents) || ' com ' || coalesce(r.pro_name, 'seu profissional') || ', vence em ' || to_char(due, 'DD/MM') || '.', '/acesso?mens=' || cid || '#inicio');
    end if;
    cid := null;
   end if;
  end loop;
 end loop;
 if p_fee is not null or hour < 9 or hour >= 21 then return n; end if;
 -- No vencimento (aluno) e 3 dias depois (aluno e profissional).
 for r in select c.*, p.display_name as pro_name, s.display_name as student_name from public.coaching_charges c
   join public.profiles p on p.id = c.professional_id join public.profiles s on s.id = c.student_id
  where c.status = 'aberta' and c.due_reminded_at is null and c.due_on <= today for update of c skip locked loop
  update public.coaching_charges set due_reminded_at = now() where id = r.id;
  perform wellness_private.push_enqueue(r.student_id, 'mensalidade', 'Mensalidade vence hoje',
   wellness_private.brl(r.amount_cents) || ' com ' || coalesce(r.pro_name, 'seu profissional') || '. Pague pelo app ou combine com ele.', '/acesso?mens=' || r.id || '#inicio');
 end loop;
 for r in select c.*, p.display_name as pro_name, s.display_name as student_name from public.coaching_charges c
   join public.profiles p on p.id = c.professional_id join public.profiles s on s.id = c.student_id
  where c.status = 'aberta' and c.late_reminded_at is null and c.due_on <= today - 3 for update of c skip locked loop
  update public.coaching_charges set late_reminded_at = now() where id = r.id;
  perform wellness_private.push_enqueue(r.student_id, 'mensalidade', 'Mensalidade em aberto',
   'A mensalidade de ' || to_char(r.due_on, 'DD/MM') || ' (' || wellness_private.brl(r.amount_cents) || ') ainda está em aberto.', '/acesso?mens=' || r.id || '#inicio');
  perform wellness_private.push_enqueue(r.professional_id, 'mensalidade', 'Mensalidade em atraso',
   coalesce(r.student_name, 'Aluno') || ': ' || wellness_private.brl(r.amount_cents) || ', venceu em ' || to_char(r.due_on, 'DD/MM') || '.', '/acesso?mens=' || r.id || '#rotina');
 end loop;
 return n;
end $fn$;
revoke all on function wellness_private.coaching_generate(uuid) from public, anon, authenticated;

-- Avisos de check-in: no dia em que abre (a partir das 9h) e 2 dias depois, se não respondeu.
create or replace function wellness_private.checkin_reminders() returns integer
 language plpgsql security definer set search_path = '' as $fn$
declare today date := wellness_private.today_sp(); hour int := extract(hour from now() at time zone 'America/Sao_Paulo'); r record; n integer := 0;
begin
 if hour < 9 or hour >= 21 then return 0; end if;
 for r in select a.form_id, a.student_id, a.reminded_period, a.late_period, f.title, p.display_name as pro_name,
   wellness_private.checkin_period(f.every, f.weekday, f.monthday, a.starts_on, today) as per
  from public.checkin_assignments a join public.checkin_forms f on f.id = a.form_id join public.profiles p on p.id = f.professional_id
  where f.active and wellness_private.pro_has_student(f.professional_id, a.student_id) loop
  if r.per is null or exists (select 1 from public.checkin_answers x where x.form_id = r.form_id and x.student_id = r.student_id and x.period_start = r.per) then continue; end if;
  if r.reminded_period is distinct from r.per and today - r.per <= 1 then
   update public.checkin_assignments set reminded_period = r.per where form_id = r.form_id and student_id = r.student_id;
   perform wellness_private.push_enqueue(r.student_id, 'checkin', 'Hora do check-in 📝', coalesce(r.pro_name, 'Seu profissional') || ' quer saber como você está: "' || r.title || '".', '/acesso?checkin=' || r.form_id || '#inicio');
   n := n + 1;
  elsif r.late_period is distinct from r.per and today - r.per >= 2 and today - r.per <= 6 then
   update public.checkin_assignments set late_period = r.per where form_id = r.form_id and student_id = r.student_id;
   perform wellness_private.push_enqueue(r.student_id, 'checkin', 'Check-in pendente', 'Leva 1 minuto: responda "' || r.title || '" para ' || coalesce(r.pro_name, 'seu profissional') || '.', '/acesso?checkin=' || r.form_id || '#inicio');
   n := n + 1;
  end if;
 end loop;
 return n;
end $fn$;
revoke all on function wellness_private.checkin_reminders() from public, anon, authenticated;

create or replace function wellness_private.routine_automations() returns integer
 language plpgsql security definer set search_path = '' as $fn$
begin return wellness_private.coaching_generate(null) + wellness_private.checkin_reminders(); end $fn$;
revoke all on function wellness_private.routine_automations() from public, anon, authenticated;

create or replace function wellness_private.save_coaching_fee(p_student uuid, p_amount_cents integer, p_due_day integer, p_start date, p_active boolean, p_note text)
 returns uuid language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_pro(); result uuid; st date := coalesce(p_start, wellness_private.today_sp());
begin
 if not wellness_private.pro_has_student(actor, p_student) then raise exception using errcode = '42501', message = 'Escolha um aluno com vínculo ativo.'; end if;
 if coalesce(p_amount_cents, 0) not between 1000 and 1000000 then raise exception using errcode = '22023', message = 'Valor entre R$ 10 e R$ 10.000.'; end if;
 if coalesce(p_due_day, 0) not between 1 and 28 then raise exception using errcode = '22023', message = 'Dia do vencimento de 1 a 28.'; end if;
 if st < wellness_private.today_sp() - 31 or st > wellness_private.today_sp() + 366 then raise exception using errcode = '22023', message = 'Data de início inválida.'; end if;
 if char_length(coalesce(p_note, '')) > 120 then raise exception using errcode = '22023', message = 'Observação até 120 letras.'; end if;
 insert into public.coaching_fees (professional_id, student_id, amount_cents, due_day, starts_on, active, note)
  values (actor, p_student, p_amount_cents, p_due_day, st, coalesce(p_active, true), nullif(btrim(coalesce(p_note, '')), ''))
  on conflict (professional_id, student_id) do update set amount_cents = excluded.amount_cents, due_day = excluded.due_day, starts_on = excluded.starts_on,
   active = excluded.active, note = excluded.note, updated_at = now()
  returning id into result;
 -- Cobranças em aberto ainda não pagas acompanham o novo valor.
 update public.coaching_charges c set amount_cents = p_amount_cents, checkout_id = null, checkout_url = null, updated_at = now()
  where c.fee_id = result and c.status = 'aberta' and c.amount_cents <> p_amount_cents;
 perform wellness_private.coaching_generate(result);
 return result;
end $fn$;
revoke all on function wellness_private.save_coaching_fee(uuid, integer, integer, date, boolean, text) from public, anon, authenticated;

create or replace function wellness_private.pro_coaching_fees()
 returns table (fee_id uuid, student_id uuid, student_name text, amount_cents integer, due_day smallint, starts_on date, active boolean, note text,
  open_cents bigint, late_count integer, paid_month_cents bigint, receives_online boolean)
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_pro(); today date := wellness_private.today_sp();
begin
 perform wellness_private.coaching_generate(f.id) from public.coaching_fees f where f.professional_id = actor and f.active;
 return query select f.id, f.student_id, coalesce(p.display_name, 'Aluno'), f.amount_cents, f.due_day, f.starts_on, f.active, f.note,
  coalesce((select sum(c.amount_cents) from public.coaching_charges c where c.fee_id = f.id and c.status = 'aberta'), 0)::bigint,
  (select count(*)::int from public.coaching_charges c where c.fee_id = f.id and c.status = 'aberta' and c.due_on < today),
  coalesce((select sum(c.amount_cents) from public.coaching_charges c where c.fee_id = f.id and c.status = 'pago' and c.month = date_trunc('month', today)::date), 0)::bigint,
  wellness_private.pro_online_provider(actor) is not null
  from public.coaching_fees f left join public.profiles p on p.id = f.student_id
  where f.professional_id = actor and wellness_private.pro_has_student(actor, f.student_id) order by p.display_name;
end $fn$;
revoke all on function wellness_private.pro_coaching_fees() from public, anon, authenticated;

-- Cobranças: o aluno vê as próprias (p_student null); o profissional, as de um aluno dele.
create or replace function wellness_private.list_coaching_charges(p_student uuid)
 returns table (id uuid, student_id uuid, professional_id uuid, professional_name text, month date, due_on date, amount_cents integer, status text,
  paid_via text, paid_at timestamptz, late boolean, can_pay_online boolean, mine boolean)
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); s uuid := coalesce(p_student, actor); today date := wellness_private.today_sp();
begin
 if s <> actor and not wellness_private.pro_has_student(actor, s) then raise exception using errcode = '42501', message = 'Mensalidade disponível só para o aluno e o profissional dele.'; end if;
 perform wellness_private.coaching_generate(f.id) from public.coaching_fees f where f.student_id = s and f.active and (s = actor or f.professional_id = actor);
 return query select c.id, c.student_id, c.professional_id, coalesce(p.display_name, ''), c.month, c.due_on, c.amount_cents, c.status, c.paid_via, c.paid_at,
  c.status = 'aberta' and c.due_on < today, c.status = 'aberta' and wellness_private.pro_online_provider(c.professional_id) is not null, c.professional_id = actor
  from public.coaching_charges c left join public.profiles p on p.id = c.professional_id
  where c.student_id = s and (s = actor or c.professional_id = actor) and (c.status <> 'cancelada' or c.professional_id = actor)
  order by c.due_on desc limit 24;
end $fn$;
revoke all on function wellness_private.list_coaching_charges(uuid) from public, anon, authenticated;

-- Profissional: recebido por fora (Pix, dinheiro), reabrir (só o que ele marcou) ou cancelar uma cobrança em aberto.
create or replace function wellness_private.set_coaching_charge(p_charge uuid, p_action text) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_pro(); c public.coaching_charges;
begin
 select * into c from public.coaching_charges x where x.id = p_charge and x.professional_id = actor for update;
 if c.id is null then raise exception using errcode = '42501', message = 'Cobrança indisponível.'; end if;
 if p_action = 'recebido' and c.status = 'aberta' then
  update public.coaching_charges set status = 'pago', paid_via = 'manual', paid_at = now(), fee_cents = 0, updated_at = now() where id = c.id;
 elsif p_action = 'reabrir' and (c.status = 'cancelada' or (c.status = 'pago' and c.paid_via = 'manual')) then
  update public.coaching_charges set status = 'aberta', paid_via = null, paid_at = null, updated_at = now() where id = c.id;
 elsif p_action = 'cancelar' and c.status = 'aberta' then
  update public.coaching_charges set status = 'cancelada', checkout_id = null, checkout_url = null, updated_at = now() where id = c.id;
 else raise exception using errcode = '22023', message = 'Não é possível fazer isso com esta cobrança.'; end if;
end $fn$;
revoke all on function wellness_private.set_coaching_charge(uuid, text) from public, anon, authenticated;

-- ===================== Função "pagamentos" (service_role) =====================
create or replace function public.fee_worker_checkout_info(p_charge uuid, p_student uuid)
 returns table (professional_id uuid, provider text, professional_name text, month date, due_on date, amount_cents integer, fee_cents integer, student_email text)
 language plpgsql stable security definer set search_path = '' as $fn$
declare c public.coaching_charges;
begin
 select * into c from public.coaching_charges x where x.id = p_charge and x.student_id = p_student and x.status = 'aberta';
 if c.id is null or not wellness_private.pro_has_student(c.professional_id, p_student) then return; end if;
 return query select c.professional_id, wellness_private.pro_online_provider(c.professional_id), (select p.display_name from public.profiles p where p.id = c.professional_id),
  c.month, c.due_on, c.amount_cents, wellness_private.coaching_fee_cut(c.professional_id, c.amount_cents),
  (select to_jsonb(u)->>'email' from auth.users u where u.id = p_student);
end $fn$;
create or replace function public.fee_worker_save_checkout(p_charge uuid, p_fee integer, p_checkout_id text, p_url text) returns void
 language sql security definer set search_path = '' as $fn$
 update public.coaching_charges set fee_cents = greatest(0, coalesce(p_fee, 0)), checkout_id = left(p_checkout_id, 120), checkout_url = case when p_url ~ '^https://' then left(p_url, 600) end, updated_at = now()
 where id = p_charge and status = 'aberta'
$fn$;
-- Resultado conferido na API do provedor: só confirma se a cobrança é do mesmo profissional e o valor cobre a mensalidade.
create or replace function public.fee_worker_result(p_charge uuid, p_payment_id text, p_status text, p_amount_cents integer, p_pro uuid) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare c public.coaching_charges; who text;
begin
 select * into c from public.coaching_charges x where x.id = p_charge for update;
 if c.id is null or c.professional_id is distinct from p_pro then return; end if;
 if p_status = 'pago' and c.status = 'aberta' and coalesce(p_amount_cents, 0) >= c.amount_cents then
  update public.coaching_charges set status = 'pago', paid_via = 'mercadopago', provider_payment_id = left(p_payment_id, 80), paid_at = now(), updated_at = now() where id = c.id;
  select coalesce(p.display_name, 'Seu aluno') into who from public.profiles p where p.id = c.student_id;
  perform wellness_private.push_enqueue(c.professional_id, 'mensalidade', 'Mensalidade paga 💚', coalesce(who, 'Seu aluno') || ' pagou ' || wellness_private.brl(c.amount_cents) || ' pelo app.', '/acesso?mens=' || c.id || '#rotina');
 elsif p_status = 'estornado' and c.status = 'pago' and c.paid_via = 'mercadopago' and c.provider_payment_id = p_payment_id then
  update public.coaching_charges set status = 'aberta', paid_via = null, paid_at = null, updated_at = now() where id = c.id;
 end if;
end $fn$;
revoke all on function public.fee_worker_checkout_info(uuid, uuid), public.fee_worker_save_checkout(uuid, integer, text, text), public.fee_worker_result(uuid, text, text, integer, uuid) from public, anon, authenticated;
grant execute on function public.fee_worker_checkout_info(uuid, uuid), public.fee_worker_save_checkout(uuid, integer, text, text), public.fee_worker_result(uuid, text, text, integer, uuid) to service_role;

-- Receita da 369: soma também as tarifas das mensalidades pagas pelo app.
create or replace function wellness_private.platform_revenue(p_month date) returns bigint
 language sql stable security definer set search_path = '' as $fn$
 select coalesce((select sum(o.amount_cents) from public.platform_orders o where o.status = 'pago' and o.provider <> 'admin'
   and o.paid_at >= p_month::timestamp at time zone 'America/Sao_Paulo' and o.paid_at < (p_month + interval '1 month')::timestamp at time zone 'America/Sao_Paulo'), 0)
  + coalesce((select sum(p.fee_cents) from public.payments p where p.status = 'pago'
   and p.paid_at >= p_month::timestamp at time zone 'America/Sao_Paulo' and p.paid_at < (p_month + interval '1 month')::timestamp at time zone 'America/Sao_Paulo'), 0)
  + coalesce((select sum(c.fee_cents) from public.coaching_charges c where c.status = 'pago' and c.paid_via = 'mercadopago'
   and c.paid_at >= p_month::timestamp at time zone 'America/Sao_Paulo' and c.paid_at < (p_month + interval '1 month')::timestamp at time zone 'America/Sao_Paulo'), 0)
  - coalesce((select sum(l.amount_cents) from public.wallet_ledger l where l.kind in ('tarifa','credito')
   and l.created_at >= p_month::timestamp at time zone 'America/Sao_Paulo' and l.created_at < (p_month + interval '1 month')::timestamp at time zone 'America/Sao_Paulo'), 0)
$fn$;
revoke all on function wellness_private.platform_revenue(date) from public, anon, authenticated;

-- ===================== Funções do app =====================
create or replace function public.save_checkin_form(p_id uuid, p_title text, p_questions jsonb, p_every text, p_weekday integer, p_monthday integer, p_active boolean, p_students uuid[]) returns uuid
 language sql security invoker set search_path = '' as $$select wellness_private.save_checkin_form(p_id, p_title, p_questions, p_every, p_weekday, p_monthday, p_active, p_students)$$;
create or replace function public.delete_checkin_form(p_id uuid) returns void
 language sql security invoker set search_path = '' as $$select wellness_private.delete_checkin_form(p_id)$$;
create or replace function public.my_checkin_forms()
 returns table (id uuid, title text, questions jsonb, every text, weekday smallint, monthday smallint, active boolean, students uuid[], answers_count integer)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.my_checkin_forms()$$;
create or replace function public.pro_checkin_overview()
 returns table (student_id uuid, student_name text, form_id uuid, title text, period_start date, answered boolean, last_answer_at timestamptz, unseen integer)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.pro_checkin_overview()$$;
create or replace function public.list_checkin_answers(p_student uuid, p_limit integer)
 returns table (id uuid, student_id uuid, professional_name text, title text, questions jsonb, answers jsonb, period_start date, created_at timestamptz, seen boolean)
 language sql security invoker set search_path = '' as $$select * from wellness_private.list_checkin_answers(p_student, p_limit)$$;
create or replace function public.my_pending_checkins()
 returns table (form_id uuid, title text, questions jsonb, period_start date, professional_name text)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.my_pending_checkins()$$;
create or replace function public.answer_checkin(p_form uuid, p_answers jsonb) returns uuid
 language sql security invoker set search_path = '' as $$select wellness_private.answer_checkin(p_form, p_answers)$$;
create or replace function public.save_coaching_fee(p_student uuid, p_amount_cents integer, p_due_day integer, p_start date, p_active boolean, p_note text) returns uuid
 language sql security invoker set search_path = '' as $$select wellness_private.save_coaching_fee(p_student, p_amount_cents, p_due_day, p_start, p_active, p_note)$$;
create or replace function public.pro_coaching_fees()
 returns table (fee_id uuid, student_id uuid, student_name text, amount_cents integer, due_day smallint, starts_on date, active boolean, note text,
  open_cents bigint, late_count integer, paid_month_cents bigint, receives_online boolean)
 language sql security invoker set search_path = '' as $$select * from wellness_private.pro_coaching_fees()$$;
create or replace function public.list_coaching_charges(p_student uuid)
 returns table (id uuid, student_id uuid, professional_id uuid, professional_name text, month date, due_on date, amount_cents integer, status text,
  paid_via text, paid_at timestamptz, late boolean, can_pay_online boolean, mine boolean)
 language sql security invoker set search_path = '' as $$select * from wellness_private.list_coaching_charges(p_student)$$;
create or replace function public.set_coaching_charge(p_charge uuid, p_action text) returns void
 language sql security invoker set search_path = '' as $$select wellness_private.set_coaching_charge(p_charge, p_action)$$;

revoke all on function public.save_checkin_form(uuid, text, jsonb, text, integer, integer, boolean, uuid[]), public.delete_checkin_form(uuid), public.my_checkin_forms(),
 public.pro_checkin_overview(), public.list_checkin_answers(uuid, integer), public.my_pending_checkins(), public.answer_checkin(uuid, jsonb),
 public.save_coaching_fee(uuid, integer, integer, date, boolean, text), public.pro_coaching_fees(), public.list_coaching_charges(uuid), public.set_coaching_charge(uuid, text)
 from public, anon, authenticated;
grant execute on function
 wellness_private.save_checkin_form(uuid, text, jsonb, text, integer, integer, boolean, uuid[]), wellness_private.delete_checkin_form(uuid), wellness_private.my_checkin_forms(),
 wellness_private.pro_checkin_overview(), wellness_private.list_checkin_answers(uuid, integer), wellness_private.my_pending_checkins(), wellness_private.answer_checkin(uuid, jsonb),
 wellness_private.save_coaching_fee(uuid, integer, integer, date, boolean, text), wellness_private.pro_coaching_fees(), wellness_private.list_coaching_charges(uuid), wellness_private.set_coaching_charge(uuid, text),
 public.save_checkin_form(uuid, text, jsonb, text, integer, integer, boolean, uuid[]), public.delete_checkin_form(uuid), public.my_checkin_forms(),
 public.pro_checkin_overview(), public.list_checkin_answers(uuid, integer), public.my_pending_checkins(), public.answer_checkin(uuid, jsonb),
 public.save_coaching_fee(uuid, integer, integer, date, boolean, text), public.pro_coaching_fees(), public.list_coaching_charges(uuid), public.set_coaching_charge(uuid, text)
 to authenticated;

-- Agendador (só no Supabase): a cada hora, no minuto 7.
do $sched$
begin
 if exists (select 1 from pg_namespace where nspname = 'cron') then
  perform cron.schedule('wellness-routine-automations', '7 * * * *', 'select wellness_private.routine_automations()');
 end if;
end $sched$;

notify pgrst, 'reload schema';
