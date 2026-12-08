-- SQL 66: registros profissionais aparecem no admin "Usuários" e o registro aprovado substitui o antigo.
-- * O admin vê, em cada parceiro, os registros atuais (CREF, CRP, CRN, CREFITO, artes marciais) com a situação.
-- * Quando o admin aprova um registro da área do parceiro, ele passa a ser o "registro" do pedido de parceiro
--   (o texto antigo é substituído). Registro alterado volta para análise; só depois de aprovado substitui.
-- * Número do conselho é guardado sem a UF repetida no final ("456456G/sp" → "456456G" + UF SP).

create or replace function wellness_private.registration_text(r public.professional_registrations) returns text
 language sql immutable set search_path = '' as $fn$
 select case when r.kind = 'arte_marcial' then concat_ws(' · ', r.entity || coalesce(' nº ' || r.number, ''), r.modality, r.graduation)
  else upper(r.kind) || ' ' || coalesce(r.number, '') || coalesce('/' || r.uf, '') end
$fn$;
revoke all on function wellness_private.registration_text(public.professional_registrations) from public, anon, authenticated;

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
  if v_number is not null and v_number !~ '\d' then raise exception using errcode = '22023', message = 'O nº de filiação precisa ter números (ou deixe em branco).'; end if;
  if char_length(coalesce(v_entity,'')) not between 2 and 80 or char_length(coalesce(v_modality,'')) not between 2 and 60 or char_length(coalesce(v_grad,'')) not between 2 and 60
   or char_length(coalesce(v_number,'')) > 30 then
   raise exception using errcode = '22023', message = 'Informe a federação, a modalidade e a graduação.'; end if;
 else
  -- Número sem a UF no final (ex.: "456456G/sp" vira "456456G" com UF SP), sempre em maiúsculas.
  v_number := upper(v_number);
  if v_number ~ '[ /-]+(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$' then
   v_uf := coalesce(v_uf, substring(v_number from '(..)$'));
   v_number := btrim(regexp_replace(v_number, '[ /-]+(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$', ''));
  end if;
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

-- Admin decide. Aprovado e da área do parceiro → substitui o registro do pedido de parceiro.
create or replace function wellness_private.admin_review_registration(p_id uuid, p_approve boolean, p_reason text) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin(); v_reason text := btrim(coalesce(p_reason,'')); r public.professional_registrations;
begin
 if char_length(v_reason) not between 3 and 300 then raise exception using errcode = '22023', message = 'Informe o motivo (3 a 300 caracteres).'; end if;
 update public.professional_registrations set status = case when p_approve then 'aprovado' else 'recusado' end, review_reason = v_reason, reviewed_at = now(), reviewer_id = actor
  where id = p_id and status = 'em_analise' returning * into r;
 if not found then raise exception using errcode = '42501', message = 'Análise indisponível.'; end if;
 if p_approve then
  begin
   update public.professional_applications a set credential = left(wellness_private.registration_text(r), 160), version = a.version + 1
    where a.applicant_id = r.user_id and a.status in ('pending','approved')
     and a.specialty = case r.kind when 'cref' then 'educacao_fisica' when 'crn' then 'nutricao' when 'crefito' then 'fisioterapia' when 'crp' then 'psicologia' else 'artes_marciais' end
     and a.credential is distinct from left(wellness_private.registration_text(r), 160);
  exception when others then null; -- se o texto não servir como registro do pedido, a aprovação vale mesmo assim
  end;
 end if;
end $fn$;

-- Admin "Usuários": registros atuais de uma página de usuários.
create or replace function wellness_private.admin_user_registrations(p_users uuid[])
 returns table (user_id uuid, id uuid, kind text, label text, status text, reviewed_at timestamptz)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 if coalesce(array_length(p_users, 1), 0) > 100 then raise exception using errcode = '22023', message = 'Dados inválidos.'; end if;
 return query select r.user_id, r.id, r.kind, wellness_private.registration_text(r), r.status, r.reviewed_at
  from public.professional_registrations r where r.user_id = any(p_users) order by r.user_id, r.submitted_at;
end $fn$;
create or replace function public.admin_user_registrations(p_users uuid[])
 returns table (user_id uuid, id uuid, kind text, label text, status text, reviewed_at timestamptz)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.admin_user_registrations(p_users)$$;
revoke all on function wellness_private.admin_user_registrations(uuid[]), public.admin_user_registrations(uuid[]) from public, anon, authenticated;
grant execute on function wellness_private.admin_user_registrations(uuid[]), public.admin_user_registrations(uuid[]) to authenticated;

-- Corrige os números já salvos com a UF no final.
update public.professional_registrations
 set uf = coalesce(uf, right(upper(btrim(number)), 2)),
  number = btrim(regexp_replace(upper(btrim(number)), '[ /-]+(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$', ''))
 where kind <> 'arte_marcial' and upper(btrim(number)) ~ '[ /-]+(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$';

-- Registros já aprovados antes deste SQL: o mais recente da área do parceiro passa a ser o registro do pedido.
do $sync$
declare r public.professional_registrations;
begin
 for r in select distinct on (x.user_id) x.* from public.professional_registrations x
   join public.professional_applications a on a.applicant_id = x.user_id and a.status in ('pending','approved')
    and a.specialty = case x.kind when 'cref' then 'educacao_fisica' when 'crn' then 'nutricao' when 'crefito' then 'fisioterapia' when 'crp' then 'psicologia' else 'artes_marciais' end
   where x.status = 'aprovado' order by x.user_id, x.reviewed_at desc loop
  begin
   update public.professional_applications a set credential = left(wellness_private.registration_text(r), 160), version = a.version + 1
    where a.applicant_id = r.user_id and a.credential is distinct from left(wellness_private.registration_text(r), 160);
  exception when others then null;
  end;
 end loop;
end $sync$;

notify pgrst, 'reload schema';
