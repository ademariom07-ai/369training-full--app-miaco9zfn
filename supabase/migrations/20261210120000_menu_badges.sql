-- Números no menu (como o de mensagens): mostram o que é novo desde a última vez que a pessoa abriu aquela parte.
--  * Aluno: Minha agenda (agendamento feito pelo profissional, confirmado ou cancelado), Meu treino/dieta (plano novo
--    publicado), Conteúdos e e-books (conteúdo novo disponível).
--  * Parceiro: Meus alunos (pedidos de vínculo aguardando), Minha agenda (agendamento novo ou cancelado pelo aluno),
--    Treinos e dietas (treinos registrados pelos alunos), Meus conteúdos (aprovado/recusado), Radar 369 (estudos/notas novos).
--  * Admin: Aprovações, Verificações e Conteúdos (o que está aguardando análise).
-- Ao abrir a parte, o número zera (mark_menu_seen). "Meus alunos" e os do admin contam o que está pendente.
-- Também: aviso no celular quando chegam estudos novos no Radar da área do parceiro.

create table public.menu_seen (
 user_id uuid not null references public.profiles(id) on delete cascade,
 area text not null check (area in ('agenda','treino','conteudos','treinos','meus-conteudos','radar')),
 seen_at timestamptz not null default now(),
 primary key (user_id, area)
);
alter table public.menu_seen enable row level security;
revoke all on public.menu_seen from public, anon, authenticated;
grant select, insert, update, delete on public.menu_seen to service_role;

-- Quando a pessoa viu a parte pela última vez (na primeira vez, agora: começa sem números antigos).
create or replace function wellness_private.seen_at(p_user uuid, p_area text) returns timestamptz
 language plpgsql security definer set search_path = '' as $fn$
declare t timestamptz;
begin
 select m.seen_at into t from public.menu_seen m where m.user_id = p_user and m.area = p_area;
 if t is null then insert into public.menu_seen (user_id, area) values (p_user, p_area) on conflict do nothing returning seen_at into t; t := coalesce(t, now()); end if;
 return t;
end $fn$;
revoke all on function wellness_private.seen_at(uuid,text) from public, anon, authenticated;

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
  out := out || jsonb_build_object('verificacoes', (select count(*) from public.partner_verifications v where v.status = 'em_analise')
   + (select count(*) from public.account_identity i where i.status = 'em_analise'));
 end if;
 return out;
end $fn$;

create or replace function wellness_private.mark_menu_seen(p_area text) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 if p_area not in ('agenda','treino','conteudos','treinos','meus-conteudos','radar') then return; end if;
 insert into public.menu_seen (user_id, area, seen_at) values (actor, p_area, now()) on conflict (user_id, area) do update set seen_at = now();
end $fn$;

create or replace function public.menu_badges() returns jsonb language sql security invoker set search_path = '' as $$select wellness_private.menu_badges()$$;
create or replace function public.mark_menu_seen(p_area text) returns void language sql security invoker set search_path = '' as $$select wellness_private.mark_menu_seen(p_area)$$;
revoke all on function wellness_private.menu_badges(), public.menu_badges(), wellness_private.mark_menu_seen(text), public.mark_menu_seen(text) from public, anon, authenticated;
grant execute on function wellness_private.menu_badges(), public.menu_badges(), wellness_private.mark_menu_seen(text), public.mark_menu_seen(text) to authenticated;

-- Aviso no celular quando entram estudos novos no Radar da área (um aviso por rodada, não um por estudo).
create or replace function wellness_private.push_on_radar() returns trigger
 language plpgsql security definer set search_path = '' as $fn$
declare pro uuid;
begin
 if new.hidden then return null; end if;
 for pro in select a.applicant_id from public.professional_applications a join public.profiles p on p.id = a.applicant_id and p.role = 'profissional' and p.approved
  where a.status = 'approved' and a.specialty = new.specialty loop
  perform wellness_private.push_enqueue(pro, 'conteudo', 'Radar 369: estudos novos', 'Chegaram estudos novos da sua área. Ex.: ' || left(new.title_pt, 120), '/acesso#radar');
 end loop;
 return null;
end $fn$;
revoke all on function wellness_private.push_on_radar() from public, anon, authenticated;
drop trigger if exists push_radar on public.radar_items;
create trigger push_radar after insert on public.radar_items for each row execute function wellness_private.push_on_radar();

notify pgrst, 'reload schema';
