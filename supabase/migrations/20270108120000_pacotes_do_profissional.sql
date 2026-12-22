-- SQL 81. Pacotes são do profissional: cada um cria no seu home os pacotes que quer vender (nome, tipo de
-- atendimento, preço por mês, aulas por mês e descrição). Os ativos aparecem na vitrine. Na ficha do aluno, o
-- profissional escolhe um dos seus pacotes; se quiser, a mensalidade do aluno passa a ser o preço do pacote.
-- O tipo (presencial, semipresencial, online, offline) continua guiando a avaliação: aula a aula e, nos não
-- presenciais, o acompanhamento do mês (SQL 80).

create table if not exists public.pro_packages (
 id uuid primary key default gen_random_uuid(),
 professional_id uuid not null references public.profiles(id) on delete cascade,
 name text not null check (char_length(name) between 3 and 60),
 modality text not null check (modality in ('presencial','semipresencial','online','offline')),
 price_cents integer check (price_cents is null or price_cents between 0 and 1000000),
 sessions_month smallint check (sessions_month is null or sessions_month between 1 and 60),
 description text check (description is null or char_length(description) <= 300),
 active boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists pro_packages_pro on public.pro_packages(professional_id, active);
alter table public.pro_packages enable row level security;
revoke all on public.pro_packages from public, anon, authenticated;
grant select, insert, update, delete on public.pro_packages to service_role;

alter table public.coaching_packages add column if not exists package_id uuid references public.pro_packages(id) on delete set null;
alter table public.coaching_packages add column if not exists package_name text;
alter table public.coaching_packages add column if not exists price_cents integer;

-- O pacote fixo de 4 tipos do SQL 80 sai: agora a ficha usa os pacotes do profissional.
drop function if exists public.save_coaching_package(uuid, text, integer, text);
drop function if exists wellness_private.save_coaching_package(uuid, text, integer, text);

-- ===================== Catálogo do profissional =====================
create or replace function wellness_private.list_my_packages()
 returns table (package_id uuid, name text, modality text, price_cents integer, sessions_month integer, description text, active boolean, students integer)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_pro();
begin
 return query select k.id, k.name, k.modality, k.price_cents, k.sessions_month::int, k.description, k.active,
  (select count(*)::int from public.coaching_packages c where c.package_id = k.id and wellness_private.pro_has_student(actor, c.student_id))
  from public.pro_packages k where k.professional_id = actor order by k.active desc, k.price_cents nulls last, k.name;
end $fn$;

create or replace function wellness_private.save_pro_package(p_id uuid, p_name text, p_modality text, p_price_cents integer, p_sessions integer, p_description text, p_active boolean)
 returns uuid language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_pro(); v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
 v_desc text := nullif(btrim(coalesce(p_description, '')), ''); v_sessions integer := case when p_modality = 'offline' then null else p_sessions end; result uuid;
begin
 if char_length(v_name) not between 3 and 60 then raise exception using errcode = '22023', message = 'Dê um nome ao pacote (3 a 60 letras).'; end if;
 if p_modality is null or p_modality not in ('presencial','semipresencial','online','offline') then raise exception using errcode = '22023', message = 'Escolha o tipo de atendimento.'; end if;
 if p_price_cents is not null and p_price_cents not between 0 and 1000000 then raise exception using errcode = '22023', message = 'Preço até R$ 10.000 (ou deixe "a combinar").'; end if;
 if v_sessions is not null and v_sessions not between 1 and 60 then raise exception using errcode = '22023', message = 'Aulas por mês: de 1 a 60.'; end if;
 if char_length(coalesce(v_desc, '')) > 300 then raise exception using errcode = '22023', message = 'Descrição até 300 letras.'; end if;
 if p_id is null then
  if (select count(*) from public.pro_packages k where k.professional_id = actor) >= 20 then raise exception using errcode = '22023', message = 'Limite de 20 pacotes. Desative ou edite um que já existe.'; end if;
  insert into public.pro_packages(professional_id, name, modality, price_cents, sessions_month, description, active)
   values (actor, v_name, p_modality, p_price_cents, v_sessions, v_desc, coalesce(p_active, true)) returning id into result;
 else
  update public.pro_packages set name = v_name, modality = p_modality, price_cents = p_price_cents, sessions_month = v_sessions, description = v_desc,
   active = coalesce(p_active, true), updated_at = now() where id = p_id and professional_id = actor returning id into result;
  if result is null then raise exception using errcode = '42501', message = 'Pacote indisponível.'; end if;
  -- Os alunos neste pacote acompanham a mudança (a mensalidade não muda sozinha).
  update public.coaching_packages c set modality = p_modality, sessions_month = v_sessions, package_name = v_name, price_cents = p_price_cents, updated_at = now()
   where c.package_id = result;
 end if;
 return result;
end $fn$;

-- Pacotes ativos na vitrine de um profissional aprovado.
create or replace function wellness_private.pro_packages_of(p_pro uuid)
 returns table (package_id uuid, name text, modality text, price_cents integer, sessions_month integer, description text)
 language plpgsql stable security definer set search_path = '' as $fn$
begin
 perform wellness_private.require_member();
 return query select k.id, k.name, k.modality, k.price_cents, k.sessions_month::int, k.description
  from public.pro_packages k join public.profiles p on p.id = k.professional_id and p.role = 'profissional' and p.approved
  where k.professional_id = p_pro and k.active order by k.price_cents nulls last, k.name limit 20;
end $fn$;

-- ===================== Pacote do aluno =====================
-- p_package null tira o pacote. p_fee_due_day (1 a 28) liga a mensalidade com o preço do pacote.
create or replace function wellness_private.assign_coaching_package(p_student uuid, p_package uuid, p_note text, p_fee_due_day integer)
 returns void language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_pro(); k public.pro_packages; v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
 if not wellness_private.pro_has_student(actor, p_student) then raise exception using errcode = '42501', message = 'Aluno indisponível.'; end if;
 if p_package is null then delete from public.coaching_packages where professional_id = actor and student_id = p_student; return; end if;
 select * into k from public.pro_packages x where x.id = p_package and x.professional_id = actor;
 if not found then raise exception using errcode = '42501', message = 'Pacote indisponível.'; end if;
 if char_length(coalesce(v_note, '')) > 300 then raise exception using errcode = '22023', message = 'Observação até 300 letras.'; end if;
 insert into public.coaching_packages(professional_id, student_id, modality, sessions_month, note, package_id, package_name, price_cents, updated_at)
  values (actor, p_student, k.modality, k.sessions_month, v_note, k.id, k.name, k.price_cents, now())
  on conflict (professional_id, student_id) do update set modality = excluded.modality, sessions_month = excluded.sessions_month, note = excluded.note,
   package_id = excluded.package_id, package_name = excluded.package_name, price_cents = excluded.price_cents, updated_at = now();
 if p_fee_due_day is not null then
  if coalesce(k.price_cents, 0) < 1000 then raise exception using errcode = '22023', message = 'Para cobrar mensalidade, o pacote precisa de preço a partir de R$ 10.'; end if;
  perform wellness_private.save_coaching_fee(p_student, k.price_cents, p_fee_due_day, null, true, left(k.name, 120));
 end if;
 perform wellness_private.push_enqueue(p_student, 'agenda', 'Seu acompanhamento', 'Seu profissional definiu seu pacote: ' || k.name || '.', '/acesso#treino');
end $fn$;

drop function if exists public.coaching_package(uuid);
drop function if exists wellness_private.coaching_package(uuid);
create function wellness_private.coaching_package(p_student uuid)
 returns table (professional_id uuid, professional_name text, student_id uuid, modality text, sessions_month integer, note text,
  sessions_done integer, sessions_reviewed integer, month_rating integer, month_review_open boolean, package_id uuid, package_name text, price_cents integer)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); pro uuid; stu uuid; m0 timestamptz; m1 timestamptz; pkg public.coaching_packages;
begin
 if p_student is null then
  stu := actor;
  select l.professional_id into pro from public.student_professional_links l where l.student_id = actor and l.state = 'active' order by l.accepted_at desc nulls last limit 1;
  if pro is null then return; end if;
 else
  if not wellness_private.pro_has_student(actor, p_student) then raise exception using errcode = '42501', message = 'Aluno indisponível.'; end if;
  pro := actor; stu := p_student;
 end if;
 m0 := wellness_private.month_start_sp()::timestamp at time zone 'America/Sao_Paulo';
 m1 := (wellness_private.month_start_sp() + interval '1 month')::timestamp at time zone 'America/Sao_Paulo';
 select * into pkg from public.coaching_packages k where k.professional_id = pro and k.student_id = stu;
 return query select pro, (select p.display_name from public.profiles p where p.id = pro), stu, pkg.modality, pkg.sessions_month::int, pkg.note,
  (select count(*)::int from public.appointments a where a.professional_id = pro and a.student_id = stu and a.status = 'concluido' and a.starts_at >= m0 and a.starts_at < m1),
  (select count(*)::int from public.appointments a join public.session_reviews r on r.appointment_id = a.id and r.happened
    where a.professional_id = pro and a.student_id = stu and a.starts_at >= m0 and a.starts_at < m1),
  (select r.rating::int from public.coaching_month_reviews r where r.professional_id = pro and r.student_id = stu and r.month = wellness_private.month_start_sp()),
  coalesce(pkg.modality in ('semipresencial','online','offline'), false)
   and not exists (select 1 from public.coaching_month_reviews r where r.professional_id = pro and r.student_id = stu and r.month = wellness_private.month_start_sp()),
  pkg.package_id, pkg.package_name, pkg.price_cents;
end $fn$;

-- ===================== Permissões e chamadas públicas =====================
revoke all on function wellness_private.list_my_packages(), wellness_private.save_pro_package(uuid, text, text, integer, integer, text, boolean),
 wellness_private.pro_packages_of(uuid), wellness_private.assign_coaching_package(uuid, uuid, text, integer), wellness_private.coaching_package(uuid) from public, anon, authenticated;
grant execute on function wellness_private.list_my_packages(), wellness_private.save_pro_package(uuid, text, text, integer, integer, text, boolean),
 wellness_private.pro_packages_of(uuid), wellness_private.assign_coaching_package(uuid, uuid, text, integer), wellness_private.coaching_package(uuid) to authenticated;

create or replace function public.list_my_packages()
 returns table (package_id uuid, name text, modality text, price_cents integer, sessions_month integer, description text, active boolean, students integer)
 language sql stable security invoker set search_path = '' as $fn$ select * from wellness_private.list_my_packages() $fn$;
create or replace function public.save_pro_package(p_id uuid, p_name text, p_modality text, p_price_cents integer, p_sessions integer, p_description text, p_active boolean) returns uuid
 language sql security invoker set search_path = '' as $fn$ select wellness_private.save_pro_package(p_id, p_name, p_modality, p_price_cents, p_sessions, p_description, p_active) $fn$;
create or replace function public.pro_packages_of(p_pro uuid)
 returns table (package_id uuid, name text, modality text, price_cents integer, sessions_month integer, description text)
 language sql stable security invoker set search_path = '' as $fn$ select * from wellness_private.pro_packages_of(p_pro) $fn$;
create or replace function public.assign_coaching_package(p_student uuid, p_package uuid, p_note text, p_fee_due_day integer) returns void
 language sql security invoker set search_path = '' as $fn$ select wellness_private.assign_coaching_package(p_student, p_package, p_note, p_fee_due_day) $fn$;
create function public.coaching_package(p_student uuid)
 returns table (professional_id uuid, professional_name text, student_id uuid, modality text, sessions_month integer, note text,
  sessions_done integer, sessions_reviewed integer, month_rating integer, month_review_open boolean, package_id uuid, package_name text, price_cents integer)
 language sql stable security invoker set search_path = '' as $fn$ select * from wellness_private.coaching_package(p_student) $fn$;
revoke all on function public.list_my_packages(), public.save_pro_package(uuid, text, text, integer, integer, text, boolean), public.pro_packages_of(uuid),
 public.assign_coaching_package(uuid, uuid, text, integer), public.coaching_package(uuid) from public, anon, authenticated;
grant execute on function public.list_my_packages(), public.save_pro_package(uuid, text, text, integer, integer, text, boolean), public.pro_packages_of(uuid),
 public.assign_coaching_package(uuid, uuid, text, integer), public.coaching_package(uuid) to authenticated;

notify pgrst, 'reload schema';
