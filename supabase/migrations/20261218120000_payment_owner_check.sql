-- SQL 60. Segurança: o aviso de pagamento só vale para agendamentos do próprio parceiro.
-- Antes, um parceiro mal-intencionado podia criar um pagamento na conta Mercado Pago DELE com a referência de um
-- agendamento de OUTRO parceiro e o aviso marcava esse agendamento como pago/confirmado (o dinheiro ficava com ele).
-- Agora a função "pagamentos" informa de qual parceiro é a conta que conferiu o pagamento (p_pro) e o banco recusa
-- se o agendamento não for desse parceiro. Também não reaproveita um pagamento já registrado em outro agendamento.

drop function if exists public.pay_worker_result(uuid,text,text,text,integer);
create or replace function public.pay_worker_result(p_appointment uuid, p_provider text, p_payment_id text, p_status text, p_amount_cents integer, p_pro uuid default null) returns text
 language plpgsql security definer set search_path = '' as $fn$
declare x public.appointments; pay public.payments; total bigint; was text; who text; quando text;
begin
 select * into x from public.appointments a where a.id = p_appointment for update;
 if not found or p_status not in ('pago','recusado','cancelado','estornado','pendente') then return 'ignorado'; end if;
 if p_pro is not null and x.professional_id <> p_pro then return 'ignorado'; end if;
 select * into pay from public.payments p where p.provider = p_provider and p.provider_payment_id = p_payment_id;
 if found and pay.appointment_id <> x.id then return 'ignorado'; end if;
 if not found then
  select * into pay from public.payments p where p.appointment_id = x.id and p.provider = p_provider and p.provider_payment_id is null order by p.created_at desc limit 1;
  if not found then
   insert into public.payments (appointment_id, professional_id, student_id, provider, amount_cents, status, provider_payment_id)
    values (x.id, x.professional_id, x.student_id, p_provider, greatest(p_amount_cents, 1), 'pendente', p_payment_id) returning * into pay;
  end if;
 end if;
 was := pay.status;
 update public.payments set provider_payment_id = p_payment_id, status = p_status, amount_cents = greatest(p_amount_cents, 1),
  paid_at = case when p_status = 'pago' then coalesce(paid_at, now()) else paid_at end, updated_at = now() where id = pay.id;
 if p_status <> 'pago' or was = 'pago' then return p_status; end if;
 select s.paid_cents into total from wellness_private.appointment_paid(x.id) s;
 who := coalesce((select p.display_name from public.profiles p where p.id = x.student_id), 'Aluno');
 quando := to_char(x.starts_at at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24"h"');
 if x.status = 'aguardando_sinal' and total >= x.deposit_cents then
  update public.appointments set status = 'confirmado', updated_at = now() where id = x.id;
 end if;
 if pay.kind = 'aula' then
  perform wellness_private.push_enqueue(x.student_id, 'agenda', 'Aula paga', x.service_name || ' em ' || quando || ' está paga' || case when x.status = 'aguardando_sinal' then ' e confirmada.' else '.' end, '/acesso#agenda');
  perform wellness_private.push_enqueue(x.professional_id, 'agenda', 'Pagamento recebido', who || ' pagou ' || x.service_name || ' (' || quando || '). Veja o extrato na agenda.', '/acesso#agenda');
 elsif x.status = 'aguardando_sinal' and total >= x.deposit_cents then
  perform wellness_private.push_enqueue(x.student_id, 'agenda', 'Sinal pago: horário confirmado', x.service_name || ' em ' || quando || '.', '/acesso#agenda');
  perform wellness_private.push_enqueue(x.professional_id, 'agenda', 'Sinal recebido', who || ' pagou o sinal de ' || x.service_name || ' (' || quando || ').', '/acesso#agenda');
 end if;
 return case when x.status = 'aguardando_sinal' and total >= x.deposit_cents then 'confirmado' else p_status end;
end $fn$;
revoke all on function public.pay_worker_result(uuid,text,text,text,integer,uuid) from public, anon, authenticated;
grant execute on function public.pay_worker_result(uuid,text,text,text,integer,uuid) to service_role;

notify pgrst, 'reload schema';
