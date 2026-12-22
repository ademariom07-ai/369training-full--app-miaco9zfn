-- SQL 80. Revisão do fluxo do treino — fase 2: tipo de pacote e avaliação por aula.
-- * Pacote: o profissional define, para cada aluno, o tipo de acompanhamento (presencial, semipresencial, online ou
--   offline), quantas aulas por mês estão incluídas (opcional) e uma observação. O aluno vê em "Meu acompanhamento".
-- * Avaliação por aula: depois de cada aula (confirmada ou concluída, até 30 dias), o aluno avalia com estrelas e um
--   comentário opcional, ou diz que a aula não aconteceu. Quem marca "concluída" continua sendo o profissional (é aí que
--   entra a tarifa); a avaliação do aluno é que VALIDA a aula para os pontos dos dois.
-- * Avaliação do mês: em pacote semipresencial, online ou offline, o aluno avalia o acompanhamento uma vez por mês
--   (o app pede a partir do dia 20). Vale como 1 serviço do mês para os pontos dos dois.
-- * As notas também entram na nota pública do profissional (tabela reviews).
-- * Pontos: serviços do profissional = aulas concluídas e avaliadas no mês + avaliações do mês recebidas;
--   serviços do aluno (com profissional) = aulas concluídas que ele avaliou + 1 se avaliou o acompanhamento do mês.

-- ===================== Tabelas =====================
create table if not exists public.coaching_packages (
 professional_id uuid not null references public.profiles(id) on delete cascade,
 student_id uuid not null references public.profiles(id) on delete cascade,
 modality text not null check (modality in ('presencial','semipresencial','online','offline')),
 sessions_month smallint check (sessions_month is null or sessions_month between 1 and 60),
 note text check (note is null or char_length(note) between 1 and 300),
 updated_at timestamptz not null default now(),
 primary key (professional_id, student_id)
);
create index if not exists coaching_packages_student on public.coaching_packages(student_id);

create table if not exists public.session_reviews (
 appointment_id uuid primary key references public.appointments(id) on delete cascade,
 student_id uuid not null references public.profiles(id) on delete cascade,
 professional_id uuid not null references public.profiles(id) on delete cascade,
 happened boolean not null,
 rating smallint check (rating is null or rating between 1 and 5),
 comment text check (comment is null or char_length(comment) between 1 and 500),
 created_at timestamptz not null default now(),
 check (happened = (rating is not null))
);
create index if not exists session_reviews_pro on public.session_reviews(professional_id, created_at desc);

create table if not exists public.coaching_month_reviews (
 student_id uuid not null references public.profiles(id) on delete cascade,
 professional_id uuid not null references public.profiles(id) on delete cascade,
 month date not null,
 rating smallint not null check (rating between 1 and 5),
 comment text check (comment is null or char_length(comment) between 1 and 500),
 created_at timestamptz not null default now(),
 primary key (student_id, professional_id, month)
);
create index if not exists coaching_month_reviews_pro on public.coaching_month_reviews(professional_id, month);

alter table public.coaching_packages enable row level security;
alter table public.session_reviews enable row level security;
alter table public.coaching_month_reviews enable row level security;
revoke all on public.coaching_packages, public.session_reviews, public.coaching_month_reviews from public, anon, authenticated;
grant select, insert, update, delete on public.coaching_packages, public.session_reviews, public.coaching_month_reviews to service_role;

-- Mês corrente em São Paulo (1º dia).
create or replace function wellness_private.month_start_sp() returns date
 language sql stable set search_path = '' as $fn$ select date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date $fn$;
revoke all on function wellness_private.month_start_sp() from public, anon, authenticated;

-- ===================== Pacote =====================
-- p_modality null apaga o pacote.
create or replace function wellness_private.save_coaching_package(p_student uuid, p_modality text, p_sessions integer, p_note text) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_pro(); v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
 if not wellness_private.pro_has_student(actor, p_student) then raise exception using errcode = '42501', message = 'Aluno indisponível.'; end if;
 if p_modality is null then delete from public.coaching_packages where professional_id = actor and student_id = p_student; return; end if;
 if p_modality not in ('presencial','semipresencial','online','offline') or (p_sessions is not null and p_sessions not between 1 and 60) or char_length(coalesce(v_note, '')) > 300 then
  raise exception using errcode = '22023', message = 'Confira o pacote: tipo, aulas por mês (1 a 60) e observação (até 300 letras).'; end if;
 insert into public.coaching_packages(professional_id, student_id, modality, sessions_month, note, updated_at)
  values (actor, p_student, p_modality, case when p_modality = 'offline' then null else p_sessions end, v_note, now())
  on conflict (professional_id, student_id) do update set modality = excluded.modality, sessions_month = excluded.sessions_month, note = excluded.note, updated_at = now();
 perform wellness_private.push_enqueue(p_student, 'agenda', 'Seu acompanhamento',
  'Pacote ' || case p_modality when 'presencial' then 'presencial' when 'semipresencial' then 'semipresencial' when 'online' then 'online' else 'offline (só o treino pelo app)' end || ' definido pelo seu profissional.', '/acesso#treino');
end $fn$;

-- Pacote e números do mês (aulas feitas e avaliadas, avaliação do mês). Profissional: p_student = aluno dele.
-- Aluno: p_student null (usa o profissional do vínculo ativo).
create or replace function wellness_private.coaching_package(p_student uuid)
 returns table (professional_id uuid, professional_name text, student_id uuid, modality text, sessions_month integer, note text,
  sessions_done integer, sessions_reviewed integer, month_rating integer, month_review_open boolean)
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
   and not exists (select 1 from public.coaching_month_reviews r where r.professional_id = pro and r.student_id = stu and r.month = wellness_private.month_start_sp());
end $fn$;

-- ===================== Avaliações pendentes do aluno =====================
-- kind 'aula': aulas confirmadas ou concluídas que já começaram (até 30 dias) e ainda sem avaliação.
-- kind 'mes': acompanhamento do mês (pacote semipresencial, online ou offline), a partir do dia 20, vínculo com 7 dias ou mais.
create or replace function wellness_private.my_pending_reviews()
 returns table (kind text, ref uuid, professional_id uuid, professional_name text, title text, starts_at timestamptz, month date)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
 return query
 select 'aula'::text, a.id, a.professional_id, p.display_name, a.service_name, a.starts_at, null::date
  from public.appointments a join public.profiles p on p.id = a.professional_id
  where a.student_id = actor and a.status in ('confirmado','concluido') and a.starts_at <= now() - interval '30 minutes' and a.starts_at > now() - interval '30 days'
   and not exists (select 1 from public.session_reviews r where r.appointment_id = a.id)
 union all
 select 'mes'::text, k.professional_id, k.professional_id, p.display_name, 'Acompanhamento do mês'::text, null::timestamptz, wellness_private.month_start_sp()
  from public.coaching_packages k join public.profiles p on p.id = k.professional_id
  join public.student_professional_links l on l.student_id = k.student_id and l.professional_id = k.professional_id and l.state = 'active'
  where k.student_id = actor and k.modality in ('semipresencial','online','offline') and extract(day from today) >= 20
   and coalesce(l.accepted_at, l.requested_at) <= now() - interval '7 days'
   and not exists (select 1 from public.coaching_month_reviews r where r.student_id = actor and r.professional_id = k.professional_id and r.month = wellness_private.month_start_sp())
 order by 6 nulls last
 limit 10;
end $fn$;

create or replace function wellness_private.review_session(p_appointment uuid, p_happened boolean, p_rating integer, p_comment text) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); x public.appointments; v_comment text := nullif(btrim(coalesce(p_comment, '')), ''); who text; quando text;
begin
 select * into x from public.appointments a where a.id = p_appointment and a.student_id = actor;
 if not found or x.status not in ('confirmado','concluido') or x.starts_at > now() or x.starts_at <= now() - interval '30 days' then
  raise exception using errcode = '42501', message = 'Esta aula não pode ser avaliada.'; end if;
 if exists (select 1 from public.session_reviews r where r.appointment_id = p_appointment) then
  raise exception using errcode = '22023', message = 'Você já avaliou esta aula.'; end if;
 if p_happened is null or (p_happened and (p_rating is null or p_rating not between 1 and 5)) or char_length(coalesce(v_comment, '')) > 500 then
  raise exception using errcode = '22023', message = 'Escolha de 1 a 5 estrelas (comentário até 500 letras).'; end if;
 insert into public.session_reviews(appointment_id, student_id, professional_id, happened, rating, comment)
  values (x.id, actor, x.professional_id, p_happened, case when p_happened then p_rating end, v_comment);
 who := coalesce((select split_part(p.display_name, ' ', 1) from public.profiles p where p.id = actor), 'Seu aluno');
 quando := to_char(x.starts_at at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24"h"');
 if p_happened then
  insert into public.reviews(reviewer_id, reviewee_id, direction, rating, comment) values (actor, x.professional_id, 'aluno_profissional', p_rating, v_comment);
  perform wellness_private.push_enqueue(x.professional_id, 'agenda', who || ' avaliou a aula', repeat('★', p_rating) || ' · ' || x.service_name || ' (' || quando || ')' ||
   case when x.status = 'confirmado' then '. Marque como concluída para contar nos pontos.' else '.' end, '/acesso#agenda');
 else
  perform wellness_private.push_enqueue(x.professional_id, 'agenda', who || ' disse que a aula não aconteceu', x.service_name || ' (' || quando || ')' ||
   coalesce('. ' || v_comment, '.'), '/acesso#agenda');
 end if;
end $fn$;

create or replace function wellness_private.review_coaching_month(p_pro uuid, p_rating integer, p_comment text) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); v_comment text := nullif(btrim(coalesce(p_comment, '')), ''); who text;
begin
 if not exists (select 1 from public.coaching_packages k join public.student_professional_links l on l.student_id = k.student_id and l.professional_id = k.professional_id and l.state = 'active'
   where k.student_id = actor and k.professional_id = p_pro and k.modality in ('semipresencial','online','offline')) then
  raise exception using errcode = '42501', message = 'Não há acompanhamento para avaliar.'; end if;
 if p_rating is null or p_rating not between 1 and 5 or char_length(coalesce(v_comment, '')) > 500 then
  raise exception using errcode = '22023', message = 'Escolha de 1 a 5 estrelas (comentário até 500 letras).'; end if;
 if exists (select 1 from public.coaching_month_reviews r where r.student_id = actor and r.professional_id = p_pro and r.month = wellness_private.month_start_sp()) then
  raise exception using errcode = '22023', message = 'Você já avaliou o acompanhamento deste mês.'; end if;
 insert into public.coaching_month_reviews(student_id, professional_id, month, rating, comment) values (actor, p_pro, wellness_private.month_start_sp(), p_rating, v_comment);
 insert into public.reviews(reviewer_id, reviewee_id, direction, rating, comment) values (actor, p_pro, 'aluno_profissional', p_rating, v_comment);
 who := coalesce((select split_part(p.display_name, ' ', 1) from public.profiles p where p.id = actor), 'Seu aluno');
 perform wellness_private.push_enqueue(p_pro, 'agenda', who || ' avaliou o acompanhamento do mês', repeat('★', p_rating) || coalesce(' · ' || left(v_comment, 120), ''), '/acesso#alunos');
end $fn$;

-- ===================== Pontos =====================
create or replace function wellness_private.points_of(p_user uuid, p_month date)
 returns table (audience text, tier text, coefficient numeric, services numeric, referrals integer, rating numeric, months integer, points numeric, bonus numeric)
 language plpgsql stable security definer set search_path = '' as $fn$
declare e record; c public.plan_catalog; m0 timestamptz; m1 timestamptz; created timestamptz; svc numeric := 0; refs integer; rat numeric; mon integer; pro uuid; bon numeric := 0;
 cap integer := coalesce(nullif(wellness_private.setting('pontos_teto_indicacoes', '0'), '')::int, 0); mult integer; mo date := date_trunc('month', p_month)::date;
begin
 select * into e from wellness_private.effective_plan(p_user);
 if e.audience is null or e.source = 'admin' then return; end if;
 select * into c from public.plan_catalog x where x.audience = e.audience and x.tier = e.tier;
 m0 := p_month::timestamp at time zone 'America/Sao_Paulo';
 m1 := (p_month + interval '1 month')::timestamp at time zone 'America/Sao_Paulo';
 select p.created_at into created from public.profiles p where p.id = p_user;
 rat := coalesce((select s.average from wellness_private.review_stats(p_user) s), 5);
 mon := greatest(0, (extract(year from age(least(m1, now()), created)) * 12 + extract(month from age(least(m1, now()), created)))::int) + 1;
 refs := (select count(*)::int from public.referrals r where r.referrer_id = p_user and r.created_at >= m0 and r.created_at < m1);
 mult := greatest(1, case when cap > 0 then least(refs, cap) else refs end);
 if e.tier <> 'gratis' then
  if e.audience = 'parceiro' then
   -- Aulas concluídas e avaliadas pelo aluno + avaliações do acompanhamento do mês.
   svc := coalesce(c.fixed_services, (select count(*) from public.appointments a join public.session_reviews r on r.appointment_id = a.id and r.happened
     where a.professional_id = p_user and a.status = 'concluido' and a.starts_at >= m0 and a.starts_at < m1)
    + (select count(*) from public.coaching_month_reviews r where r.professional_id = p_user and r.month = mo));
  else
   select l.professional_id into pro from public.student_professional_links l where l.student_id = p_user and l.state = 'active';
   if pro is not null then
    svc := (select count(*) from public.appointments a join public.session_reviews r on r.appointment_id = a.id and r.happened
      where a.student_id = p_user and a.professional_id = pro and a.status = 'concluido' and a.starts_at >= m0 and a.starts_at < m1)
     + (select count(*) from public.coaching_month_reviews r where r.student_id = p_user and r.professional_id = pro and r.month = mo);
   else
    svc := floor((coalesce((select sum(o.amount_cents) from public.platform_orders o where o.user_id = p_user and o.status = 'pago' and o.provider <> 'admin' and o.kind in ('plano','creditos') and o.paid_at >= m0 and o.paid_at < m1), 0)
     + coalesce((select sum(k.price_cents) from public.content_grants g join public.professional_contents k on k.id = g.content_id
        where g.user_id = p_user and k.price_cents > 0 and g.created_at >= m0 and g.created_at < m1), 0)) / 100.0);
   end if;
  end if;
 end if;
 -- Aluno: +1 por aula concluída no mês que ele pagou pelo app (Pix ou cartão: ao parceiro ou o sinal pela 369; só a reserva de R$ 1 não conta).
 if e.audience = 'aluno' then
  bon := (select count(*) from public.appointments a where a.student_id = p_user and a.status = 'concluido' and a.starts_at >= m0 and a.starts_at < m1
   and (exists (select 1 from public.payments y where y.appointment_id = a.id and y.status = 'pago')
    or exists (select 1 from public.platform_orders o where o.appointment_id = a.id and o.kind = 'agendamento' and o.status = 'pago' and o.amount_cents > coalesce(o.fee_cents, o.amount_cents))));
 end if;
 return query select e.audience, e.tier, coalesce(c.coefficient, 0), svc, refs, rat, mon,
  round(coalesce(c.coefficient, 0) * svc * mult + rat + mon + bon, 2), bon;
end $fn$;
revoke all on function wellness_private.points_of(uuid, date) from public, anon, authenticated;

-- ===================== Permissões e chamadas públicas =====================
revoke all on function wellness_private.save_coaching_package(uuid, text, integer, text), wellness_private.coaching_package(uuid), wellness_private.my_pending_reviews(),
 wellness_private.review_session(uuid, boolean, integer, text), wellness_private.review_coaching_month(uuid, integer, text) from public, anon, authenticated;
grant execute on function wellness_private.save_coaching_package(uuid, text, integer, text), wellness_private.coaching_package(uuid), wellness_private.my_pending_reviews(),
 wellness_private.review_session(uuid, boolean, integer, text), wellness_private.review_coaching_month(uuid, integer, text) to authenticated;

create or replace function public.save_coaching_package(p_student uuid, p_modality text, p_sessions integer, p_note text) returns void
 language sql security invoker set search_path = '' as $fn$ select wellness_private.save_coaching_package(p_student, p_modality, p_sessions, p_note) $fn$;
create or replace function public.coaching_package(p_student uuid)
 returns table (professional_id uuid, professional_name text, student_id uuid, modality text, sessions_month integer, note text,
  sessions_done integer, sessions_reviewed integer, month_rating integer, month_review_open boolean)
 language sql stable security invoker set search_path = '' as $fn$ select * from wellness_private.coaching_package(p_student) $fn$;
create or replace function public.my_pending_reviews()
 returns table (kind text, ref uuid, professional_id uuid, professional_name text, title text, starts_at timestamptz, month date)
 language sql stable security invoker set search_path = '' as $fn$ select * from wellness_private.my_pending_reviews() $fn$;
create or replace function public.review_session(p_appointment uuid, p_happened boolean, p_rating integer, p_comment text) returns void
 language sql security invoker set search_path = '' as $fn$ select wellness_private.review_session(p_appointment, p_happened, p_rating, p_comment) $fn$;
create or replace function public.review_coaching_month(p_pro uuid, p_rating integer, p_comment text) returns void
 language sql security invoker set search_path = '' as $fn$ select wellness_private.review_coaching_month(p_pro, p_rating, p_comment) $fn$;
revoke all on function public.save_coaching_package(uuid, text, integer, text), public.coaching_package(uuid), public.my_pending_reviews(),
 public.review_session(uuid, boolean, integer, text), public.review_coaching_month(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.save_coaching_package(uuid, text, integer, text), public.coaching_package(uuid), public.my_pending_reviews(),
 public.review_session(uuid, boolean, integer, text), public.review_coaching_month(uuid, integer, text) to authenticated;

notify pgrst, 'reload schema';
