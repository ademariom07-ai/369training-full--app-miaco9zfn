-- SQL 79. Ranking da rede: o profissional também vê o nome dos próprios alunos (vínculo ativo), marcados como "seu aluno".
-- Continua: cada um vê o próprio nome; o aluno vê o do seu profissional; os demais aparecem só como "Nº 0042 · A.L.".
-- As linhas dos alunos dele entram mesmo fora do top 50. O ranking do admin não muda.

drop function if exists public.points_ranking(date);
drop function if exists wellness_private.points_ranking(date);
create function wellness_private.points_ranking(p_month date)
 returns table (place integer, name text, initials text, member_no bigint, points numeric, cashback_cents bigint, me boolean, my_pro boolean, my_student boolean)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); pro uuid; studs uuid[];
begin
 -- Profissional do aluno (vínculo ativo) e alunos do profissional (vínculos ativos).
 select l.professional_id into pro from public.student_professional_links l
  where l.student_id = actor and l.state = 'active' order by l.accepted_at desc nulls last limit 1;
 select coalesce(array_agg(l.student_id), '{}') into studs from public.student_professional_links l
  where l.professional_id = actor and l.state = 'active';
 if p_month is null or date_trunc('month', p_month)::date = wellness_private.month_sp() then
  return query with r as (select x.user_id, x.place, x.points, x.cashback_cents from wellness_private.live_month_ranking() x)
   select r.place, case when r.user_id = actor or r.user_id = pro or r.user_id = any(studs) then wellness_private.short_name(p.display_name) end,
    wellness_private.initials(p.display_name), p.member_no, r.points, r.cashback_cents, r.user_id = actor, coalesce(r.user_id = pro, false), r.user_id = any(studs)
   from r join public.profiles p on p.id = r.user_id
   where r.place <= 50 or r.user_id = actor or r.user_id = pro or r.user_id = any(studs) order by r.place, p.member_no;
 else
  return query select h.place, case when h.user_id = actor or h.user_id = pro or h.user_id = any(studs) then wellness_private.short_name(p.display_name) end,
    wellness_private.initials(p.display_name), p.member_no, h.points, h.cashback_cents, h.user_id = actor, coalesce(h.user_id = pro, false), h.user_id = any(studs)
   from public.points_history h join public.profiles p on p.id = h.user_id
   where h.month = date_trunc('month', p_month)::date and (h.place <= 50 or h.user_id = actor or h.user_id = pro or h.user_id = any(studs)) order by h.place, p.member_no;
 end if;
end $fn$;

revoke all on function wellness_private.points_ranking(date) from public, anon, authenticated;
grant execute on function wellness_private.points_ranking(date) to authenticated;

create function public.points_ranking(p_month date)
 returns table (place integer, name text, initials text, member_no bigint, points numeric, cashback_cents bigint, me boolean, my_pro boolean, my_student boolean)
 language sql stable security invoker set search_path = '' as $fn$ select * from wellness_private.points_ranking(p_month) $fn$;
revoke all on function public.points_ranking(date) from public, anon, authenticated;
grant execute on function public.points_ranking(date) to authenticated;

notify pgrst, 'reload schema';
