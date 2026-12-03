-- SQL 57. A carteira do piloto saiu do menu: tira "carteira" dos textos dos planos (o recurso fica guardado, sem efeito).
update public.plan_catalog
 set description = replace(replace(replace(description, ', carteira e CRM', ' e CRM'), ', carteira,', ','), ' e carteira', '')
 where description ilike '%carteira%';
