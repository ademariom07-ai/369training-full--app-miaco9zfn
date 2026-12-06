-- SQL 62. O adiantamento do agendamento é o sinal que o PARCEIRO configura no serviço, com mínimo de R$ 1 (a reserva da 369).
--  * Sinal maior que R$ 1 e parceiro com Mercado Pago: o aluno paga o sinal pelo app; R$ 1 (ou a tarifa do plano) fica com a 369 no split.
--  * Sinal de 0% ou menor que R$ 1 (ex.: 1% de R$ 50 = R$ 0,50): o aluno paga só a reserva de R$ 1 à 369, que já cobre o sinal.
--    Antes, nesse caso, o app abria o pagamento do sinal ao parceiro com valor menor que a reserva e o horário não confirmava sozinho.

create or replace function wellness_private.my_payment_options()
 returns table (appointment_id uuid, can_pay_online boolean, paid boolean, pending_url text, can_pay_full boolean, full_cents integer, paid_cents integer,
  booking_fee_cents integer, booking_due boolean, partner_online boolean)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member();
begin
 return query select x.id,
  x.status = 'aguardando_sinal' and x.deposit_cents > s.paid_cents and x.deposit_cents > x.booking_fee_cents and x.starts_at > now()
   and wellness_private.pro_online_provider(x.professional_id) is not null,
  x.deposit_cents > 0 and s.paid_cents >= x.deposit_cents,
  (select p.checkout_url from public.payments p where p.appointment_id = x.id and p.status = 'pendente' and p.created_at > now() - interval '30 minutes' order by p.created_at desc limit 1),
  wellness_private.can_pay_full(x), greatest(0, x.price_cents - s.paid_cents)::int, s.paid_cents::int,
  x.booking_fee_cents, x.status = 'aguardando_sinal' and x.starts_at > now() and s.fee_cents < x.booking_fee_cents,
  wellness_private.pro_online_provider(x.professional_id) is not null
  from public.appointments x cross join lateral wellness_private.appointment_paid(x.id) s
  where x.student_id = actor and x.price_cents > 0 and x.starts_at > now() - interval '30 days';
end $fn$;

create or replace function public.pay_worker_checkout_info(p_appointment uuid, p_student uuid)
 returns table (professional_id uuid, provider text, service_name text, professional_name text, starts_at timestamptz, deposit_cents integer, fee_cents integer, student_email text)
 language plpgsql stable security definer set search_path = '' as $fn$
declare x public.appointments; s record; pct integer := coalesce((select v.value::int from wellness_private.app_settings v where v.key = 'comissao_sinal_percent'), 0); per integer; due integer; fee integer;
begin
 select * into x from public.appointments a where a.id = p_appointment and a.student_id = p_student;
 if not found or x.status <> 'aguardando_sinal' or x.starts_at <= now() or x.deposit_cents <= 0 then return; end if;
 -- Sinal até o valor da reserva: o aluno paga a reserva (à 369), que já cobre o sinal.
 if x.deposit_cents <= x.booking_fee_cents then return; end if;
 if exists (select 1 from public.payments p where p.appointment_id = x.id and p.status = 'pago') then return; end if;
 select * into s from wellness_private.appointment_paid(x.id);
 due := x.deposit_cents - s.paid_cents;
 if due <= 0 then return; end if;
 per := wellness_private.service_fee_for(x.professional_id);
 fee := greatest(case when per > 0 then per else round(due * pct / 100.0)::int end, x.booking_fee_cents) - s.fee_cents;
 return query select x.professional_id, wellness_private.pro_online_provider(x.professional_id), x.service_name,
  (select p.display_name from public.profiles p where p.id = x.professional_id), x.starts_at, due, least(greatest(0, fee), due - 1)::int,
  (select to_jsonb(u)->>'email' from auth.users u where u.id = p_student);
end $fn$;
revoke all on function public.pay_worker_checkout_info(uuid,uuid) from public, anon, authenticated;
grant execute on function public.pay_worker_checkout_info(uuid,uuid) to service_role;

notify pgrst, 'reload schema';
