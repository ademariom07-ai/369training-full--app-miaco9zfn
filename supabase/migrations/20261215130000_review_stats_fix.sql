-- SQL 56. Recria a nota média (100 últimas avaliações sem as 3 piores), usada pelos pontos (SQL 55) e pela busca
-- por compatibilidade (SQL 54). No banco de produção a função não existia. Mesma regra da migração de avaliações.
create or replace function wellness_private.review_stats(p_user uuid)
 returns table (average numeric, counted integer, total integer, dropped integer)
 language sql stable security definer set search_path = '' as $fn$
 with last as (select r.rating from public.reviews r where r.reviewee_id = p_user and not r.hidden order by r.created_at desc limit 100),
 ranked as (select l.rating, row_number() over (order by l.rating asc) as rn, count(*) over () as n from last l)
 select round(avg(rating) filter (where n <= 3 or rn > 3), 2), (count(*) filter (where n <= 3 or rn > 3))::int,
  (select count(*)::int from public.reviews r where r.reviewee_id = p_user and not r.hidden),
  (case when max(n) > 3 then 3 else 0 end)::int
 from ranked
$fn$;
revoke all on function wellness_private.review_stats(uuid) from public, anon, authenticated;

notify pgrst, 'reload schema';
