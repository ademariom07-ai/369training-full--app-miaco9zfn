-- SQL 65: registros profissionais, fotos da verificação guardadas e vídeos curtos em arquivo.
-- 1) Registros (Meu perfil › Cadastro profissional): CREF, CRP, CRN, CREFITO (número + UF) e filiação de artes marciais
--    (federação/confederação, modalidade, graduação, nº opcional). Cada registro novo ou alterado vai para a análise do admin.
--    O mesmo número não pode estar em outra conta.
-- 2) Fotos da etapa 2 (documento, selfie, carteira do conselho): NÃO são mais apagadas depois da análise.
--    O dono vê sempre as suas. O admin só consegue abrir as fotos que estão EM ANÁLISE (envio novo ou troca);
--    depois de aprovadas, só o dono vê. Trocar fotos de um parceiro já verificado vira um pedido de troca:
--    ele continua verificado com as fotos antigas até o admin aprovar as novas.
-- 3) Vídeos do feed: além do link do YouTube, arquivo curto (MP4, WEBM, MOV; até 50 MB) num espaço privado.
--    Alunos só conseguem abrir arquivos de vídeos aprovados; pendentes, só o dono e o admin.

-- ===================== 1) Registros profissionais =====================
create table if not exists public.professional_registrations (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles(id) on delete cascade,
 kind text not null check (kind in ('cref','crp','crn','crefito','arte_marcial')),
 number text check (number is null or char_length(number) between 1 and 30),
 uf text check (uf is null or uf in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')),
 entity text check (entity is null or char_length(entity) between 2 and 80),
 modality text check (modality is null or char_length(modality) between 2 and 60),
 graduation text check (graduation is null or char_length(graduation) between 2 and 60),
 status text not null default 'em_analise' check (status in ('em_analise','aprovado','recusado')),
 review_reason text check (review_reason is null or char_length(review_reason) between 3 and 300),
 submitted_at timestamptz not null default now(),
 reviewed_at timestamptz,
 reviewer_id uuid references public.profiles(id) on delete set null
);
create index if not exists professional_registrations_user on public.professional_registrations(user_id);
create index if not exists professional_registrations_queue on public.professional_registrations(submitted_at) where status = 'em_analise';
alter table public.professional_registrations enable row level security;
revoke all on public.professional_registrations from public, anon, authenticated;
grant select, insert, update, delete on public.professional_registrations to service_role;

-- Chave de comparação (mesma regra de credential_key para os conselhos; artes marciais: entidade + número).
create or replace function wellness_private.registration_key(p_kind text, p_number text, p_entity text) returns text
 language plpgsql immutable set search_path = '' as $fn$
declare d text := ltrim(regexp_replace(coalesce(p_number,''), '\D', '', 'g'), '0');
begin
 if p_kind in ('cref','crp','crn','crefito') then
  return wellness_private.credential_key(upper(p_kind) || ' ' || coalesce(p_number,''));
 end if;
 if d = '' then return null; end if;
 return 'MA:' || upper(regexp_replace(coalesce(p_entity,''), '[^A-Za-z0-9]', '', 'g')) || ':' || d;
end $fn$;
revoke all on function wellness_private.registration_key(text,text,text) from public, anon, authenticated;

create or replace function wellness_private.save_my_registration(p_id uuid, p_kind text, p_number text, p_uf text, p_entity text, p_modality text, p_graduation text) returns uuid
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); cur public.professional_registrations; k text; new_id uuid;
 v_kind text := lower(btrim(coalesce(p_kind,'')));
 v_number text := nullif(btrim(regexp_replace(coalesce(p_number,''), '\s+', ' ', 'g')), '');
 v_uf text := nullif(upper(btrim(coalesce(p_uf,''))), '');
 v_entity text := nullif(btrim(regexp_replace(coalesce(p_entity,''), '\s+', ' ', 'g')), '');
 v_modality text := nullif(btrim(regexp_replace(coalesce(p_modality,''), '\s+', ' ', 'g')), '');
 v_grad text := nullif(btrim(regexp_replace(coalesce(p_graduation,''), '\s+', ' ', 'g')), '');
begin
 if not exists (select 1 from public.profiles p where p.id = actor and p.role = 'profissional')
  and not exists (select 1 from public.professional_applications a where a.applicant_id = actor and a.status in ('pending','approved')) then
  raise exception using errcode = '42501', message = 'Registros disponíveis para parceiros.';
 end if;
 if v_kind not in ('cref','crp','crn','crefito','arte_marcial') then raise exception using errcode = '22023', message = 'Escolha o tipo de registro.'; end if;
 if v_uf is not null and v_uf not in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO') then
  raise exception using errcode = '22023', message = 'Escolha o estado (UF).'; end if;
 if v_kind = 'arte_marcial' then
  if char_length(coalesce(v_entity,'')) not between 2 and 80 or char_length(coalesce(v_modality,'')) not between 2 and 60 or char_length(coalesce(v_grad,'')) not between 2 and 60
   or char_length(coalesce(v_number,'')) > 30 then
   raise exception using errcode = '22023', message = 'Informe a federação, a modalidade e a graduação.'; end if;
 else
  if v_number is null or v_number !~ '\d' or char_length(v_number) not between 3 and 30 then raise exception using errcode = '22023', message = 'Informe o número do registro.'; end if;
  if v_uf is null then raise exception using errcode = '22023', message = 'Escolha o estado (UF).'; end if;
  v_entity := null; v_modality := null; v_grad := null;
 end if;
 k := wellness_private.registration_key(v_kind, v_number, v_entity);
 if k is not null and (
   exists (select 1 from public.professional_registrations r where r.user_id <> actor and r.status in ('em_analise','aprovado')
    and wellness_private.registration_key(r.kind, r.number, r.entity) = k)
   or (v_kind <> 'arte_marcial' and exists (select 1 from public.professional_applications a where a.applicant_id <> actor and a.status in ('pending','approved')
    and wellness_private.credential_key(a.credential) = k))) then
  raise exception using errcode = '23505', message = 'Este registro já está cadastrado em outra conta. Se ele é seu, fale com a equipe 369.';
 end if;
 if p_id is null then
  perform 1 from public.profiles p where p.id = actor for update;
  if (select count(*) from public.professional_registrations r where r.user_id = actor) >= 6 then
   raise exception using errcode = '54000', message = 'Você pode ter até 6 registros.'; end if;
  insert into public.professional_registrations (user_id, kind, number, uf, entity, modality, graduation)
   values (actor, v_kind, v_number, v_uf, v_entity, v_modality, v_grad) returning id into new_id;
  return new_id;
 end if;
 select * into cur from public.professional_registrations r where r.id = p_id and r.user_id = actor for update;
 if not found then raise exception using errcode = '42501', message = 'Registro indisponível.'; end if;
 if cur.status <> 'recusado' and cur.kind = v_kind and cur.number is not distinct from v_number and cur.uf is not distinct from v_uf
  and cur.entity is not distinct from v_entity and cur.modality is not distinct from v_modality and cur.graduation is not distinct from v_grad then
  return cur.id;
 end if;
 update public.professional_registrations set kind = v_kind, number = v_number, uf = v_uf, entity = v_entity, modality = v_modality, graduation = v_grad,
  status = 'em_analise', review_reason = null, submitted_at = now(), reviewed_at = null, reviewer_id = null
  where id = cur.id;
 return cur.id;
end $fn$;

create or replace function wellness_private.delete_my_registration(p_id uuid) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 delete from public.professional_registrations where id = p_id and user_id = actor;
 if not found then raise exception using errcode = '42501', message = 'Registro indisponível.'; end if;
end $fn$;

create or replace function wellness_private.my_registrations()
 returns table (id uuid, kind text, number text, uf text, entity text, modality text, graduation text, status text, review_reason text, submitted_at timestamptz, reviewed_at timestamptz)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 return query select r.id, r.kind, r.number, r.uf, r.entity, r.modality, r.graduation, r.status, r.review_reason, r.submitted_at, r.reviewed_at
  from public.professional_registrations r where r.user_id = actor order by r.submitted_at;
end $fn$;

create or replace function wellness_private.admin_list_registrations()
 returns table (id uuid, user_id uuid, display_name text, email text, specialty text, application_credential text, kind text, number text, uf text,
  entity text, modality text, graduation text, submitted_at timestamptz, was_approved boolean)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 return query select r.id, r.user_id, p.display_name, to_jsonb(u)->>'email', a.specialty, a.credential, r.kind, r.number, r.uf, r.entity, r.modality, r.graduation, r.submitted_at,
  r.reviewed_at is not null
 from public.professional_registrations r join public.profiles p on p.id = r.user_id left join auth.users u on u.id = r.user_id
  left join public.professional_applications a on a.applicant_id = r.user_id
 where r.status = 'em_analise' order by r.submitted_at limit 100;
end $fn$;

create or replace function wellness_private.admin_review_registration(p_id uuid, p_approve boolean, p_reason text) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin(); v_reason text := btrim(coalesce(p_reason,''));
begin
 if char_length(v_reason) not between 3 and 300 then raise exception using errcode = '22023', message = 'Informe o motivo (3 a 300 caracteres).'; end if;
 update public.professional_registrations set status = case when p_approve then 'aprovado' else 'recusado' end, review_reason = v_reason, reviewed_at = now(), reviewer_id = actor
  where id = p_id and status = 'em_analise';
 if not found then raise exception using errcode = '42501', message = 'Análise indisponível.'; end if;
end $fn$;

create or replace function public.save_my_registration(p_id uuid, p_kind text, p_number text, p_uf text, p_entity text, p_modality text, p_graduation text) returns uuid
 language sql security invoker set search_path = '' as $$select wellness_private.save_my_registration(p_id, p_kind, p_number, p_uf, p_entity, p_modality, p_graduation)$$;
create or replace function public.delete_my_registration(p_id uuid) returns void
 language sql security invoker set search_path = '' as $$select wellness_private.delete_my_registration(p_id)$$;
create or replace function public.my_registrations()
 returns table (id uuid, kind text, number text, uf text, entity text, modality text, graduation text, status text, review_reason text, submitted_at timestamptz, reviewed_at timestamptz)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.my_registrations()$$;
create or replace function public.admin_list_registrations()
 returns table (id uuid, user_id uuid, display_name text, email text, specialty text, application_credential text, kind text, number text, uf text,
  entity text, modality text, graduation text, submitted_at timestamptz, was_approved boolean)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.admin_list_registrations()$$;
create or replace function public.admin_review_registration(p_id uuid, p_approve boolean, p_reason text) returns void
 language sql security invoker set search_path = '' as $$select wellness_private.admin_review_registration(p_id, p_approve, p_reason)$$;

-- ===================== 2) Fotos da verificação guardadas =====================
alter table public.partner_verifications
 add column if not exists pending_doc_path text,
 add column if not exists pending_selfie_path text,
 add column if not exists pending_credential_path text,
 add column if not exists pending_at timestamptz,
 add column if not exists pending_reason text check (pending_reason is null or char_length(pending_reason) between 3 and 300);

-- Admin só abre fotos que estão em análise (envio novo ou troca). Depois da decisão, só o dono.
create or replace function wellness_private.admin_can_read_verification(p_name text) returns boolean
 language sql stable security definer set search_path = '' as $fn$
 select wellness_private.is_admin_user() and exists (select 1 from public.partner_verifications v
  where (v.status = 'em_analise' and p_name in (v.doc_path, v.selfie_path, v.credential_path))
   or (v.pending_at is not null and p_name in (v.pending_doc_path, v.pending_selfie_path, v.pending_credential_path)))
$fn$;
revoke all on function wellness_private.admin_can_read_verification(text) from public, anon, authenticated;
grant execute on function wellness_private.admin_can_read_verification(text) to authenticated;

drop function if exists public.my_verification();
drop function if exists wellness_private.my_verification();
create function wellness_private.my_verification()
 returns table (cpf_status text, cpf_masked text, cpf_reason text, partner_status text, partner_reason text, partner_required boolean,
  doc_sent boolean, selfie_sent boolean, credential_sent boolean,
  doc_path text, selfie_path text, credential_path text, change_pending boolean, pending_doc_path text, pending_selfie_path text, pending_credential_path text, change_reason text)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 return query select i.status, case when i.cpf_last2 is null then null else '***.***.***-' || i.cpf_last2 end, i.review_reason,
  v.status, v.review_reason, coalesce((select s.value from wellness_private.app_settings s where s.key = 'exigir_verificacao_parceiro'), 'true') = 'true',
  v.doc_path is not null, v.selfie_path is not null, v.credential_path is not null,
  v.doc_path, v.selfie_path, v.credential_path, v.pending_at is not null, v.pending_doc_path, v.pending_selfie_path, v.pending_credential_path, v.pending_reason
 from (select actor as id) me left join public.account_identity i on i.user_id = me.id left join public.partner_verifications v on v.user_id = me.id;
end $fn$;
create function public.my_verification()
 returns table (cpf_status text, cpf_masked text, cpf_reason text, partner_status text, partner_reason text, partner_required boolean,
  doc_sent boolean, selfie_sent boolean, credential_sent boolean,
  doc_path text, selfie_path text, credential_path text, change_pending boolean, pending_doc_path text, pending_selfie_path text, pending_credential_path text, change_reason text)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.my_verification()$$;

-- Envio: primeira vez (ou depois de recusa) exige as 3 fotos. Já verificado: troca de uma ou mais fotos, em análise.
-- Retorna os caminhos que deixaram de ser usados (o app apaga esses arquivos).
drop function if exists public.submit_partner_verification(text,text,text);
drop function if exists wellness_private.submit_partner_verification(text,text,text);
create function wellness_private.submit_partner_verification(p_doc text, p_selfie text, p_credential text) returns text[]
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); pattern text; cur public.partner_verifications; keep text[]; orphans text[];
begin
 if not exists (select 1 from public.profiles p where p.id = actor and p.role = 'profissional' and p.approved) then
  raise exception using errcode = '42501', message = 'A verificação é para parceiros já aprovados na primeira etapa.'; end if;
 if not exists (select 1 from public.account_identity i where i.user_id = actor and i.status = 'verificado') then
  raise exception using errcode = '42501', message = 'Primeiro confirme seu CPF em "Meu perfil".'; end if;
 pattern := '^' || actor::text || '/[A-Za-z0-9_-]{8,64}\.(jpg|jpeg|png|webp|pdf)$';
 if (p_doc is not null and p_doc !~ pattern) or (p_selfie is not null and p_selfie !~ pattern) or (p_credential is not null and p_credential !~ pattern) then
  raise exception using errcode = '22023', message = 'Envie as três fotos.'; end if;
 select * into cur from public.partner_verifications v where v.user_id = actor for update;
 if found and cur.status = 'verificado' then
  if p_doc is null and p_selfie is null and p_credential is null then
   raise exception using errcode = '22023', message = 'Escolha ao menos uma foto para trocar.'; end if;
  keep := array[coalesce(p_doc, cur.doc_path), coalesce(p_selfie, cur.selfie_path), coalesce(p_credential, cur.credential_path), cur.doc_path, cur.selfie_path, cur.credential_path];
  orphans := array(select x from unnest(array[cur.pending_doc_path, cur.pending_selfie_path, cur.pending_credential_path]) x where x is not null and not (x = any(keep)));
  update public.partner_verifications set pending_doc_path = coalesce(p_doc, cur.doc_path), pending_selfie_path = coalesce(p_selfie, cur.selfie_path),
   pending_credential_path = coalesce(p_credential, cur.credential_path), pending_at = now(), pending_reason = null
   where user_id = actor;
  return orphans;
 end if;
 if p_doc is null or p_selfie is null or p_credential is null then raise exception using errcode = '22023', message = 'Envie as três fotos.'; end if;
 keep := array[p_doc, p_selfie, p_credential];
 orphans := case when found then array(select x from unnest(array[cur.doc_path, cur.selfie_path, cur.credential_path, cur.pending_doc_path, cur.pending_selfie_path, cur.pending_credential_path]) x
  where x is not null and not (x = any(keep))) else '{}'::text[] end;
 insert into public.partner_verifications (user_id, status, doc_path, selfie_path, credential_path) values (actor, 'em_analise', p_doc, p_selfie, p_credential)
  on conflict (user_id) do update set status = 'em_analise', doc_path = excluded.doc_path, selfie_path = excluded.selfie_path, credential_path = excluded.credential_path,
   submitted_at = now(), reviewed_at = null, reviewer_id = null, review_reason = null,
   pending_doc_path = null, pending_selfie_path = null, pending_credential_path = null, pending_at = null, pending_reason = null;
 return orphans;
end $fn$;
create function public.submit_partner_verification(p_doc text, p_selfie text, p_credential text) returns text[]
 language sql security invoker set search_path = '' as $$select wellness_private.submit_partner_verification(p_doc, p_selfie, p_credential)$$;

drop function if exists public.admin_list_partner_verifications();
drop function if exists wellness_private.admin_list_partner_verifications();
create function wellness_private.admin_list_partner_verifications()
 returns table (user_id uuid, display_name text, email text, specialty text, credential text, cpf_masked text, cpf_status text,
  doc_path text, selfie_path text, credential_path text, submitted_at timestamptz, is_change boolean)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 return query select v.user_id, p.display_name, to_jsonb(u)->>'email', a.specialty, a.credential, '***.***.***-' || i.cpf_last2, i.status,
  case when v.status = 'em_analise' then v.doc_path else v.pending_doc_path end,
  case when v.status = 'em_analise' then v.selfie_path else v.pending_selfie_path end,
  case when v.status = 'em_analise' then v.credential_path else v.pending_credential_path end,
  case when v.status = 'em_analise' then v.submitted_at else v.pending_at end,
  v.status <> 'em_analise'
 from public.partner_verifications v join public.profiles p on p.id = v.user_id left join auth.users u on u.id = v.user_id
  left join public.professional_applications a on a.applicant_id = v.user_id left join public.account_identity i on i.user_id = v.user_id
 where v.status = 'em_analise' or (v.status = 'verificado' and v.pending_at is not null)
 order by 11 limit 100;
end $fn$;
create function public.admin_list_partner_verifications()
 returns table (user_id uuid, display_name text, email text, specialty text, credential text, cpf_masked text, cpf_status text,
  doc_path text, selfie_path text, credential_path text, submitted_at timestamptz, is_change boolean)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.admin_list_partner_verifications()$$;

-- Decide. As fotos ficam guardadas (só o dono vê depois). Numa troca aprovada, as antigas deixam de ser usadas;
-- numa troca recusada, as novas. Retorna esses caminhos para o app apagar.
drop function if exists public.admin_review_partner(uuid,boolean,text);
drop function if exists wellness_private.admin_review_partner(uuid,boolean,text);
create function wellness_private.admin_review_partner(p_user uuid, p_approve boolean, p_reason text) returns text[]
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin(); v_reason text := btrim(coalesce(p_reason,'')); cur public.partner_verifications;
 olds text[]; news text[];
begin
 if char_length(v_reason) not between 3 and 300 then raise exception using errcode = '22023', message = 'Informe o motivo (3 a 300 caracteres).'; end if;
 select * into cur from public.partner_verifications v where v.user_id = p_user and (v.status = 'em_analise' or (v.status = 'verificado' and v.pending_at is not null)) for update;
 if not found then raise exception using errcode = '42501', message = 'Análise indisponível.'; end if;
 if cur.status = 'em_analise' then
  update public.partner_verifications set status = case when p_approve then 'verificado' else 'recusado' end, review_reason = v_reason, reviewed_at = now(), reviewer_id = actor
   where user_id = p_user;
  return '{}'::text[];
 end if;
 olds := array[cur.doc_path, cur.selfie_path, cur.credential_path];
 news := array[cur.pending_doc_path, cur.pending_selfie_path, cur.pending_credential_path];
 if p_approve then
  update public.partner_verifications set doc_path = cur.pending_doc_path, selfie_path = cur.pending_selfie_path, credential_path = cur.pending_credential_path,
   pending_doc_path = null, pending_selfie_path = null, pending_credential_path = null, pending_at = null, pending_reason = null,
   review_reason = v_reason, reviewed_at = now(), reviewer_id = actor
   where user_id = p_user;
  return array(select x from unnest(olds) x where x is not null and not (x = any(news)));
 end if;
 update public.partner_verifications set pending_doc_path = null, pending_selfie_path = null, pending_credential_path = null, pending_at = null, pending_reason = v_reason
  where user_id = p_user;
 return array(select x from unnest(news) x where x is not null and not (x = any(olds)));
end $fn$;
create function public.admin_review_partner(p_user uuid, p_approve boolean, p_reason text) returns text[]
 language sql security invoker set search_path = '' as $$select wellness_private.admin_review_partner(p_user, p_approve, p_reason)$$;

-- ===================== 3) Vídeos curtos em arquivo =====================
alter table public.feed_videos alter column youtube_id drop not null;
alter table public.feed_videos add column if not exists storage_path text
 check (storage_path is null or storage_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9_-]{8,64}\.(mp4|webm|mov|m4v)$');
alter table public.feed_videos drop constraint if exists feed_videos_one_source;
alter table public.feed_videos add constraint feed_videos_one_source check ((youtube_id is null) <> (storage_path is null));
create unique index if not exists feed_videos_one_live_per_file on public.feed_videos(storage_path) where storage_path is not null and status in ('pending','approved');

-- Quem pode enviar arquivo (parceiro aprovado ou admin) e quem pode abrir (aprovado no feed → qualquer membro).
create or replace function wellness_private.can_publish_feed_video() returns boolean
 language sql stable security definer set search_path = '' as $fn$
 select exists (select 1 from public.profiles p where p.id = auth.uid() and (p.role = 'admin' or p.role = 'profissional' and p.approved))
$fn$;
create or replace function wellness_private.feed_file_visible(p_name text) returns boolean
 language sql stable security definer set search_path = '' as $fn$
 select coalesce(auth.jwt()->>'is_anonymous','false') = 'false' and exists (select 1 from public.feed_videos v join public.profiles p on p.id = v.professional_id
  where v.storage_path = p_name and v.status = 'approved' and (p.role = 'admin' or p.role = 'profissional' and p.approved))
$fn$;
revoke all on function wellness_private.can_publish_feed_video(), wellness_private.feed_file_visible(text) from public, anon, authenticated;
grant execute on function wellness_private.can_publish_feed_video(), wellness_private.feed_file_visible(text) to authenticated;

create or replace function wellness_private.submit_feed_video_file(p_path text, p_title text, p_description text)
 returns public.feed_videos language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); result public.feed_videos; is_admin boolean; stored boolean := true;
 v_title text := btrim(regexp_replace(coalesce(p_title,''), '\s+', ' ', 'g'));
 v_desc text := nullif(btrim(coalesce(p_description,'')), '');
begin
 perform p.id from public.profiles p where p.id = actor for update;
 select p.role = 'admin' into is_admin from public.profiles p where p.id = actor;
 if not coalesce(is_admin, false) and not exists (select 1 from public.profiles p where p.id = actor and p.role = 'profissional' and p.approved) then
  raise exception using errcode = '42501', message = 'Envio disponível só para profissionais aprovados.';
 end if;
 if coalesce(p_path,'') !~ ('^' || actor::text || '/[A-Za-z0-9_-]{8,64}\.(mp4|webm|mov|m4v)$') then
  raise exception using errcode = '22023', message = 'Arquivo de vídeo inválido.'; end if;
 if to_regclass('storage.objects') is not null then
  execute 'select exists (select 1 from storage.objects o where o.bucket_id = ''feed-videos'' and o.name = $1)' into stored using p_path;
 end if;
 if not stored then raise exception using errcode = '22023', message = 'Arquivo de vídeo inválido.'; end if;
 if char_length(v_title) not between 3 and 120 or (v_desc is not null and char_length(v_desc) > 1000) then
  raise exception using errcode = '22023', message = 'Dados inválidos.';
 end if;
 if not is_admin and (select count(*) from public.feed_videos v where v.professional_id = actor and v.status = 'pending') >= 10 then
  raise exception using errcode = '54000', message = 'Aguarde a análise dos vídeos enviados.';
 end if;
 if exists (select 1 from public.feed_videos v where v.storage_path = p_path and v.status in ('pending','approved')) then
  raise exception using errcode = '23505', message = 'Este vídeo já foi enviado.';
 end if;
 if is_admin then
  insert into public.feed_videos (professional_id, storage_path, title, description, status, review_reason, reviewed_by, reviewed_at, approved_at)
   values (actor, p_path, v_title, v_desc, 'approved', 'Publicado pela equipe.', actor, now(), now()) returning * into result;
 else
  insert into public.feed_videos (professional_id, storage_path, title, description)
   values (actor, p_path, v_title, v_desc) returning * into result;
 end if;
 return result;
end $fn$;
create or replace function public.submit_feed_video_file(p_path text, p_title text, p_description text)
 returns setof public.feed_videos language sql security invoker set search_path = ''
 as $$select * from wellness_private.submit_feed_video_file(p_path, p_title, p_description)$$;

-- Fila do admin e feed do aluno passam a devolver também o arquivo (storage_path).
drop function if exists public.list_feed_videos_for_review(text,integer);
drop function if exists wellness_private.list_feed_videos_for_review(text,integer);
create function wellness_private.list_feed_videos_for_review(p_status text, p_page integer)
 returns table (video_id uuid, youtube_id text, title text, description text, status text, professional_id uuid,
  professional_name text, review_reason text, created_at timestamptz, storage_path text)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 if not exists (select 1 from public.profiles p where p.id = actor and p.role = 'admin') then
  raise exception using errcode = '42501', message = 'Análise indisponível.';
 end if;
 if p_status is null or p_status not in ('pending','approved') or p_page is null or p_page not between 1 and 10000 then
  raise exception using errcode = '22023', message = 'Dados inválidos.';
 end if;
 return query select v.id, v.youtube_id, v.title, v.description, v.status, v.professional_id, p.display_name, v.review_reason, v.created_at, v.storage_path
  from public.feed_videos v join public.profiles p on p.id = v.professional_id
  where v.status = p_status
  order by case when p_status = 'pending' then v.created_at end asc, v.approved_at desc nulls last, v.id
  limit 20 offset (p_page - 1) * 20;
end $fn$;
create function public.list_feed_videos_for_review(p_status text, p_page integer)
 returns table (video_id uuid, youtube_id text, title text, description text, status text, professional_id uuid,
  professional_name text, review_reason text, created_at timestamptz, storage_path text)
 language sql stable security invoker set search_path = ''
 as $$select * from wellness_private.list_feed_videos_for_review(p_status, p_page)$$;

drop function if exists public.student_video_feed(numeric,numeric,integer);
drop function if exists wellness_private.student_video_feed(numeric,numeric,integer);
create function wellness_private.student_video_feed(p_lat numeric, p_lng numeric, p_page integer)
 returns table (video_id uuid, youtube_id text, title text, description text, professional_id uuid,
  professional_name text, specialty text, uf text, city text, neighborhood text, proximity text,
  distance_km integer, published_at timestamptz, storage_path text)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); me public.account_locations;
 o_lat numeric; o_lng numeric;
begin
 if p_page is null or p_page not between 1 and 500 or (p_lat is null) <> (p_lng is null)
  or (p_lat is not null and (p_lat not between -34 and 6 or p_lng not between -74 and -28)) then
  raise exception using errcode = '22023', message = 'Dados inválidos.';
 end if;
 select * into me from public.account_locations where user_id = actor;
 o_lat := coalesce(round(p_lat, 2), me.lat); o_lng := coalesce(round(p_lng, 2), me.lng);
 return query
 with rows as (
  select v.id, v.youtube_id, v.title, v.description, v.professional_id, v.storage_path,
   case when p.role = 'admin' then 'Equipe 369 WELLNESS' else p.display_name end as display_name,
   case when p.role = 'admin' then null else
    (select a.specialty from public.professional_applications a where a.applicant_id = p.id and a.status = 'approved') end as specialty,
   l.uf, l.city, l.neighborhood, v.approved_at,
   case
    when me.user_id is null or l.user_id is null then 'outras'
    when l.uf = me.uf and wellness_private.place_key(l.city) = wellness_private.place_key(me.city)
     and me.neighborhood is not null and l.neighborhood is not null
     and wellness_private.place_key(l.neighborhood) = wellness_private.place_key(me.neighborhood) then 'bairro'
    when l.uf = me.uf and wellness_private.place_key(l.city) = wellness_private.place_key(me.city) then 'cidade'
    when l.uf = me.uf then 'estado'
    else 'outras' end as proximity,
   case when o_lat is null or l.lat is null then null else
    greatest(1, round(12742 * asin(least(1, sqrt(
     power(sin(radians((l.lat - o_lat) / 2)), 2)
     + cos(radians(o_lat)) * cos(radians(l.lat)) * power(sin(radians((l.lng - o_lng) / 2)), 2)))))::integer) end as distance_km
  from public.feed_videos v
  join public.profiles p on p.id = v.professional_id and (p.role = 'profissional' and p.approved or p.role = 'admin')
  left join public.account_locations l on l.user_id = v.professional_id and p.role = 'profissional'
  where v.status = 'approved'
 )
 select r.id, r.youtube_id, r.title, r.description, r.professional_id, r.display_name, r.specialty,
  r.uf, r.city, r.neighborhood, r.proximity, r.distance_km, r.approved_at, r.storage_path
 from rows r
 order by coalesce(r.distance_km, case r.proximity when 'bairro' then 3 when 'cidade' then 15 when 'estado' then 300 else 5000 end),
  r.approved_at desc, r.id
 limit 12 offset (p_page - 1) * 12;
end $fn$;
create function public.student_video_feed(p_lat numeric, p_lng numeric, p_page integer)
 returns table (video_id uuid, youtube_id text, title text, description text, professional_id uuid,
  professional_name text, specialty text, uf text, city text, neighborhood text, proximity text,
  distance_km integer, published_at timestamptz, storage_path text)
 language sql stable security invoker set search_path = ''
 as $$select * from wellness_private.student_video_feed(p_lat, p_lng, p_page)$$;

-- ===================== Permissões =====================
revoke all on function
 wellness_private.save_my_registration(uuid,text,text,text,text,text,text), public.save_my_registration(uuid,text,text,text,text,text,text),
 wellness_private.delete_my_registration(uuid), public.delete_my_registration(uuid),
 wellness_private.my_registrations(), public.my_registrations(),
 wellness_private.admin_list_registrations(), public.admin_list_registrations(),
 wellness_private.admin_review_registration(uuid,boolean,text), public.admin_review_registration(uuid,boolean,text),
 wellness_private.my_verification(), public.my_verification(),
 wellness_private.submit_partner_verification(text,text,text), public.submit_partner_verification(text,text,text),
 wellness_private.admin_list_partner_verifications(), public.admin_list_partner_verifications(),
 wellness_private.admin_review_partner(uuid,boolean,text), public.admin_review_partner(uuid,boolean,text),
 wellness_private.submit_feed_video_file(text,text,text), public.submit_feed_video_file(text,text,text),
 wellness_private.list_feed_videos_for_review(text,integer), public.list_feed_videos_for_review(text,integer),
 wellness_private.student_video_feed(numeric,numeric,integer), public.student_video_feed(numeric,numeric,integer)
 from public, anon, authenticated;
grant execute on function
 wellness_private.save_my_registration(uuid,text,text,text,text,text,text), public.save_my_registration(uuid,text,text,text,text,text,text),
 wellness_private.delete_my_registration(uuid), public.delete_my_registration(uuid),
 wellness_private.my_registrations(), public.my_registrations(),
 wellness_private.admin_list_registrations(), public.admin_list_registrations(),
 wellness_private.admin_review_registration(uuid,boolean,text), public.admin_review_registration(uuid,boolean,text),
 wellness_private.my_verification(), public.my_verification(),
 wellness_private.submit_partner_verification(text,text,text), public.submit_partner_verification(text,text,text),
 wellness_private.admin_list_partner_verifications(), public.admin_list_partner_verifications(),
 wellness_private.admin_review_partner(uuid,boolean,text), public.admin_review_partner(uuid,boolean,text),
 wellness_private.submit_feed_video_file(text,text,text), public.submit_feed_video_file(text,text,text),
 wellness_private.list_feed_videos_for_review(text,integer), public.list_feed_videos_for_review(text,integer),
 wellness_private.student_video_feed(numeric,numeric,integer), public.student_video_feed(numeric,numeric,integer)
 to authenticated;

-- ===================== Storage (só existe no Supabase) =====================
do $storage$
begin
 if exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'buckets') then
  -- Fotos: o admin deixa de abrir fotos já decididas.
  execute $p$drop policy if exists "verificacao: dono ou admin abre" on storage.objects$p$;
  execute $p$drop policy if exists "verificacao: dono abre; admin só em análise" on storage.objects$p$;
  execute $p$create policy "verificacao: dono abre; admin só em análise" on storage.objects for select to authenticated
   using (bucket_id = 'verificacao' and ((storage.foldername(name))[1] = auth.uid()::text or wellness_private.admin_can_read_verification(name)))$p$;
  -- Vídeos curtos do feed (privado; até 50 MB).
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
   values ('feed-videos', 'feed-videos', false, 52428800, array['video/mp4','video/webm','video/quicktime','video/x-m4v'])
   on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
  execute $p$drop policy if exists "feed-videos: parceiro envia na própria pasta" on storage.objects$p$;
  execute $p$drop policy if exists "feed-videos: dono, admin ou aprovado abre" on storage.objects$p$;
  execute $p$drop policy if exists "feed-videos: dono ou admin apaga" on storage.objects$p$;
  execute $p$create policy "feed-videos: parceiro envia na própria pasta" on storage.objects for insert to authenticated
   with check (bucket_id = 'feed-videos' and (storage.foldername(name))[1] = auth.uid()::text and wellness_private.can_publish_feed_video())$p$;
  execute $p$create policy "feed-videos: dono, admin ou aprovado abre" on storage.objects for select to authenticated
   using (bucket_id = 'feed-videos' and ((storage.foldername(name))[1] = auth.uid()::text or wellness_private.is_admin_user() or wellness_private.feed_file_visible(name)))$p$;
  execute $p$create policy "feed-videos: dono ou admin apaga" on storage.objects for delete to authenticated
   using (bucket_id = 'feed-videos' and ((storage.foldername(name))[1] = auth.uid()::text or wellness_private.is_admin_user()))$p$;
 end if;
end $storage$;

-- ===================== Aviso do admin (Verificações) =====================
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
   + (select count(*) from public.professional_registrations r where r.status = 'em_analise')
   + (select count(*) from public.account_identity i where i.status = 'em_analise'));
 end if;
 return out;
end $fn$;

-- Exclusão/anonimização de conta apaga também os registros profissionais.
create or replace function wellness_private.erase_account(p_user uuid) returns text
 language plpgsql security definer set search_path = '' as $fn$
declare outcome text; t text; col text;
begin
 -- Configurações do parceiro (sem valor de histórico).
 if to_regclass('public.professional_availability_days') is not null then delete from public.professional_availability_days where professional_id = p_user; end if;
 if to_regclass('public.professional_booking_terms') is not null then delete from public.professional_booking_terms where professional_id = p_user; end if;
 begin
  delete from auth.users where id = p_user;
  outcome := 'excluida';
 exception when foreign_key_violation then
  outcome := 'anonimizada';
 end;
 if outcome = 'anonimizada' then
  -- Mantém só o que precisa ficar (financeiro/histórico), sem dados pessoais.
  update public.profiles set display_name = 'Conta excluída', approved = false, role = case when role = 'profissional' then 'profissional' else 'aluno' end where id = p_user;
  -- Dados pessoais (cada tabela só se existir no banco).
  for t, col in select * from (values ('account_contacts','user_id'),('account_locations','user_id'),('account_goals','user_id'),('professional_profiles','user_id'),
    ('hydration_days','user_id'),('hydration_settings','user_id'),('challenge_participants','user_id'),('account_identity','user_id'),('partner_verifications','user_id'),('professional_registrations','user_id'),('body_assessments','student_id'),('progress_photos','student_id'),('photo_sharing','student_id'),('push_subscriptions','user_id'),('push_prefs','user_id'),('push_queue','user_id')) v(t, col) loop
   if to_regclass('public.' || t) is not null then execute format('delete from public.%I where %I = $1', t, col) using p_user; end if;
  end loop;
  if to_regclass('public.reviews') is not null then delete from public.reviews where reviewer_id = p_user or reviewee_id = p_user; end if;
  update public.student_professional_links set state = 'revoked', revoked_at = coalesce(revoked_at, now())
   where (student_id = p_user or professional_id = p_user) and state <> 'revoked';
  if to_regclass('public.professional_contents') is not null then update public.professional_contents set status = 'arquivado', updated_at = now() where owner_id = p_user and status <> 'arquivado'; end if;
  if to_regclass('public.challenges') is not null then update public.challenges set status = 'arquivado' where owner_id = p_user and status <> 'arquivado'; end if;
  if to_regclass('public.feed_videos') is not null then update public.feed_videos set status = 'removed' where professional_id = p_user and status in ('pending','approved'); end if;
  -- Bloqueia o login e libera o e-mail (só existe no Supabase; ignorado onde as colunas não existirem).
  begin
   if exists (select 1 from information_schema.columns where table_schema = 'auth' and table_name = 'users' and column_name = 'banned_until') then
    execute 'update auth.users set banned_until = ''infinity'' where id = $1' using p_user;
   end if;
   execute 'update auth.users set email = $2 where id = $1' using p_user, 'excluida-' || p_user::text || '@conta-excluida.invalid';
   if to_regclass('auth.identities') is not null then execute 'delete from auth.identities where user_id = $1' using p_user; end if;
   if to_regclass('auth.sessions') is not null then execute 'delete from auth.sessions where user_id = $1' using p_user; end if;
  exception when others then
   outcome := 'anonimizada_sem_bloqueio';
  end;
 end if;
 return outcome;
end $fn$;

notify pgrst, 'reload schema';
