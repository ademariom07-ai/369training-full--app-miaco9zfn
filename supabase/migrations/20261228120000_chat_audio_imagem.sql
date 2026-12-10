-- SQL 70: áudio e imagem no chat (mensagem de voz e gráfico do aluno).
-- Os arquivos ficam no espaço privado "chat-media", em <conversa>/<quem enviou>/<nome aleatório>.<extensão>.
-- Só quem participa da conversa abre; só quem pode escrever nela envia; o arquivo vira mensagem por send_chat_attachment.

alter table public.chat_messages
 add column if not exists attachment_kind text check (attachment_kind in ('audio','imagem')),
 add column if not exists attachment_path text check (attachment_path is null or char_length(attachment_path) <= 200),
 add column if not exists attachment_seconds integer check (attachment_seconds is null or attachment_seconds between 1 and 300);
alter table public.chat_messages drop constraint if exists chat_messages_attachment_pair;
alter table public.chat_messages add constraint chat_messages_attachment_pair check ((attachment_kind is null) = (attachment_path is null));
create unique index if not exists chat_messages_attachment_path on public.chat_messages(attachment_path) where attachment_path is not null;

-- Pode abrir (p_write = false) ou enviar (p_write = true) o arquivo desta conversa?
create or replace function wellness_private.chat_media_can(p_name text, p_write boolean) returns boolean
 language plpgsql stable security definer set search_path = '' as $fn$
declare t public.chat_threads; actor uuid := auth.uid(); folder text := split_part(coalesce(p_name,''), '/', 1);
begin
 if actor is null or coalesce(auth.jwt()->>'is_anonymous','false') <> 'false'
  or folder !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
 select * into t from public.chat_threads where id = folder::uuid;
 if not found or wellness_private.chat_role(t, actor) is null then return false; end if;
 if p_write then return wellness_private.chat_open(t) and split_part(p_name, '/', 2) = actor::text; end if;
 return true;
end $fn$;
revoke all on function wellness_private.chat_media_can(text, boolean) from public, anon, authenticated;
grant execute on function wellness_private.chat_media_can(text, boolean) to authenticated;

-- Envia o arquivo já guardado como mensagem. Legenda opcional (imagem); áudio leva a duração em segundos.
create or replace function wellness_private.send_chat_attachment(p_thread uuid, p_path text, p_kind text, p_seconds integer, p_caption text)
 returns bigint language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); t public.chat_threads; result bigint; stored boolean := true;
 v_caption text := nullif(btrim(coalesce(p_caption,'')), ''); v_body text;
begin
 select * into t from public.chat_threads where id = p_thread for update;
 if not found or wellness_private.chat_role(t, actor) is null then raise exception using errcode = '42501', message = 'Conversa indisponível.'; end if;
 if not wellness_private.chat_open(t) then raise exception using errcode = '42501', message = 'Esta conversa foi encerrada.'; end if;
 if p_kind is null or p_kind not in ('audio','imagem')
  or coalesce(p_path,'') !~ ('^' || p_thread::text || '/' || actor::text || '/[a-f0-9]{24}\.' || case p_kind when 'audio' then '(webm|ogg|m4a|mp4|mp3)' else '(png|jpg|webp)' end || '$')
  or (p_kind = 'audio' and (p_seconds is null or p_seconds not between 1 and 300))
  or (v_caption is not null and char_length(v_caption) > 500) then
  raise exception using errcode = '22023', message = 'Arquivo inválido.'; end if;
 if to_regclass('storage.objects') is not null then
  execute 'select exists (select 1 from storage.objects o where o.bucket_id = ''chat-media'' and o.name = $1)' into stored using p_path;
 end if;
 if not stored then raise exception using errcode = '22023', message = 'Arquivo inválido.'; end if;
 if exists (select 1 from public.chat_messages x where x.attachment_path = p_path) then raise exception using errcode = '23505', message = 'Arquivo já enviado.'; end if;
 if (select count(*) from public.chat_messages x where x.sender_id = actor and x.created_at > now() - interval '1 minute') >= 20 then
  raise exception using errcode = '54000', message = 'Muitas mensagens seguidas. Aguarde um minuto.'; end if;
 v_body := coalesce(v_caption, case p_kind when 'audio' then '🎤 Mensagem de voz (' || (p_seconds / 60) || ':' || lpad((p_seconds % 60)::text, 2, '0') || ')' else '📷 Imagem' end);
 insert into public.chat_messages (thread_id, sender_id, body, attachment_kind, attachment_path, attachment_seconds)
  values (p_thread, actor, v_body, p_kind, p_path, case when p_kind = 'audio' then p_seconds end) returning id into result;
 update public.chat_threads set last_message_at = now() where id = p_thread;
 insert into public.chat_reads (thread_id, user_id, last_read_id) values (p_thread, actor, result)
  on conflict on constraint chat_reads_pkey do update set last_read_id = greatest(public.chat_reads.last_read_id, excluded.last_read_id);
 return result;
end $fn$;

-- Leitura da conversa passa a trazer o anexo.
drop function if exists public.read_chat(uuid, bigint);
drop function if exists wellness_private.read_chat(uuid, bigint);
create function wellness_private.read_chat(p_thread uuid, p_after bigint)
 returns table (message_id bigint, mine boolean, sender_label text, body text, created_at timestamptz, attachment_kind text, attachment_path text, attachment_seconds integer)
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); t public.chat_threads; newest bigint;
begin
 select * into t from public.chat_threads where id = p_thread;
 if not found or wellness_private.chat_role(t, actor) is null then raise exception using errcode = '42501', message = 'Conversa indisponível.'; end if;
 select max(x.id) into newest from public.chat_messages x where x.thread_id = p_thread;
 if newest is not null then
  insert into public.chat_reads (thread_id, user_id, last_read_id) values (p_thread, actor, newest)
  on conflict on constraint chat_reads_pkey do update set last_read_id = greatest(public.chat_reads.last_read_id, excluded.last_read_id);
 end if;
 return query
 select q.id, q.sender_id = actor,
  case when q.sender_id = actor then 'Você' when s.role = 'admin' then 'Equipe 369 WELLNESS' else s.display_name end,
  q.body, q.created_at, q.attachment_kind, q.attachment_path, q.attachment_seconds
 from (select * from public.chat_messages x where x.thread_id = p_thread and x.id > coalesce(p_after, 0) order by x.id desc limit 50) q
 join public.profiles s on s.id = q.sender_id
 order by q.id;
end $fn$;
create function public.read_chat(p_thread uuid, p_after bigint)
 returns table (message_id bigint, mine boolean, sender_label text, body text, created_at timestamptz, attachment_kind text, attachment_path text, attachment_seconds integer)
 language sql security invoker set search_path = '' as $$select * from wellness_private.read_chat(p_thread, p_after)$$;
create or replace function public.send_chat_attachment(p_thread uuid, p_path text, p_kind text, p_seconds integer, p_caption text) returns bigint
 language sql security invoker set search_path = '' as $$select wellness_private.send_chat_attachment(p_thread, p_path, p_kind, p_seconds, p_caption)$$;

revoke all on function wellness_private.read_chat(uuid,bigint), public.read_chat(uuid,bigint),
 wellness_private.send_chat_attachment(uuid,text,text,integer,text), public.send_chat_attachment(uuid,text,text,integer,text) from public, anon, authenticated;
grant execute on function wellness_private.read_chat(uuid,bigint), public.read_chat(uuid,bigint),
 wellness_private.send_chat_attachment(uuid,text,text,integer,text), public.send_chat_attachment(uuid,text,text,integer,text) to authenticated;

-- Mensagem apagada (ex.: conta excluída): tenta apagar o arquivo junto. Se o Supabase não deixar, a mensagem some mesmo assim.
create or replace function wellness_private.chat_media_cleanup() returns trigger
 language plpgsql security definer set search_path = '' as $fn$
begin
 if old.attachment_path is not null and to_regclass('storage.objects') is not null then
  begin
   execute 'delete from storage.objects where bucket_id = ''chat-media'' and name = $1' using old.attachment_path;
  exception when others then null;
  end;
 end if;
 return old;
end $fn$;
revoke all on function wellness_private.chat_media_cleanup() from public, anon, authenticated;
drop trigger if exists chat_media_cleanup on public.chat_messages;
create trigger chat_media_cleanup after delete on public.chat_messages for each row execute function wellness_private.chat_media_cleanup();

-- ===================== Storage (só existe no Supabase) =====================
do $storage$
begin
 if exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'buckets') then
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
   values ('chat-media', 'chat-media', false, 10485760, array['audio/webm','audio/ogg','audio/mp4','audio/x-m4a','audio/mpeg','image/png','image/jpeg','image/webp'])
   on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
  execute $p$drop policy if exists "chat-media: participante envia" on storage.objects$p$;
  execute $p$drop policy if exists "chat-media: participante abre" on storage.objects$p$;
  execute $p$drop policy if exists "chat-media: quem enviou apaga" on storage.objects$p$;
  execute $p$create policy "chat-media: participante envia" on storage.objects for insert to authenticated
   with check (bucket_id = 'chat-media' and wellness_private.chat_media_can(name, true))$p$;
  execute $p$create policy "chat-media: participante abre" on storage.objects for select to authenticated
   using (bucket_id = 'chat-media' and wellness_private.chat_media_can(name, false))$p$;
  execute $p$create policy "chat-media: quem enviou apaga" on storage.objects for delete to authenticated
   using (bucket_id = 'chat-media' and (storage.foldername(name))[2] = auth.uid()::text)$p$;
 end if;
end $storage$;

notify pgrst, 'reload schema';
