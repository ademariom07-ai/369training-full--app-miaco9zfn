-- SQL 82. Fase 3 do fluxo do treino: painel do profissional.
-- * pro_coaching_overview: um resumo por aluno ativo (pacote, aulas do mês, avaliações, mensalidade atrasada).
-- * pro_sessions_to_close: aulas dos últimos 30 dias que já passaram e ainda estão "confirmadas" (falta marcar
--   concluída ou faltou), com o que o aluno disse na avaliação; e aulas concluídas que o aluno ainda não avaliou.
-- Só leitura: as ações usam as funções que já existem (pro_set_appointment, assign_coaching_package).

create or replace function wellness_private.pro_coaching_overview()
 returns table (student_id uuid, student_name text, package_id uuid, package_name text, modality text, sessions_month integer,
  sessions_done integer, sessions_reviewed integer, to_close integer, awaiting_review integer, missed_reported integer,
  month_rating integer, month_review_due boolean, late_charges integer, last_rating integer)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_pro(); mo date := wellness_private.month_start_sp(); m0 timestamptz; m1 timestamptz;
begin
 m0 := mo::timestamp at time zone 'America/Sao_Paulo';
 m1 := (mo + interval '1 month')::timestamp at time zone 'America/Sao_Paulo';
 return query
 select l.student_id, coalesce(p.display_name, 'Aluno'), k.package_id, k.package_name, k.modality, k.sessions_month::int,
  (select count(*)::int from public.appointments a where a.professional_id = actor and a.student_id = l.student_id and a.status = 'concluido' and a.starts_at >= m0 and a.starts_at < m1),
  (select count(*)::int from public.appointments a join public.session_reviews r on r.appointment_id = a.id and r.happened
    where a.professional_id = actor and a.student_id = l.student_id and a.status = 'concluido' and a.starts_at >= m0 and a.starts_at < m1),
  (select count(*)::int from public.appointments a where a.professional_id = actor and a.student_id = l.student_id and a.status = 'confirmado'
    and a.starts_at <= now() and a.starts_at > now() - interval '30 days'),
  (select count(*)::int from public.appointments a where a.professional_id = actor and a.student_id = l.student_id and a.status = 'concluido'
    and a.starts_at > now() - interval '30 days' and not exists (select 1 from public.session_reviews r where r.appointment_id = a.id)),
  (select count(*)::int from public.appointments a join public.session_reviews r on r.appointment_id = a.id and not r.happened
    where a.professional_id = actor and a.student_id = l.student_id and a.starts_at >= m0 and a.starts_at < m1),
  (select r.rating::int from public.coaching_month_reviews r where r.professional_id = actor and r.student_id = l.student_id and r.month = mo),
  coalesce(k.modality in ('semipresencial','online','offline'), false)
   and not exists (select 1 from public.coaching_month_reviews r where r.professional_id = actor and r.student_id = l.student_id and r.month = mo),
  (select count(*)::int from public.coaching_charges c where c.professional_id = actor and c.student_id = l.student_id and c.status = 'aberta' and c.due_on < wellness_private.today_sp()),
  (select r.rating::int from public.session_reviews r where r.professional_id = actor and r.student_id = l.student_id and r.happened order by r.created_at desc limit 1)
 from public.student_professional_links l
 left join public.profiles p on p.id = l.student_id
 left join public.coaching_packages k on k.professional_id = actor and k.student_id = l.student_id
 where l.professional_id = actor and l.state = 'active'
 order by p.display_name;
end $fn$;

create or replace function wellness_private.pro_sessions_to_close()
 returns table (appointment_id uuid, student_id uuid, student_name text, service_name text, starts_at timestamptz, status text,
  review_happened boolean, review_rating integer, review_comment text)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_pro();
begin
 return query
 select a.id, a.student_id, coalesce(p.display_name, 'Aluno'), a.service_name, a.starts_at, a.status, r.happened, r.rating::int, r.comment
  from public.appointments a
  left join public.profiles p on p.id = a.student_id
  left join public.session_reviews r on r.appointment_id = a.id
  where a.professional_id = actor and a.starts_at <= now() and a.starts_at > now() - interval '30 days'
   and (a.status = 'confirmado' or (a.status = 'concluido' and r.appointment_id is null))
  order by (a.status = 'confirmado') desc, a.starts_at desc
  limit 50;
end $fn$;

revoke all on function wellness_private.pro_coaching_overview(), wellness_private.pro_sessions_to_close() from public, anon, authenticated;
grant execute on function wellness_private.pro_coaching_overview(), wellness_private.pro_sessions_to_close() to authenticated;

create or replace function public.pro_coaching_overview()
 returns table (student_id uuid, student_name text, package_id uuid, package_name text, modality text, sessions_month integer,
  sessions_done integer, sessions_reviewed integer, to_close integer, awaiting_review integer, missed_reported integer,
  month_rating integer, month_review_due boolean, late_charges integer, last_rating integer)
 language sql stable security invoker set search_path = '' as $fn$ select * from wellness_private.pro_coaching_overview() $fn$;
create or replace function public.pro_sessions_to_close()
 returns table (appointment_id uuid, student_id uuid, student_name text, service_name text, starts_at timestamptz, status text,
  review_happened boolean, review_rating integer, review_comment text)
 language sql stable security invoker set search_path = '' as $fn$ select * from wellness_private.pro_sessions_to_close() $fn$;
revoke all on function public.pro_coaching_overview(), public.pro_sessions_to_close() from public, anon, authenticated;
grant execute on function public.pro_coaching_overview(), public.pro_sessions_to_close() to authenticated;

notify pgrst, 'reload schema';
