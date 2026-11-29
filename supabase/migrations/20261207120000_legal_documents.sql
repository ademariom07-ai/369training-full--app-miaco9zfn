-- Termos de uso, Política de Privacidade e consentimentos (LGPD) com ACEITE ÚNICO, configurável no admin,
-- e o "Agente jurídico" (IA) que acompanha leis, normas e decisões e SUGERE mudanças (nunca publica sozinho).
--
-- Como funciona:
--  * Documentos versionados (legal_documents). Cada documento tem no máximo 1 rascunho e 1 versão publicada.
--    Publicar arquiva a versão anterior. Rascunho com "[PREENCHER" não pode ser publicado.
--  * Aceite único (legal_bundles): para cada perfil (aluno, parceiro) o admin escolhe quais documentos entram.
--    A pessoa vê todos juntos e aceita UMA vez. Quando um documento do pacote é publicado com "exigir novo aceite"
--    (ou o pacote muda), a versão do pacote sobe e todos aceitam de novo no próximo acesso.
--  * Registro do aceite (legal_acceptances): quem, quando, versão do pacote e de cada documento. Prova do consentimento.
--  * Agente jurídico (legal_agent_reports): a Edge Function "juridico" pesquisa fontes oficiais e grava um relatório
--    com achados (com link) e sugestões de texto. O admin decide o que vira rascunho e o que publica.
--  * Os documentos iniciais entram como RASCUNHO: o aceite só começa a ser pedido depois que o admin revisar e publicar.

create table public.legal_documents (
 id uuid primary key default gen_random_uuid(),
 slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 60),
 title text not null check (char_length(title) between 3 and 150),
 audience text not null check (audience in ('todos','aluno','parceiro')),
 version integer not null check (version >= 1),
 body text not null check (char_length(body) between 50 and 80000),
 changes text check (changes is null or char_length(changes) <= 1000),
 status text not null default 'rascunho' check (status in ('rascunho','publicado','arquivado')),
 origin text not null default 'admin' check (origin in ('admin','agente','inicial')),
 created_by uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 published_at timestamptz,
 unique (slug, version)
);
create unique index legal_documents_one_published on public.legal_documents(slug) where status = 'publicado';
create unique index legal_documents_one_draft on public.legal_documents(slug) where status = 'rascunho';

create table public.legal_bundles (
 role text primary key check (role in ('aluno','parceiro')),
 slugs text[] not null default '{}' check (cardinality(slugs) <= 8),
 intro text check (intro is null or char_length(intro) <= 600),
 version integer not null default 0 check (version >= 0),
 updated_at timestamptz not null default now()
);

create table public.legal_acceptances (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles(id) on delete cascade,
 role text not null check (role in ('aluno','parceiro')),
 bundle_version integer not null check (bundle_version >= 1),
 documents jsonb not null,
 user_agent text check (user_agent is null or char_length(user_agent) <= 300),
 accepted_at timestamptz not null default now(),
 unique (user_id, role, bundle_version)
);
create index legal_acceptances_user on public.legal_acceptances(user_id, accepted_at desc);

create table public.legal_agent_reports (
 id uuid primary key default gen_random_uuid(),
 status text not null default 'processando' check (status in ('processando','novo','visto','descartado','erro')),
 summary text check (summary is null or char_length(summary) <= 4000),
 findings jsonb not null default '[]',
 proposals jsonb not null default '[]',
 sources jsonb not null default '[]',
 error text check (error is null or char_length(error) <= 500),
 model text check (model is null or char_length(model) <= 60),
 requested_by uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default now(),
 finished_at timestamptz
);
create index legal_agent_reports_list on public.legal_agent_reports(created_at desc);

alter table public.legal_documents enable row level security;
alter table public.legal_bundles enable row level security;
alter table public.legal_acceptances enable row level security;
alter table public.legal_agent_reports enable row level security;
revoke all on public.legal_documents, public.legal_bundles, public.legal_acceptances, public.legal_agent_reports from public, anon, authenticated;
grant select, insert, update, delete on public.legal_documents, public.legal_bundles, public.legal_acceptances, public.legal_agent_reports to service_role;

-- Perfil do aceite: aluno → 'aluno'; profissional (parceiro aprovado) → 'parceiro'; admin não aceita.
create or replace function wellness_private.legal_role(p_user uuid) returns text
 language sql stable security definer set search_path = '' as $fn$
 select case p.role when 'aluno' then 'aluno' when 'profissional' then 'parceiro' end from public.profiles p where p.id = p_user
$fn$;
revoke all on function wellness_private.legal_role(uuid) from public, anon, authenticated;

-- Situação do aceite de quem está logado. documents: documentos PUBLICADOS do pacote, na ordem escolhida pelo admin.
create or replace function wellness_private.my_legal_status()
 returns table (role text, bundle_version integer, required boolean, intro text, last_accepted_at timestamptz, documents jsonb)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); r text := wellness_private.legal_role(actor); b public.legal_bundles; docs jsonb; last_at timestamptz;
begin
 if r is null then return query select null::text, 0, false, null::text, null::timestamptz, '[]'::jsonb; return; end if;
 select * into b from public.legal_bundles x where x.role = r;
 select coalesce(jsonb_agg(jsonb_build_object('slug', d.slug, 'title', d.title, 'version', d.version, 'body', d.body, 'changes', d.changes, 'published_at', d.published_at) order by s.ord), '[]')
  into docs from unnest(coalesce(b.slugs, '{}'::text[])) with ordinality s(slug, ord) join public.legal_documents d on d.slug = s.slug and d.status = 'publicado';
 select max(a.accepted_at) into last_at from public.legal_acceptances a where a.user_id = actor and a.role = r;
 return query select r, coalesce(b.version, 0),
  coalesce(b.version, 0) > 0 and jsonb_array_length(docs) > 0
   and not exists (select 1 from public.legal_acceptances a where a.user_id = actor and a.role = r and a.bundle_version = b.version),
  b.intro, last_at, docs;
end $fn$;

-- Aceite único: grava a versão do pacote e de cada documento. Só aceita a versão atual.
create or replace function wellness_private.accept_legal(p_bundle_version integer, p_user_agent text) returns timestamptz
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); r text := wellness_private.legal_role(actor); b public.legal_bundles; docs jsonb; result timestamptz;
begin
 if r is null then raise exception using errcode = '22023', message = 'Não há termos para aceitar neste perfil.'; end if;
 select * into b from public.legal_bundles x where x.role = r;
 if not found or b.version < 1 or p_bundle_version is distinct from b.version then
  raise exception using errcode = '40001', message = 'Os termos foram atualizados. Abra de novo para ler a versão atual.'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('slug', d.slug, 'version', d.version) order by s.ord), '[]')
  into docs from unnest(b.slugs) with ordinality s(slug, ord) join public.legal_documents d on d.slug = s.slug and d.status = 'publicado';
 if jsonb_array_length(docs) = 0 then raise exception using errcode = '22023', message = 'Não há termos para aceitar neste perfil.'; end if;
 insert into public.legal_acceptances (user_id, role, bundle_version, documents, user_agent)
  values (actor, r, b.version, docs, left(nullif(btrim(coalesce(p_user_agent,'')), ''), 300))
  on conflict (user_id, role, bundle_version) do nothing;
 select a.accepted_at into result from public.legal_acceptances a where a.user_id = actor and a.role = r and a.bundle_version = b.version;
 return result;
end $fn$;

-- Página pública (/termos): documentos publicados, sem login.
create or replace function public.legal_public_docs()
 returns table (slug text, title text, audience text, version integer, body text, published_at timestamptz)
 language sql stable security definer set search_path = '' as $fn$
 select d.slug, d.title, d.audience, d.version, d.body, d.published_at from public.legal_documents d where d.status = 'publicado'
 order by case d.slug when 'termos-de-uso' then 1 when 'termos-do-parceiro' then 2 when 'politica-de-privacidade' then 3 when 'consentimento-dados-saude' then 4 else 5 end, d.title
$fn$;
revoke all on function public.legal_public_docs() from public;
grant execute on function public.legal_public_docs() to anon, authenticated;

-- Sobe a versão dos pacotes que contêm o documento (todos aceitam de novo).
create or replace function wellness_private.legal_bump(p_slug text) returns void
 language sql security definer set search_path = '' as $fn$
 update public.legal_bundles set version = version + 1, updated_at = now() where p_slug = any(slugs)
$fn$;
revoke all on function wellness_private.legal_bump(text) from public, anon, authenticated;

-- ADMIN
create or replace function wellness_private.admin_list_legal()
 returns table (doc_id uuid, slug text, title text, audience text, version integer, status text, origin text, changes text, body text,
  created_at timestamptz, updated_at timestamptz, published_at timestamptz)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 return query select d.id, d.slug, d.title, d.audience, d.version, d.status, d.origin, d.changes, d.body, d.created_at, d.updated_at, d.published_at
  from public.legal_documents d order by d.slug, d.version desc;
end $fn$;

-- Cria ou atualiza o rascunho do documento (1 por documento). Documento novo começa na versão 1.
create or replace function wellness_private.admin_save_legal_draft(p_slug text, p_title text, p_audience text, p_body text, p_changes text, p_origin text)
 returns uuid language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin(); v_slug text := lower(btrim(coalesce(p_slug,''))); result uuid; v_changes text := nullif(btrim(coalesce(p_changes,'')), '');
begin
 if v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(v_slug) not between 3 and 60 or char_length(btrim(coalesce(p_title,''))) not between 3 and 150
  or p_audience not in ('todos','aluno','parceiro') or char_length(btrim(coalesce(p_body,''))) not between 50 and 80000
  or char_length(coalesce(v_changes,'')) > 1000 or coalesce(p_origin,'admin') not in ('admin','agente') then
  raise exception using errcode = '22023', message = 'Documento inválido: confira identificador, título e texto (mínimo 50 caracteres).'; end if;
 update public.legal_documents set title = btrim(p_title), audience = p_audience, body = btrim(p_body), changes = v_changes, updated_at = now(),
  origin = case when coalesce(p_origin,'admin') = 'agente' then 'agente' else origin end
  where slug = v_slug and status = 'rascunho' returning id into result;
 if result is null then
  insert into public.legal_documents (slug, title, audience, version, body, changes, status, origin, created_by)
   values (v_slug, btrim(p_title), p_audience, coalesce((select max(d.version) from public.legal_documents d where d.slug = v_slug), 0) + 1,
    btrim(p_body), v_changes, 'rascunho', coalesce(p_origin,'admin'), actor) returning id into result;
 end if;
 return result;
end $fn$;

create or replace function wellness_private.admin_delete_legal_draft(p_id uuid) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 delete from public.legal_documents where id = p_id and status = 'rascunho';
 if not found then raise exception using errcode = '42501', message = 'Rascunho indisponível.'; end if;
end $fn$;

-- Publica o rascunho: arquiva a versão anterior; se p_require_accept, todos aceitam de novo.
create or replace function wellness_private.admin_publish_legal(p_id uuid, p_require_accept boolean) returns integer
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin(); d public.legal_documents;
begin
 select * into d from public.legal_documents x where x.id = p_id and x.status = 'rascunho' for update;
 if not found then raise exception using errcode = '42501', message = 'Rascunho indisponível.'; end if;
 if position('[PREENCHER' in d.body) > 0 or position('[PREENCHER' in d.title) > 0 then
  raise exception using errcode = '22023', message = 'Ainda há campos [PREENCHER…] no texto. Complete antes de publicar.'; end if;
 if p_require_accept and d.version > 1 and d.changes is null then
  raise exception using errcode = '22023', message = 'Escreva em "O que mudou" um resumo para quem vai aceitar de novo.'; end if;
 update public.legal_documents set status = 'arquivado', updated_at = now() where slug = d.slug and status = 'publicado';
 update public.legal_documents set status = 'publicado', published_at = now(), updated_at = now() where id = d.id;
 if coalesce(p_require_accept, true) then perform wellness_private.legal_bump(d.slug); end if;
 return d.version;
end $fn$;

create or replace function wellness_private.admin_list_legal_bundles()
 returns table (role text, slugs text[], intro text, version integer, updated_at timestamptz, users_total integer, users_accepted integer)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 return query select b.role, b.slugs, b.intro, b.version, b.updated_at,
  (select count(*)::int from public.profiles p where wellness_private.legal_role(p.id) = b.role and p.display_name <> 'Conta excluída'),
  (select count(distinct a.user_id)::int from public.legal_acceptances a where a.role = b.role and a.bundle_version = b.version)
  from public.legal_bundles b order by b.role;
end $fn$;

-- Configura o aceite único de um perfil: quais documentos entram (na ordem), texto de abertura.
create or replace function wellness_private.admin_save_legal_bundle(p_role text, p_slugs text[], p_intro text, p_require_accept boolean) returns integer
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin(); b public.legal_bundles; v_slugs text[]; v_intro text := nullif(btrim(coalesce(p_intro,'')), '');
begin
 select array_agg(s order by o) into v_slugs from (select distinct on (s) s, o from unnest(coalesce(p_slugs,'{}'::text[])) with ordinality u(s, o) order by s, o) x;
 if p_role not in ('aluno','parceiro') or coalesce(cardinality(v_slugs), 0) not between 1 and 8 or char_length(coalesce(v_intro,'')) > 600
  or exists (select 1 from unnest(v_slugs) s where not exists (select 1 from public.legal_documents d where d.slug = s)) then
  raise exception using errcode = '22023', message = 'Escolha de 1 a 8 documentos existentes (texto de abertura até 600 caracteres).'; end if;
 select * into b from public.legal_bundles x where x.role = p_role for update;
 if not found then insert into public.legal_bundles (role, slugs, intro) values (p_role, v_slugs, v_intro) returning * into b;
 else update public.legal_bundles set slugs = v_slugs, intro = v_intro, updated_at = now() where role = p_role returning * into b; end if;
 if coalesce(p_require_accept, true) and b.version > 0 then update public.legal_bundles set version = version + 1 where role = p_role returning * into b;
 elsif b.version = 0 and exists (select 1 from public.legal_documents d where d.slug = any(v_slugs) and d.status = 'publicado') then
  update public.legal_bundles set version = 1 where role = p_role returning * into b; end if;
 return b.version;
end $fn$;

create or replace function wellness_private.admin_list_legal_reports(p_page integer)
 returns table (report_id uuid, status text, summary text, findings jsonb, proposals jsonb, sources jsonb, error text, model text, created_at timestamptz, finished_at timestamptz)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 if coalesce(p_page, 0) not between 1 and 50 then raise exception using errcode = '22023', message = 'Dados inválidos.'; end if;
 return query select r.id, case when r.status = 'processando' and r.created_at < now() - interval '15 minutes' then 'erro' else r.status end,
  r.summary, r.findings, r.proposals, r.sources,
  case when r.status = 'processando' and r.created_at < now() - interval '15 minutes' then 'A análise não terminou. Tente de novo.' else r.error end,
  r.model, r.created_at, r.finished_at
  from public.legal_agent_reports r order by r.created_at desc limit 10 offset (p_page - 1) * 10;
end $fn$;

create or replace function wellness_private.admin_set_legal_report(p_id uuid, p_status text) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 if p_status not in ('novo','visto','descartado') then raise exception using errcode = '22023', message = 'Dados inválidos.'; end if;
 update public.legal_agent_reports set status = p_status where id = p_id and status in ('novo','visto','descartado');
 if not found then raise exception using errcode = '42501', message = 'Relatório indisponível.'; end if;
end $fn$;

-- Wrappers públicos (invoker).
create or replace function public.my_legal_status()
 returns table (role text, bundle_version integer, required boolean, intro text, last_accepted_at timestamptz, documents jsonb)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.my_legal_status()$$;
create or replace function public.accept_legal(p_bundle_version integer, p_user_agent text) returns timestamptz
 language sql security invoker set search_path = '' as $$select wellness_private.accept_legal(p_bundle_version, p_user_agent)$$;
create or replace function public.admin_list_legal()
 returns table (doc_id uuid, slug text, title text, audience text, version integer, status text, origin text, changes text, body text,
  created_at timestamptz, updated_at timestamptz, published_at timestamptz)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.admin_list_legal()$$;
create or replace function public.admin_save_legal_draft(p_slug text, p_title text, p_audience text, p_body text, p_changes text, p_origin text) returns uuid
 language sql security invoker set search_path = '' as $$select wellness_private.admin_save_legal_draft(p_slug, p_title, p_audience, p_body, p_changes, p_origin)$$;
create or replace function public.admin_delete_legal_draft(p_id uuid) returns void
 language sql security invoker set search_path = '' as $$select wellness_private.admin_delete_legal_draft(p_id)$$;
create or replace function public.admin_publish_legal(p_id uuid, p_require_accept boolean) returns integer
 language sql security invoker set search_path = '' as $$select wellness_private.admin_publish_legal(p_id, p_require_accept)$$;
create or replace function public.admin_list_legal_bundles()
 returns table (role text, slugs text[], intro text, version integer, updated_at timestamptz, users_total integer, users_accepted integer)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.admin_list_legal_bundles()$$;
create or replace function public.admin_save_legal_bundle(p_role text, p_slugs text[], p_intro text, p_require_accept boolean) returns integer
 language sql security invoker set search_path = '' as $$select wellness_private.admin_save_legal_bundle(p_role, p_slugs, p_intro, p_require_accept)$$;
create or replace function public.admin_list_legal_reports(p_page integer)
 returns table (report_id uuid, status text, summary text, findings jsonb, proposals jsonb, sources jsonb, error text, model text, created_at timestamptz, finished_at timestamptz)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.admin_list_legal_reports(p_page)$$;
create or replace function public.admin_set_legal_report(p_id uuid, p_status text) returns void
 language sql security invoker set search_path = '' as $$select wellness_private.admin_set_legal_report(p_id, p_status)$$;

revoke all on function wellness_private.my_legal_status(), public.my_legal_status(), wellness_private.accept_legal(integer,text), public.accept_legal(integer,text),
 wellness_private.admin_list_legal(), public.admin_list_legal(), wellness_private.admin_save_legal_draft(text,text,text,text,text,text), public.admin_save_legal_draft(text,text,text,text,text,text),
 wellness_private.admin_delete_legal_draft(uuid), public.admin_delete_legal_draft(uuid), wellness_private.admin_publish_legal(uuid,boolean), public.admin_publish_legal(uuid,boolean),
 wellness_private.admin_list_legal_bundles(), public.admin_list_legal_bundles(), wellness_private.admin_save_legal_bundle(text,text[],text,boolean), public.admin_save_legal_bundle(text,text[],text,boolean),
 wellness_private.admin_list_legal_reports(integer), public.admin_list_legal_reports(integer), wellness_private.admin_set_legal_report(uuid,text), public.admin_set_legal_report(uuid,text)
 from public, anon, authenticated;
grant execute on function wellness_private.my_legal_status(), public.my_legal_status(), wellness_private.accept_legal(integer,text), public.accept_legal(integer,text),
 wellness_private.admin_list_legal(), public.admin_list_legal(), wellness_private.admin_save_legal_draft(text,text,text,text,text,text), public.admin_save_legal_draft(text,text,text,text,text,text),
 wellness_private.admin_delete_legal_draft(uuid), public.admin_delete_legal_draft(uuid), wellness_private.admin_publish_legal(uuid,boolean), public.admin_publish_legal(uuid,boolean),
 wellness_private.admin_list_legal_bundles(), public.admin_list_legal_bundles(), wellness_private.admin_save_legal_bundle(text,text[],text,boolean), public.admin_save_legal_bundle(text,text[],text,boolean),
 wellness_private.admin_list_legal_reports(integer), public.admin_list_legal_reports(integer), wellness_private.admin_set_legal_report(uuid,text), public.admin_set_legal_report(uuid,text)
 to authenticated;

-- Funções da Edge Function "juridico" (só service_role).
create or replace function public.legal_worker_context() returns jsonb
 language sql stable security definer set search_path = '' as $fn$
 select jsonb_build_object(
  'documents', coalesce((select jsonb_agg(jsonb_build_object('slug', d.slug, 'title', d.title, 'audience', d.audience, 'version', d.version, 'status', d.status, 'body', d.body) order by d.slug)
    from public.legal_documents d where d.status = 'publicado' or (d.status = 'rascunho' and not exists (select 1 from public.legal_documents p where p.slug = d.slug and p.status = 'publicado'))), '[]'),
  'bundles', coalesce((select jsonb_agg(jsonb_build_object('role', b.role, 'slugs', b.slugs)) from public.legal_bundles b), '[]'),
  'last_report_at', (select max(r.created_at) from public.legal_agent_reports r where r.status in ('novo','visto','descartado')),
  'recent_findings', coalesce((select jsonb_agg(f->>'title') from (select r.findings from public.legal_agent_reports r where r.status in ('novo','visto','descartado') order by r.created_at desc limit 3) x, jsonb_array_elements(x.findings) f), '[]'))
$fn$;
-- Abre um relatório "processando" (um por vez; os parados há 15 min viram erro).
create or replace function public.legal_worker_start(p_user uuid, p_model text) returns uuid
 language plpgsql security definer set search_path = '' as $fn$
declare result uuid;
begin
 update public.legal_agent_reports set status = 'erro', error = 'A análise não terminou.', finished_at = now() where status = 'processando' and created_at < now() - interval '15 minutes';
 if exists (select 1 from public.legal_agent_reports where status = 'processando') then return null; end if;
 insert into public.legal_agent_reports (model, requested_by) values (left(p_model, 60), p_user) returning id into result;
 return result;
end $fn$;
create or replace function public.legal_worker_finish(p_id uuid, p_summary text, p_findings jsonb, p_proposals jsonb, p_sources jsonb) returns void
 language sql security definer set search_path = '' as $fn$
 update public.legal_agent_reports set status = 'novo', summary = left(p_summary, 4000),
  findings = case when jsonb_typeof(p_findings) = 'array' then p_findings else '[]' end,
  proposals = case when jsonb_typeof(p_proposals) = 'array' then p_proposals else '[]' end,
  sources = case when jsonb_typeof(p_sources) = 'array' then p_sources else '[]' end, finished_at = now()
 where id = p_id and status = 'processando'
$fn$;
create or replace function public.legal_worker_fail(p_id uuid, p_error text) returns void
 language sql security definer set search_path = '' as $fn$
 update public.legal_agent_reports set status = 'erro', error = left(coalesce(p_error, 'Falha na análise.'), 500), finished_at = now() where id = p_id and status = 'processando'
$fn$;
revoke all on function public.legal_worker_context(), public.legal_worker_start(uuid,text), public.legal_worker_finish(uuid,text,jsonb,jsonb,jsonb), public.legal_worker_fail(uuid,text) from public, anon, authenticated;
grant execute on function public.legal_worker_context(), public.legal_worker_start(uuid,text), public.legal_worker_finish(uuid,text,jsonb,jsonb,jsonb), public.legal_worker_fail(uuid,text) to service_role;

-- Pacotes iniciais (versão 0 = ainda não pede aceite; sobe para 1 quando o admin publicar).
insert into public.legal_bundles (role, slugs, intro) values
 ('aluno', array['termos-de-uso','politica-de-privacidade','consentimento-dados-saude'],
  'Para usar a 369 WELLNESS, leia e aceite os documentos abaixo. É um aceite único: vale para todos eles.'),
 ('parceiro', array['termos-de-uso','termos-do-parceiro','politica-de-privacidade','consentimento-dados-saude'],
  'Para atender pela 369 WELLNESS como parceiro, leia e aceite os documentos abaixo. É um aceite único: vale para todos eles.')
 on conflict (role) do nothing;

-- Textos iniciais (RASCUNHOS para revisão do admin e, de preferência, de um advogado).
insert into public.legal_documents (slug, title, audience, version, body, status, origin) values
('termos-de-uso', 'Termos de Uso', 'todos', 1, $doc$# Termos de Uso da 369 WELLNESS

Última revisão: versão inicial. Estes Termos valem para todas as pessoas que usam a plataforma 369 WELLNESS (site 369wellness.app e aplicativo instalado a partir dele).

## 1. Quem somos
A 369 WELLNESS é operada por [PREENCHER: razão social], CNPJ [PREENCHER: CNPJ], com sede em [PREENCHER: endereço completo] ("369", "nós"). Contato: [PREENCHER: e-mail de atendimento].

## 2. O que a plataforma faz
A 369 conecta alunos a profissionais de saúde e bem-estar (educação física, nutrição, fisioterapia, psicologia e artes marciais) e oferece ferramentas para organizar a rotina: treinos e dietas por dia da semana, registro do treino feito, avaliação física e fotos de evolução, desafios e hidratação, mensagens, conteúdos e e-books, avaliações, notificações e assistentes com inteligência artificial (IA).

## 3. A 369 não substitui atendimento profissional
- A 369 é uma ferramenta tecnológica. Ela não presta serviços de saúde, não faz diagnóstico e não prescreve tratamento.
- Treinos, dietas e orientações são de responsabilidade do profissional que os elabora e envia.
- Sugestões geradas por IA são apoio e precisam ser revisadas por um profissional habilitado. Elas podem conter erros.
- Antes de começar atividade física ou mudar a alimentação, consulte um médico quando houver doença, dor, gestação, uso de medicamentos ou qualquer dúvida.
- Em emergência, procure atendimento médico (SAMU 192). A plataforma não é canal de emergência.

## 4. Conta e segurança
- Você deve informar dados verdadeiros e manter seu cadastro atualizado.
- A conta é pessoal. Não compartilhe sua senha. Avise-nos se suspeitar de uso indevido.
- A plataforma é destinada a maiores de 18 anos. Menores de 18 anos só podem usá-la com autorização e acompanhamento do responsável legal, que responde pelo uso.
- Podemos pedir a confirmação do CPF e, para parceiros, de documentos, para evitar fraudes e contas duplicadas.

## 5. Regras de uso
Não é permitido: usar a plataforma para fins ilegais; publicar conteúdo ofensivo, discriminatório, enganoso ou que viole direitos de terceiros; prometer resultados de saúde garantidos; se passar por outra pessoa ou profissional; tentar acessar dados de outras pessoas; copiar ou explorar comercialmente a plataforma sem autorização; ou enviar vírus e códigos maliciosos.

## 6. Conteúdos e mensagens
- Cada pessoa é responsável pelo que publica e envia (mensagens, conteúdos, avaliações e fotos).
- Conteúdos públicos de profissionais podem passar por aprovação da 369 antes de aparecer.
- Podemos ocultar ou remover conteúdos e avaliações que violem estes Termos ou a lei, e suspender contas em caso de violação.

## 7. Avaliações
Alunos e profissionais podem se avaliar. A nota exibida considera as avaliações mais recentes e desconsidera as mais extremas negativas, conforme a regra informada na plataforma. Avaliações falsas ou ofensivas podem ser removidas.

## 8. Pagamentos
Neste momento a plataforma não processa pagamentos. Quando houver planos, conteúdos pagos ou cashback, as regras de preço, cancelamento e reembolso serão informadas antes da contratação, respeitando o Código de Defesa do Consumidor, inclusive o direito de arrependimento em 7 dias para contratações pela internet.

## 9. Disponibilidade
Trabalhamos para manter a plataforma funcionando, mas podem ocorrer interrupções para manutenção, falhas de terceiros (internet, hospedagem) ou motivos de força maior. Funcionalidades podem mudar ou ser descontinuadas, com aviso quando afetarem você de forma relevante.

## 10. Propriedade intelectual
A marca 369 WELLNESS, o layout, os textos e o código são da 369 ou de seus licenciantes. Conteúdos criados por profissionais continuam deles; ao publicá-los na plataforma, o profissional nos autoriza a exibi-los aos destinatários que escolheu.

## 11. Responsabilidade
A 369 responde pelos danos que causar, nos termos da lei. A 369 não responde por orientações, atendimentos e resultados de responsabilidade dos profissionais, nem por informações falsas fornecidas por usuários.

## 12. Privacidade
O tratamento de dados pessoais segue a Política de Privacidade e a Lei Geral de Proteção de Dados (Lei 13.709/2018).

## 13. Encerramento da conta
Você pode excluir sua conta a qualquer momento em "Meu perfil". Podemos suspender ou encerrar contas que violem estes Termos, com aviso quando possível.

## 14. Mudanças nestes Termos
Podemos atualizar estes Termos. Quando a mudança for relevante, você verá um resumo do que mudou e precisará aceitar a nova versão para continuar usando a plataforma.

## 15. Lei e foro
Aplicam-se as leis do Brasil. Fica eleito o foro do domicílio do consumidor; nos demais casos, o foro de [PREENCHER: cidade/UF].$doc$, 'rascunho', 'inicial'),

('termos-do-parceiro', 'Termos do Parceiro (profissionais)', 'parceiro', 1, $doc$# Termos do Parceiro

Estes Termos complementam os Termos de Uso e valem para profissionais que atendem alunos pela 369 WELLNESS ("Parceiro"). Ao aceitar, você concorda com todos os pontos abaixo de uma só vez.

## 1. Habilitação profissional
- O Parceiro declara ter formação e registro ativo no conselho ou entidade da sua área (por exemplo CREF/CONFEF, CRN, CREFITO, CRP, ou federação de artes marciais como CBJ, CBJJ e CBK) e só atuar dentro das atribuições permitidas.
- O número de registro é único na plataforma. Informações falsas levam ao bloqueio da conta e podem ser comunicadas às autoridades e ao conselho.
- Para atender, a 369 pode exigir a verificação de identidade: CPF e fotos do documento, de uma selfie com o documento e de uma selfie com a carteira do conselho. As fotos são usadas só para a verificação e apagadas depois da análise.
- O Parceiro deve avisar a 369 se o registro for suspenso ou cancelado.

## 2. Responsabilidade técnica
- Treinos, dietas, avaliações e orientações são de responsabilidade técnica exclusiva do Parceiro, que deve seguir o código de ética e as normas do seu conselho.
- O Parceiro deve avaliar o aluno antes de prescrever (por exemplo, questionário de prontidão, como o PAR-Q, e pedido de liberação médica quando necessário) e ajustar a prescrição ao relato de dor ou desconforto.
- Ferramentas de IA da plataforma (como a assistente Ísis) geram rascunhos. O Parceiro deve revisar tudo antes de enviar ao aluno e é responsável pelo que enviar.
- O Parceiro não deve prometer resultados garantidos nem divulgar antes/depois de alunos sem autorização expressa e sem respeitar as regras do seu conselho.

## 3. Relação com a 369
- O Parceiro é independente. Não há vínculo de emprego, sociedade ou representação com a 369.
- A relação de atendimento é entre Parceiro e aluno. A 369 oferece a tecnologia de conexão e acompanhamento.

## 4. Dados dos alunos (LGPD)
- O Parceiro só acessa dados de alunos vinculados a ele e só pelo tempo do vínculo. Quando o aluno se desvincula, o acesso termina.
- Os dados devem ser usados apenas para o atendimento daquele aluno. É proibido copiar, vender, compartilhar ou usar os dados para outra finalidade.
- Fotos de evolução só ficam visíveis ao Parceiro quando o aluno decide compartilhar.
- O Parceiro é responsável pelo sigilo profissional e por qualquer dado que retirar da plataforma (por exemplo, prints ou anotações próprias).
- Incidentes de segurança que o Parceiro perceber devem ser comunicados à 369 imediatamente.

## 5. Conteúdos e e-books
- O Parceiro garante que tem direito sobre o que publica (textos, imagens, vídeos, músicas) e que o conteúdo é correto e respeita a ética da profissão.
- Conteúdos públicos podem passar por aprovação da 369. Conteúdos pagos seguirão as regras comerciais informadas quando o pagamento estiver disponível.

## 6. Conduta
- Tratar os alunos com respeito, sem discriminação, assédio ou exposição.
- Responder às mensagens em prazo razoável e encerrar o vínculo de forma clara quando não puder mais atender.
- Não desviar alunos para fora da plataforma de forma enganosa nem usar dados de contato para propaganda não autorizada.

## 7. Avaliações e suspensão
Alunos podem avaliar o Parceiro. A 369 pode suspender ou encerrar a parceria em caso de violação destes Termos, de denúncias graves comprovadas, de registro inválido ou de risco aos alunos.

## 8. Remuneração
Neste momento a plataforma não cobra comissões nem processa pagamentos. Qualquer cobrança futura será informada com antecedência e dependerá de novo aceite.

## 9. Mudanças
Estes Termos podem ser atualizados. Mudanças relevantes serão resumidas e precisarão de novo aceite.$doc$, 'rascunho', 'inicial'),

('politica-de-privacidade', 'Política de Privacidade', 'todos', 1, $doc$# Política de Privacidade da 369 WELLNESS

Esta Política explica, de forma simples, quais dados pessoais tratamos, por quê, com quem compartilhamos e como você exerce seus direitos, conforme a Lei Geral de Proteção de Dados (LGPD, Lei 13.709/2018).

## 1. Controlador e encarregado
Controlador: [PREENCHER: razão social], CNPJ [PREENCHER: CNPJ], [PREENCHER: endereço].
Encarregado pelo tratamento de dados (DPO): [PREENCHER: nome do encarregado], e-mail [PREENCHER: e-mail do encarregado].

## 2. Dados que tratamos
- **Cadastro:** nome, e-mail, celular, senha (guardada de forma protegida pelo provedor de autenticação), perfil (aluno, profissional ou administrador) e, se você entrar com Google, os dados básicos que o Google envia.
- **CPF:** não guardamos o CPF completo. Guardamos apenas um código irreversível (hash com segredo) para evitar contas duplicadas e os 2 últimos dígitos para exibição.
- **Parceiros:** área de atuação, número de registro profissional e, na verificação, fotos do documento, de selfie com o documento e de selfie com a carteira do conselho. Essas fotos ficam em espaço privado e são apagadas após a análise.
- **Saúde e bem-estar (dados sensíveis):** objetivo, respostas de prontidão para atividade física, treinos e dietas, treinos registrados (exercícios, cargas, esforço e relato de dor), medidas corporais, fotos de evolução e hidratação. Veja o Consentimento para dados de saúde.
- **Uso da plataforma:** mensagens, avaliações, conteúdos publicados, participação em desafios, conversas com as assistentes de IA, preferências e endereços de notificação do aparelho, e registros técnicos de acesso (data, hora, IP) exigidos pelo Marco Civil da Internet.

## 3. Para que usamos (finalidades e bases legais)
- Criar e manter sua conta e prestar os serviços da plataforma (execução de contrato, art. 7º, V).
- Conectar alunos e profissionais e permitir o acompanhamento combinado entre eles (execução de contrato; dados de saúde com seu consentimento, art. 11, I).
- Prevenir fraudes e contas duplicadas, verificar profissionais e garantir a segurança (legítimo interesse, art. 7º, IX, e prevenção à fraude, art. 11, II, "g").
- Enviar notificações que você ativar (consentimento, que pode ser retirado a qualquer momento nas preferências).
- Cumprir obrigações legais, como guardar registros de acesso por 6 meses (art. 7º, II, e Marco Civil, art. 15).
- Defender direitos em processos (exercício regular de direitos, art. 7º, VI).
Não vendemos dados pessoais e não usamos seus dados de saúde para publicidade.

## 4. Quem vê seus dados
- **Profissional vinculado:** vê os dados necessários ao atendimento enquanto houver vínculo ativo. Fotos de evolução só se você compartilhar.
- **Equipe 369 (administradores):** acessa o necessário para suporte, moderação e verificação.
- **Prestadores de serviço (operadores), com contrato e segurança adequados:** hospedagem de banco de dados e arquivos e autenticação (Supabase); hospedagem e entrega do site (Cloudflare); envio de e-mails (Brevo); inteligência artificial (Anthropic, para a assistente Ísis, sugestões de treino e resumos); serviços de notificação dos navegadores e sistemas (Google, Apple, Mozilla, Microsoft); vídeos incorporados do YouTube em modo de privacidade reforçada.
- **Autoridades:** quando a lei ou uma ordem judicial exigir.

## 5. Transferência internacional
Alguns prestadores mantêm servidores fora do Brasil (por exemplo, nos Estados Unidos). Nesses casos a transferência segue o art. 33 da LGPD e a regulamentação da ANPD, com cláusulas contratuais e medidas de segurança adequadas.

## 6. Inteligência artificial
Quando você ou seu profissional usam as assistentes de IA, as informações necessárias à resposta (por exemplo, o treino e o registro de evolução do aluno) são enviadas ao provedor de IA apenas para gerar aquela resposta. As respostas são sugestões revisadas por pessoas; não tomamos decisões automatizadas que afetem seus direitos sem revisão humana. Você pode pedir a revisão de qualquer decisão automatizada (art. 20).

## 7. Por quanto tempo guardamos
- Enquanto a conta estiver ativa.
- Fotos da verificação de parceiro: apagadas após a análise.
- Ao excluir a conta: apagamos os dados pessoais. Quando existirem registros que precisamos guardar por lei ou para defesa de direitos (por exemplo, registro de aceite destes documentos e registros de acesso), a conta é anonimizada e só o mínimo necessário é mantido pelo prazo legal.

## 8. Segurança
Usamos conexão criptografada (HTTPS), controle de acesso por perfil no banco de dados, espaços privados para fotos e documentos e acesso restrito da equipe. Em caso de incidente de segurança relevante, avisaremos você e a ANPD, conforme a lei.

## 9. Seus direitos
Você pode, a qualquer momento: confirmar se tratamos seus dados e acessá-los; corrigir dados; pedir anonimização, bloqueio ou eliminação de dados desnecessários; pedir a portabilidade; saber com quem compartilhamos; retirar o consentimento; e excluir sua conta em "Meu perfil". Pedidos podem ser feitos pelo e-mail do encarregado. Você também pode reclamar à ANPD (www.gov.br/anpd).

## 10. Cookies e armazenamento no aparelho
Usamos apenas o armazenamento essencial do navegador para manter você conectado, guardar preferências e permitir o uso como aplicativo. Não usamos cookies de publicidade nem rastreamento de terceiros.

## 11. Crianças e adolescentes
A plataforma é destinada a maiores de 18 anos. Dados de menores só podem ser tratados com consentimento específico de um dos pais ou responsável legal e no melhor interesse do menor (art. 14).

## 12. Mudanças nesta Política
Quando houver mudança relevante, você verá um resumo e precisará aceitar a nova versão.$doc$, 'rascunho', 'inicial'),

('consentimento-dados-saude', 'Consentimento para dados de saúde', 'todos', 1, $doc$# Consentimento para tratamento de dados de saúde

Dados sobre saúde são dados pessoais sensíveis (LGPD, art. 5º, II). Para usar as funções de acompanhamento da 369 WELLNESS, precisamos do seu consentimento específico e destacado (art. 11, I).

## O que você autoriza
Ao aceitar, você autoriza a 369 WELLNESS a tratar os seguintes dados para as finalidades abaixo:
- objetivo de saúde e bem-estar e respostas de prontidão para atividade física;
- treinos e dietas recebidos, treinos registrados (exercícios, cargas, esforço e relato de dor);
- medidas corporais e fotos de evolução;
- hidratação e participação em desafios;
- informações de saúde que você escrever em mensagens ou nas conversas com as assistentes de IA.

## Para quê
- Permitir que o profissional vinculado acompanhe sua evolução e ajuste o atendimento.
- Mostrar seus gráficos, metas e histórico.
- Gerar sugestões e análises com IA, sempre revisadas por pessoas.
- Enviar lembretes que você ativar.

## Com quem
Apenas com o profissional que você vincular (enquanto houver vínculo; fotos de evolução só se você compartilhar), com a equipe da 369 quando necessário para suporte e segurança, e com os prestadores técnicos descritos na Política de Privacidade. Nunca para publicidade e nunca vendidos.

## Seus direitos
- Você pode retirar este consentimento a qualquer momento, apagando os registros ou excluindo a conta em "Meu perfil", ou pelo e-mail do encarregado. A retirada não afeta o que já foi feito antes dela, mas pode impedir o uso das funções de acompanhamento.
- Você pode desvincular um profissional a qualquer momento; ele deixa de ver seus dados.
- Se não concordar, não use as funções de registro de saúde.$doc$, 'rascunho', 'inicial')
on conflict (slug, version) do nothing;

-- Agenda semanal do agente jurídico (só no Supabase): segunda 03:00 UTC (domingo 00:00 em Brasília).
do $sched$
begin
 if exists (select 1 from pg_extension where extname = 'pg_net') and exists (select 1 from pg_namespace where nspname = 'cron') then
  perform cron.schedule('wellness-legal-weekly', '0 3 * * 1', $cmd$select net.http_post(
    url := 'https://elahjmtboqhqqxmoaths.supabase.co/functions/v1/juridico',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-token', (select value from wellness_private.app_settings where key = 'push_cron_token')),
    body := '{}'::jsonb, timeout_milliseconds := 5000)$cmd$);
 end if;
end $sched$;

notify pgrst, 'reload schema';
