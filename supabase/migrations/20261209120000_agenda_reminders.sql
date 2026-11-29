-- Lembretes da agenda: aviso no celular (push) para o aluno e para o parceiro 24 horas e 1 hora antes do atendimento.
-- Roda a cada 10 minutos pelo agendador do banco (pg_cron) e só coloca os avisos na fila; quem envia é a função de push
-- que já roda a cada minuto. Cada lembrete é enviado uma vez só (marcado no agendamento).
-- O de 24h só vai quando o agendamento foi feito com mais de 24h de antecedência (senão o aluno acabou de marcar).

alter table public.appointments add column if not exists reminded_24h_at timestamptz, add column if not exists reminded_1h_at timestamptz;

create or replace function wellness_private.agenda_reminders() returns integer
 language plpgsql security definer set search_path = '' as $fn$
declare x record; n integer := 0; quando text; url text;
begin
 -- 24 horas antes (janela: faltam entre 2h e 24h).
 for x in select a.*, s.display_name as student_name, p.display_name as pro_name from public.appointments a
   join public.profiles s on s.id = a.student_id join public.profiles p on p.id = a.professional_id
  where a.status in ('aguardando_sinal','confirmado') and a.reminded_24h_at is null
   and a.starts_at > now() + interval '2 hours' and a.starts_at <= now() + interval '24 hours'
  for update of a skip locked loop
  update public.appointments set reminded_24h_at = now() where id = x.id;
  if x.created_at <= x.starts_at - interval '24 hours' then
   quando := to_char(x.starts_at at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24"h"');
   url := '/acesso?ag=' || x.id || '#agenda';
   perform wellness_private.push_enqueue(x.student_id, 'agenda', 'Lembrete: amanhã tem atendimento',
    x.service_name || ' com ' || coalesce(x.pro_name, 'seu profissional') || ' em ' || quando ||
    case when x.status = 'aguardando_sinal' then '. Falta o sinal para confirmar.' else '.' end, url);
   perform wellness_private.push_enqueue(x.professional_id, 'agenda', 'Atendimento amanhã',
    coalesce(x.student_name, 'Aluno') || ' · ' || x.service_name || ' em ' || quando ||
    case when x.status = 'aguardando_sinal' then ' (sinal pendente).' else '.' end, url);
   n := n + 1;
  end if;
 end loop;
 -- 1 hora antes (janela: faltam até 70 minutos).
 for x in select a.*, s.display_name as student_name, p.display_name as pro_name from public.appointments a
   join public.profiles s on s.id = a.student_id join public.profiles p on p.id = a.professional_id
  where a.status in ('aguardando_sinal','confirmado') and a.reminded_1h_at is null
   and a.starts_at > now() and a.starts_at <= now() + interval '70 minutes'
  for update of a skip locked loop
  update public.appointments set reminded_1h_at = now() where id = x.id;
  quando := to_char(x.starts_at at time zone 'America/Sao_Paulo', 'HH24"h"');
  url := '/acesso?ag=' || x.id || '#agenda';
  perform wellness_private.push_enqueue(x.student_id, 'agenda', 'Seu atendimento é daqui a pouco',
   x.service_name || ' com ' || coalesce(x.pro_name, 'seu profissional') || ' às ' || quando || case when x.mode = 'online' then ' (online).' else '.' end, url);
  perform wellness_private.push_enqueue(x.professional_id, 'agenda', 'Próximo atendimento',
   coalesce(x.student_name, 'Aluno') || ' · ' || x.service_name || ' às ' || quando || '.', url);
  n := n + 1;
 end loop;
 return n;
end $fn$;
revoke all on function wellness_private.agenda_reminders() from public, anon, authenticated;

-- Agenda (só no Supabase): a cada 10 minutos.
do $sched$
begin
 if exists (select 1 from pg_namespace where nspname = 'cron') then
  perform cron.schedule('wellness-agenda-reminders', '*/10 * * * *', 'select wellness_private.agenda_reminders()');
 end if;
end $sched$;

notify pgrst, 'reload schema';
