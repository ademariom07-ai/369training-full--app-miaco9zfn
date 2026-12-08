-- SQL 68: alterações de dados pessoais e profissionais passam pela aprovação do admin.
-- * PARCEIROS: nome, celular, CPF, região e vitrine viram PEDIDO. O pedido é conferido na hora (mesmas regras de antes);
--   até o admin aprovar, vale o dado atual. Registros profissionais e fotos já passavam pelo admin (SQL 65 a 67).
-- * TODOS: "Excluir minha conta" vira pedido; o admin confirma (prazo da LGPD: até 15 dias).
-- * Alunos continuam alterando nome, celular, CPF e região direto.
-- * O admin vê tudo em Verificações › Alterações de dados (com o sino). O CPF do pedido fica guardado só até a decisão.

create table if not exists public.data_change_requests (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles(id) on delete cascade,
 field text not null check (field in ('nome','celular','cpf','regiao','vitrine','excluir_conta')),
 payload jsonb not null default '{}',
 previous text check (previous is null or char_length(previous) <= 300),
 status text not null default 'pendente' check (status in ('pendente','aprovado','recusado','cancelado')),
 review_reason text check (review_reason is null or char_length(review_reason) between 3 and 300),
 created_at timestamptz not null default now(),
 reviewed_at timestamptz,
 reviewer_id uuid references public.profiles(id) on delete set null
);
create unique index if not exists data_change_requests_one_pending on public.data_change_requests(user_id, field) where status = 'pendente';
create index if not exists data_change_requests_queue on public.data_change_requests(created_at) where status = 'pendente';
alter table public.data_change_requests enable row level security;
revoke all on public.data_change_requests from public, anon, authenticated;
grant select, insert, update, delete on public.data_change_requests to service_role;

-- Parceiro mudando os próprios dados fora de um pedido aprovado: bloqueia (o app então cria o pedido).
create or replace function wellness_private.require_change_approval(p_user uuid) returns void
 language plpgsql stable security definer set search_path = '' as $fn$
begin
 if coalesce(current_setting('wellness.applying', true), '') = 'on' then return; end if;
 if exists (select 1 from public.profiles p where p.id = p_user and p.role = 'profissional') then
  raise exception using errcode = '42501', message = 'ALTERACAO_PRECISA_APROVACAO';
 end if;
end $fn$;
revoke all on function wellness_private.require_change_approval(uuid) from public, anon, authenticated;

create or replace function wellness_private.guard_profile_name() returns trigger
 language plpgsql security definer set search_path = '' as $fn$
begin
 if new.display_name is distinct from old.display_name and auth.uid() = new.id then
  perform wellness_private.require_change_approval(new.id);
 end if;
 return new;
end $fn$;
revoke all on function wellness_private.guard_profile_name() from public, anon, authenticated;
drop trigger if exists profiles_guard_name on public.profiles;
create trigger profiles_guard_name before update of display_name on public.profiles for each row execute function wellness_private.guard_profile_name();

create or replace function wellness_private.set_my_phone(p_phone text)
 returns table (phone text, phone_verified_at timestamptz) language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); v_phone text := wellness_private.normalize_signup_phone(p_phone);
begin
 perform wellness_private.require_change_approval(actor);
 if v_phone is null then raise exception using errcode = '22023', message = 'Celular inválido.'; end if;
 insert into public.account_contacts (user_id, phone) values (actor, v_phone)
 on conflict (user_id) do update set phone = excluded.phone;
 return query select c.phone, c.phone_verified_at from public.account_contacts c where c.user_id = actor;
end $fn$;

create or replace function wellness_private.set_my_cpf(p_cpf text, p_request_review boolean) returns text
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); cur public.account_identity; h text; other uuid; d text := regexp_replace(coalesce(p_cpf,''), '\D', '', 'g');
begin
 perform wellness_private.require_change_approval(actor);
 if not wellness_private.cpf_valid(d) then raise exception using errcode = '22023', message = 'CPF inválido. Confira os números.'; end if;
 h := wellness_private.cpf_hash(d);
 select * into cur from public.account_identity where user_id = actor for update;
 if found and cur.status = 'verificado' then
  if cur.cpf_hash = h then return 'verificado'; end if;
  raise exception using errcode = '42501', message = 'Seu CPF já foi confirmado. Para corrigir, fale com a equipe 369.';
 end if;
 if found and cur.status = 'em_analise' and cur.cpf_hash = h then return 'em_analise'; end if;
 select a.user_id into other from public.account_identity a where a.cpf_hash = h and a.user_id <> actor and a.status in ('verificado','em_analise') order by (a.status = 'verificado') desc limit 1;
 if other is not null and not coalesce(p_request_review, false) then
  raise exception using errcode = '23505', message = 'Este CPF já está cadastrado em outra conta. Se ele é seu, você pode pedir a análise da equipe 369.'; end if;
 insert into public.account_identity (user_id, cpf_hash, cpf_last2, status, duplicate_of)
  values (actor, h, right(d, 2), case when other is null then 'verificado' else 'em_analise' end, other)
  on conflict (user_id) do update set cpf_hash = excluded.cpf_hash, cpf_last2 = excluded.cpf_last2, status = excluded.status, duplicate_of = excluded.duplicate_of,
   review_reason = null, created_at = now(), reviewed_at = null;
 return case when other is null then 'verificado' else 'em_analise' end;
end $fn$;

create or replace function wellness_private.set_my_location(p_uf text, p_city text, p_neighborhood text, p_lat numeric, p_lng numeric)
 returns public.account_locations language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); result public.account_locations;
 v_city text := btrim(regexp_replace(coalesce(p_city,''), '\s+', ' ', 'g'));
 v_hood text := nullif(btrim(regexp_replace(coalesce(p_neighborhood,''), '\s+', ' ', 'g')), '');
begin
 perform wellness_private.require_change_approval(actor);
 if p_uf is null or upper(btrim(p_uf)) not in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')
  or char_length(v_city) not between 2 and 80 or (v_hood is not null and char_length(v_hood) not between 2 and 80)
  or (p_lat is null) <> (p_lng is null) or (p_lat is not null and (p_lat not between -34 and 6 or p_lng not between -74 and -28)) then
  raise exception using errcode = '22023', message = 'Região inválida.';
 end if;
 insert into public.account_locations (user_id, uf, city, neighborhood, lat, lng)
  values (actor, upper(btrim(p_uf)), v_city, v_hood, round(p_lat, 2), round(p_lng, 2))
 on conflict (user_id) do update set uf = excluded.uf, city = excluded.city, neighborhood = excluded.neighborhood,
  lat = excluded.lat, lng = excluded.lng, updated_at = now()
 returning * into result;
 return result;
end $fn$;

create or replace function wellness_private.save_my_showcase(p_headline text, p_bio text, p_education text, p_experience text, p_modalities text[], p_modes text[])
 returns public.professional_profiles language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); result public.professional_profiles;
 v_head text := btrim(regexp_replace(coalesce(p_headline,''), '\s+', ' ', 'g'));
 v_mods text[] := (select array_agg(distinct m order by m) from unnest(coalesce(p_modalities,'{}')) m);
 v_modes text[] := (select array_agg(distinct m order by m) from unnest(coalesce(p_modes,'{}')) m);
begin
 perform wellness_private.require_change_approval(actor);
 if not exists (select 1 from public.profiles p where p.id = actor and p.role = 'profissional' and p.approved) then
  raise exception using errcode = '42501', message = 'Vitrine disponível só para profissionais aprovados.';
 end if;
 if char_length(v_head) not between 3 and 120
  or coalesce(cardinality(v_mods),0) not between 1 and 6 or not v_mods <@ wellness_private.modality_keys()
  or coalesce(cardinality(v_modes),0) not between 1 and 2 or not v_modes <@ array['presencial','online']
  or char_length(coalesce(p_bio,'')) > 1500 or char_length(coalesce(p_education,'')) > 1000 or char_length(coalesce(p_experience,'')) > 1000 then
  raise exception using errcode = '22023', message = 'Dados inválidos.';
 end if;
 insert into public.professional_profiles (user_id, headline, bio, education, experience, modalities, modes)
  values (actor, v_head, nullif(btrim(coalesce(p_bio,'')),''), nullif(btrim(coalesce(p_education,'')),''), nullif(btrim(coalesce(p_experience,'')),''), v_mods, v_modes)
 on conflict (user_id) do update set headline = excluded.headline, bio = excluded.bio, education = excluded.education,
  experience = excluded.experience, modalities = excluded.modalities, modes = excluded.modes, updated_at = now()
 returning * into result;
 return result;
end $fn$;

-- Faz a alteração como o próprio usuário (auth.uid() = dono). Usado na conferência do pedido e na aprovação.
create or replace function wellness_private.run_data_change(p_user uuid, p_field text, p_payload jsonb) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare v_name text;
begin
 if auth.uid() is distinct from p_user then raise exception using errcode = '42501', message = 'Acesso indisponível.'; end if;
 if p_field = 'nome' then
  v_name := btrim(regexp_replace(coalesce(p_payload->>'name',''), '\s+', ' ', 'g'));
  if char_length(v_name) not between 3 and 160 or v_name !~ ' ' then raise exception using errcode = '22023', message = 'Informe nome e sobrenome.'; end if;
  update public.profiles set display_name = v_name where id = p_user;
 elsif p_field = 'celular' then
  perform wellness_private.set_my_phone(p_payload->>'phone');
 elsif p_field = 'cpf' then
  perform wellness_private.set_my_cpf(p_payload->>'cpf', coalesce((p_payload->>'review')::boolean, false));
 elsif p_field = 'regiao' then
  perform wellness_private.set_my_location(p_payload->>'uf', p_payload->>'city', p_payload->>'neighborhood', (p_payload->>'lat')::numeric, (p_payload->>'lng')::numeric);
 elsif p_field = 'vitrine' then
  perform wellness_private.save_my_showcase(p_payload->>'headline', p_payload->>'bio', p_payload->>'education', p_payload->>'experience',
   array(select jsonb_array_elements_text(coalesce(p_payload->'modalities','[]'))), array(select jsonb_array_elements_text(coalesce(p_payload->'modes','[]'))));
 else
  raise exception using errcode = '22023', message = 'Dados inválidos.';
 end if;
end $fn$;
revoke all on function wellness_private.run_data_change(uuid,text,jsonb) from public, anon, authenticated;

-- Texto curto do pedido (para o admin e para o próprio usuário). Nunca mostra o CPF inteiro.
create or replace function wellness_private.data_change_summary(p_field text, p_payload jsonb) returns text
 language sql immutable set search_path = '' as $fn$
 select left(case p_field
  when 'nome' then p_payload->>'name'
  when 'celular' then p_payload->>'phone'
  when 'cpf' then coalesce(p_payload->>'cpf_masked', 'CPF')
  when 'regiao' then concat_ws(', ', nullif(p_payload->>'neighborhood',''), (p_payload->>'city') || '/' || (p_payload->>'uf'))
  when 'vitrine' then 'Vitrine: ' || coalesce(p_payload->>'headline','')
  when 'excluir_conta' then 'Excluir a conta' || coalesce(' — motivo: ' || nullif(p_payload->>'reason',''), '')
  else p_field end, 300)
$fn$;
revoke all on function wellness_private.data_change_summary(text,jsonb) from public, anon, authenticated;

create or replace function wellness_private.request_data_change(p_field text, p_payload jsonb) returns uuid
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); v_prev text; v_payload jsonb := coalesce(p_payload, '{}'); v_id uuid; d text;
begin
 if p_field is null or p_field not in ('nome','celular','cpf','regiao','vitrine','excluir_conta') or jsonb_typeof(v_payload) <> 'object' or pg_column_size(v_payload) > 8000 then
  raise exception using errcode = '22023', message = 'Dados inválidos.'; end if;
 if p_field <> 'excluir_conta' and not exists (select 1 from public.profiles p where p.id = actor and p.role = 'profissional') then
  raise exception using errcode = '22023', message = 'Dados inválidos.'; end if;
 if p_field = 'excluir_conta' then
  if exists (select 1 from public.profiles p where p.id = actor and p.role = 'admin') then
   raise exception using errcode = '42501', message = 'Contas de administrador não podem ser excluídas por aqui.'; end if;
  if lower(btrim(coalesce(v_payload->>'confirm',''))) <> lower(coalesce((select to_jsonb(u)->>'email' from auth.users u where u.id = actor), '')) or btrim(coalesce(v_payload->>'confirm','')) = '' then
   raise exception using errcode = '22023', message = 'Para confirmar, digite exatamente o e-mail da sua conta.'; end if;
  v_payload := jsonb_build_object('reason', left(btrim(coalesce(v_payload->>'reason','')), 500));
 else
  -- Confere com as mesmas regras de sempre, sem gravar nada (a mudança é desfeita logo em seguida).
  begin
   perform set_config('wellness.applying', 'on', true);
   perform wellness_private.run_data_change(actor, p_field, v_payload);
   raise exception using errcode = 'P0001', message = '__conferido__';
  exception when others then
   perform set_config('wellness.applying', '', true);
   if sqlerrm <> '__conferido__' then raise; end if;
  end;
 end if;
 if p_field = 'cpf' then
  d := regexp_replace(coalesce(v_payload->>'cpf',''), '\D', '', 'g');
  v_payload := jsonb_build_object('cpf', d, 'cpf_masked', '***.***.***-' || right(d, 2), 'review', coalesce((v_payload->>'review')::boolean, false));
 end if;
 v_prev := case p_field
  when 'nome' then (select p.display_name from public.profiles p where p.id = actor)
  when 'celular' then (select c.phone from public.account_contacts c where c.user_id = actor)
  when 'cpf' then (select '***.***.***-' || i.cpf_last2 || ' (' || i.status || ')' from public.account_identity i where i.user_id = actor)
  when 'regiao' then (select concat_ws(', ', l.neighborhood, l.city || '/' || l.uf) from public.account_locations l where l.user_id = actor)
  when 'vitrine' then (select 'Vitrine: ' || s.headline from public.professional_profiles s where s.user_id = actor)
  else null end;
 update public.data_change_requests set status = 'cancelado', reviewed_at = now(), payload = '{}'
  where user_id = actor and field = p_field and status = 'pendente';
 insert into public.data_change_requests (user_id, field, payload, previous) values (actor, p_field, v_payload, left(v_prev, 300)) returning id into v_id;
 return v_id;
end $fn$;

create or replace function wellness_private.cancel_my_data_request(p_id uuid) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 update public.data_change_requests set status = 'cancelado', reviewed_at = now(), payload = '{}' where id = p_id and user_id = actor and status = 'pendente';
 if not found then raise exception using errcode = '42501', message = 'Pedido indisponível.'; end if;
end $fn$;

create or replace function wellness_private.my_data_requests()
 returns table (id uuid, field text, summary text, status text, review_reason text, created_at timestamptz, reviewed_at timestamptz)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 return query select d.id, d.field, case when d.status = 'pendente' then wellness_private.data_change_summary(d.field, d.payload) else null end,
  d.status, d.review_reason, d.created_at, d.reviewed_at
 from public.data_change_requests d where d.user_id = actor and d.status <> 'cancelado' order by d.created_at desc limit 10;
end $fn$;

create or replace function wellness_private.admin_list_data_requests()
 returns table (id uuid, user_id uuid, display_name text, email text, role text, field text, previous text, summary text, details jsonb, created_at timestamptz)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 return query select d.id, d.user_id, p.display_name, to_jsonb(u)->>'email', p.role, d.field, d.previous, wellness_private.data_change_summary(d.field, d.payload),
  case when d.field = 'vitrine' then d.payload else null end, d.created_at
 from public.data_change_requests d join public.profiles p on p.id = d.user_id left join auth.users u on u.id = d.user_id
 where d.status = 'pendente' order by d.created_at limit 100;
end $fn$;

-- Admin decide. Aprovar aplica a alteração como se fosse o próprio usuário (mesmas regras); excluir conta usa a exclusão padrão.
create or replace function wellness_private.admin_decide_data_request(p_id uuid, p_approve boolean, p_reason text) returns text
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin(); v_reason text := btrim(coalesce(p_reason,'')); r public.data_change_requests;
 claims text := current_setting('request.jwt.claims', true); sub text := current_setting('request.jwt.claim.sub', true); outcome text; target public.profiles;
begin
 if char_length(v_reason) not between 3 and 300 then raise exception using errcode = '22023', message = 'Informe o motivo (3 a 300 caracteres).'; end if;
 select * into r from public.data_change_requests d where d.id = p_id and d.status = 'pendente' for update;
 if not found then raise exception using errcode = '42501', message = 'Pedido indisponível.'; end if;
 if not p_approve then
  update public.data_change_requests set status = 'recusado', review_reason = v_reason, reviewed_at = now(), reviewer_id = actor, payload = '{}' where id = r.id;
  return 'recusado';
 end if;
 if r.field = 'excluir_conta' then
  select * into target from public.profiles p where p.id = r.user_id;
  update public.data_change_requests set status = 'aprovado', review_reason = v_reason, reviewed_at = now(), reviewer_id = actor, payload = '{}' where id = r.id;
  perform set_config('wellness.applying', 'on', true);
  outcome := wellness_private.erase_account(r.user_id);
  perform set_config('wellness.applying', '', true);
  insert into public.admin_actions (actor_id, action, target_id, target_name, reason)
   values (actor, case when outcome = 'excluida' then 'excluir_conta' else 'anonimizar_conta' end, r.user_id, target.display_name, left('Pedido do usuário. ' || v_reason, 500));
  delete from public.data_change_requests where user_id = r.user_id and status = 'pendente';
  return outcome;
 end if;
 perform set_config('request.jwt.claims', json_build_object('sub', r.user_id, 'role', 'authenticated', 'is_anonymous', false)::text, true);
 if coalesce(sub, '') <> '' then perform set_config('request.jwt.claim.sub', r.user_id::text, true); end if;
 perform set_config('wellness.applying', 'on', true);
 begin
  perform wellness_private.run_data_change(r.user_id, r.field, r.payload);
 exception when others then
  perform set_config('request.jwt.claims', coalesce(claims, ''), true);
  if coalesce(sub, '') <> '' then perform set_config('request.jwt.claim.sub', sub, true); end if;
  perform set_config('wellness.applying', '', true);
  raise exception using errcode = '22023', message = 'Não foi possível aplicar: ' || sqlerrm;
 end;
 perform set_config('request.jwt.claims', coalesce(claims, ''), true);
 if coalesce(sub, '') <> '' then perform set_config('request.jwt.claim.sub', sub, true); end if;
 perform set_config('wellness.applying', '', true);
 update public.data_change_requests set status = 'aprovado', review_reason = v_reason, reviewed_at = now(), reviewer_id = actor,
  payload = case when r.field = 'cpf' then r.payload - 'cpf' else r.payload end where id = r.id;
 return 'aprovado';
end $fn$;

-- "Excluir minha conta" agora cria o pedido (o app usa request_data_change; esta função antiga também só cria o pedido).
create or replace function wellness_private.delete_my_account(p_confirm text, p_reason text) returns text
 language plpgsql security definer set search_path = '' as $fn$
begin
 perform wellness_private.request_data_change('excluir_conta', jsonb_build_object('confirm', p_confirm, 'reason', p_reason));
 return 'pedido';
end $fn$;

create or replace function public.request_data_change(p_field text, p_payload jsonb) returns uuid
 language sql security invoker set search_path = '' as $$select wellness_private.request_data_change(p_field, p_payload)$$;
create or replace function public.cancel_my_data_request(p_id uuid) returns void
 language sql security invoker set search_path = '' as $$select wellness_private.cancel_my_data_request(p_id)$$;
create or replace function public.my_data_requests()
 returns table (id uuid, field text, summary text, status text, review_reason text, created_at timestamptz, reviewed_at timestamptz)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.my_data_requests()$$;
create or replace function public.admin_list_data_requests()
 returns table (id uuid, user_id uuid, display_name text, email text, role text, field text, previous text, summary text, details jsonb, created_at timestamptz)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.admin_list_data_requests()$$;
create or replace function public.admin_decide_data_request(p_id uuid, p_approve boolean, p_reason text) returns text
 language sql security invoker set search_path = '' as $$select wellness_private.admin_decide_data_request(p_id, p_approve, p_reason)$$;
revoke all on function
 wellness_private.request_data_change(text,jsonb), public.request_data_change(text,jsonb), wellness_private.cancel_my_data_request(uuid), public.cancel_my_data_request(uuid),
 wellness_private.my_data_requests(), public.my_data_requests(), wellness_private.admin_list_data_requests(), public.admin_list_data_requests(),
 wellness_private.admin_decide_data_request(uuid,boolean,text), public.admin_decide_data_request(uuid,boolean,text)
 from public, anon, authenticated;
grant execute on function
 wellness_private.request_data_change(text,jsonb), public.request_data_change(text,jsonb), wellness_private.cancel_my_data_request(uuid), public.cancel_my_data_request(uuid),
 wellness_private.my_data_requests(), public.my_data_requests(), wellness_private.admin_list_data_requests(), public.admin_list_data_requests(),
 wellness_private.admin_decide_data_request(uuid,boolean,text), public.admin_decide_data_request(uuid,boolean,text)
 to authenticated;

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
   + (select count(*) from public.data_change_requests d where d.status = 'pendente')
   + (select count(*) from public.account_identity i where i.status = 'em_analise'));
 end if;
 return out;
end $fn$;

-- Exclusão de conta apaga também os pedidos de alteração (dados pessoais).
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
    ('hydration_days','user_id'),('hydration_settings','user_id'),('challenge_participants','user_id'),('account_identity','user_id'),('partner_verifications','user_id'),('professional_registrations','user_id'),('data_change_requests','user_id'),('body_assessments','student_id'),('progress_photos','student_id'),('photo_sharing','student_id'),('push_subscriptions','user_id'),('push_prefs','user_id'),('push_queue','user_id')) v(t, col) loop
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
