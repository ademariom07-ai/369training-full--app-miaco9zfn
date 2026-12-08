-- SQL 67: excluir registro aprovado passa pela equipe 369.
-- * Registro APROVADO: "excluir" vira pedido de exclusão (aparece em Verificações e no sino do admin).
--   O admin confirma → o registro sai e, se era o registro do pedido de parceiro, ele é trocado por outro
--   registro aprovado da mesma área ou marcado como "excluído pelo parceiro". O admin mantém → volta a aprovado.
-- * Registro em análise ou recusado: apaga na hora, como antes.
-- * Corrige quem já apagou um registro aprovado e ainda aparecia com ele em Usuários.

alter table public.professional_registrations drop constraint if exists professional_registrations_status_check;
alter table public.professional_registrations add constraint professional_registrations_status_check check (status in ('em_analise','aprovado','recusado','exclusao'));

-- Depois que um registro sai: o registro do pedido de parceiro passa para outro aprovado da área, ou fica marcado sem registro.
create or replace function wellness_private.refresh_application_credential(p_user uuid, p_removed text) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare a public.professional_applications; other public.professional_registrations; v_new text;
begin
 select * into a from public.professional_applications x where x.applicant_id = p_user and x.status in ('pending','approved');
 if not found or a.credential is distinct from left(p_removed, 160) then return; end if;
 select * into other from public.professional_registrations r where r.user_id = p_user and r.status = 'aprovado'
  and case r.kind when 'cref' then 'educacao_fisica' when 'crn' then 'nutricao' when 'crefito' then 'fisioterapia' when 'crp' then 'psicologia' else 'artes_marciais' end = a.specialty order by r.reviewed_at desc nulls last limit 1;
 v_new := case when other.id is not null then left(wellness_private.registration_text(other), 160)
  else 'Excluído pelo parceiro (sem registro ativo) #' || p_user::text end;
 begin
  update public.professional_applications x set credential = v_new, version = x.version + 1 where x.applicant_id = p_user;
 exception when others then null;
 end;
end $fn$;
revoke all on function wellness_private.refresh_application_credential(uuid,text) from public, anon, authenticated;

create or replace function wellness_private.delete_my_registration(p_id uuid) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); cur public.professional_registrations;
begin
 select * into cur from public.professional_registrations r where r.id = p_id and r.user_id = actor for update;
 if not found then raise exception using errcode = '42501', message = 'Registro indisponível.'; end if;
 if cur.status in ('aprovado','exclusao') then
  update public.professional_registrations set status = 'exclusao', review_reason = null, submitted_at = now() where id = cur.id;
  return;
 end if;
 delete from public.professional_registrations where id = cur.id;
end $fn$;

drop function if exists public.admin_list_registrations();
drop function if exists wellness_private.admin_list_registrations();
create function wellness_private.admin_list_registrations()
 returns table (id uuid, user_id uuid, display_name text, email text, specialty text, application_credential text, kind text, number text, uf text,
  entity text, modality text, graduation text, submitted_at timestamptz, was_approved boolean, action text)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 return query select r.id, r.user_id, p.display_name, to_jsonb(u)->>'email', a.specialty, a.credential, r.kind, r.number, r.uf, r.entity, r.modality, r.graduation, r.submitted_at,
  r.reviewed_at is not null, case when r.status = 'exclusao' then 'exclusao' else 'analise' end
 from public.professional_registrations r join public.profiles p on p.id = r.user_id left join auth.users u on u.id = r.user_id
  left join public.professional_applications a on a.applicant_id = r.user_id
 where r.status in ('em_analise','exclusao') order by r.submitted_at limit 100;
end $fn$;
create function public.admin_list_registrations()
 returns table (id uuid, user_id uuid, display_name text, email text, specialty text, application_credential text, kind text, number text, uf text,
  entity text, modality text, graduation text, submitted_at timestamptz, was_approved boolean, action text)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.admin_list_registrations()$$;
revoke all on function wellness_private.admin_list_registrations(), public.admin_list_registrations() from public, anon, authenticated;
grant execute on function wellness_private.admin_list_registrations(), public.admin_list_registrations() to authenticated;

-- Admin decide. Pedido de exclusão: aprovar = excluir; recusar = o registro continua aprovado.
create or replace function wellness_private.admin_review_registration(p_id uuid, p_approve boolean, p_reason text) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin(); v_reason text := btrim(coalesce(p_reason,'')); r public.professional_registrations;
begin
 if char_length(v_reason) not between 3 and 300 then raise exception using errcode = '22023', message = 'Informe o motivo (3 a 300 caracteres).'; end if;
 select * into r from public.professional_registrations x where x.id = p_id and x.status in ('em_analise','exclusao') for update;
 if not found then raise exception using errcode = '42501', message = 'Análise indisponível.'; end if;
 if r.status = 'exclusao' then
  if p_approve then
   delete from public.professional_registrations where id = r.id;
   perform wellness_private.refresh_application_credential(r.user_id, wellness_private.registration_text(r));
  else
   update public.professional_registrations set status = 'aprovado', review_reason = v_reason, reviewed_at = now(), reviewer_id = actor where id = r.id;
  end if;
  return;
 end if;
 update public.professional_registrations set status = case when p_approve then 'aprovado' else 'recusado' end, review_reason = v_reason, reviewed_at = now(), reviewer_id = actor
  where id = r.id returning * into r;
 if p_approve then
  begin
   update public.professional_applications a set credential = left(wellness_private.registration_text(r), 160), version = a.version + 1
    where a.applicant_id = r.user_id and a.status in ('pending','approved') and a.specialty = case r.kind when 'cref' then 'educacao_fisica' when 'crn' then 'nutricao' when 'crefito' then 'fisioterapia' when 'crp' then 'psicologia' else 'artes_marciais' end
     and a.credential is distinct from left(wellness_private.registration_text(r), 160);
  exception when others then null;
  end;
 end if;
end $fn$;

create or replace function wellness_private.menu_badges() returns jsonb
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); p public.profiles; out jsonb := '{}'; t timestamptz; area text;
begin
 select * into p from public.profiles x where x.id = actor;
 if p.role = 'aluno' then
  t := wellness_private.seen_at(actor, 'agenda');
  out := out || jsonb_build_object('agenda', (select count(*) from public.appointments a where a.student_id = actor and (
   (a.origin <> 'aluno' and a.created_at > t)
   or (a.updated_at > t and a.updated_at > a.created_at + interval '2 seconds' and a.status in ('confirmado','cancelado') and a.cancelled_by is distinct from actor))));
  t := wellness_private.seen_at(actor, 'treino');
  out := out || jsonb_build_object('treino', (select count(*) from public.routine_plans r where r.student_id = actor and r.status = 'publicado' and r.published_at > t));
  t := wellness_private.seen_at(actor, 'conteudos');
  out := out || jsonb_build_object('conteudos', (select count(*) from (select 1 from public.professional_contents c where c.status = 'publicado' and c.published_at > t and c.owner_id <> actor
   and wellness_private.content_visible(c, actor) limit 99) x));
 elsif p.role = 'profissional' and p.approved then
  out := out || jsonb_build_object('alunos', (select count(*) from public.student_professional_links k where k.professional_id = actor and k.state = 'pending'));
  t := wellness_private.seen_at(actor, 'agenda');
  out := out || jsonb_build_object('agenda', (select count(*) from public.appointments a where a.professional_id = actor and (
   (a.origin = 'aluno' and a.created_at > t) or (a.status = 'cancelado' and a.cancelled_by = a.student_id and a.updated_at > t))));
  t := wellness_private.seen_at(actor, 'treinos');
  out := out || jsonb_build_object('treinos', (select count(*) from public.routine_sessions s where s.created_at > t
   and exists (select 1 from public.student_professional_links k where k.student_id = s.student_id and k.professional_id = actor and k.state = 'active')));
  t := wellness_private.seen_at(actor, 'meus-conteudos');
  out := out || jsonb_build_object('meus-conteudos', (select count(*) from public.professional_contents c where c.owner_id = actor and c.status in ('publicado','recusado') and c.updated_at > t and c.updated_at > c.created_at + interval '2 seconds'));
  t := wellness_private.seen_at(actor, 'radar');
  area := (select a.specialty from public.professional_applications a where a.applicant_id = actor and a.status = 'approved');
  out := out || jsonb_build_object('radar', (select count(*) from public.radar_items i where i.specialty = area and not i.hidden and i.created_at > t)
   + (select count(*) from public.radar_notes n where n.specialty in ('todas', area) and not n.hidden and n.created_at > t));
 elsif p.role = 'admin' then
  out := out || jsonb_build_object('aprovacoes', (select count(*) from public.professional_applications a where a.status = 'pending'));
  out := out || jsonb_build_object('conteudos-admin', (select count(*) from public.professional_contents c where c.status = 'em_analise'));
  out := out || jsonb_build_object('verificacoes', (select count(*) from public.partner_verifications v where v.status = 'em_analise' or v.pending_at is not null)
   + (select count(*) from public.professional_registrations r where r.status in ('em_analise','exclusao'))
   + (select count(*) from public.account_identity i where i.status = 'em_analise'));
 end if;
 return out;
end $fn$;

-- Quem já apagou um registro aprovado (antes deste SQL) e ainda aparecia com ele: só contas que usam os registros,
-- cujo registro do pedido tem o formato gerado pelo app ("CREF 123/SP") e não existe mais na lista.
do $fix$
declare a public.professional_applications;
begin
 for a in select x.* from public.professional_applications x where x.status in ('pending','approved')
   and x.credential ~ '^(CREF|CRP|CRN|CREFITO) [^ ]+$'
   and exists (select 1 from public.professional_registrations r where r.user_id = x.applicant_id)
   and not exists (select 1 from public.professional_registrations r where r.user_id = x.applicant_id and wellness_private.registration_text(r) = x.credential) loop
  perform wellness_private.refresh_application_credential(a.applicant_id, a.credential);
 end loop;
end $fix$;

notify pgrst, 'reload schema';
