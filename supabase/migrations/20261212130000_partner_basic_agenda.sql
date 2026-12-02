-- SQL 52. Agenda em todos os planos dos parceiros (o Básico também). Rodar depois do SQL 51.
update public.plan_catalog
 set features = (select array_agg(distinct x order by x) from unnest(features || array['agenda']) x),
     description = 'R$ 1 por serviço. 30 usos de IA por mês, agenda e CRM com listas inteligentes.', updated_at = now()
 where audience = 'parceiro' and tier = 'basico' and not ('agenda' = any(features));
