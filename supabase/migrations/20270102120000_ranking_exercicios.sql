-- SQL 75: ranking de exercícios por músculo (Radar 369, etapa 7).
-- * 17 músculos; cada exercício tem nota de 0 a 100, posição no ranking, "por que essa nota", "o ajuste que faz
--   diferença", "o erro a evitar", nível de evidência e as fontes (estudos).
-- * Textos e notas são da 369 (não copiados de outro app). Nada é publicado sem a revisão de um profissional de
--   educação física indicado pelo admin ("revisor"): rascunho → em revisão → publicado (ou devolvido com observação).
--   Mudou a nota ou os textos de um exercício publicado? Volta para revisão.
-- * Parceiros veem só o publicado. A Ísis e o "Treinos com IA" usam o ranking publicado na ênfase muscular.
-- * Vem com rascunhos iniciais (com fontes para conferir no PubMed), que só aparecem depois de revisados.

create table if not exists public.exercise_rankings (
 id uuid primary key default gen_random_uuid(),
 muscle text not null check (muscle in ('peitoral','dorsal','trapezio','deltoide_anterior','deltoide_lateral','deltoide_posterior','biceps','triceps','antebraco',
  'abdomen','obliquos','lombar','gluteo_maximo','gluteo_medio','quadriceps','posteriores','panturrilha')),
 name text not null check (char_length(name) between 3 and 80),
 library_id uuid references public.exercise_library(id) on delete set null,
 score smallint not null check (score between 0 and 100),
 why text not null check (char_length(why) between 1 and 500),
 tip text not null check (char_length(tip) between 1 and 300),
 mistake text not null check (char_length(mistake) between 1 and 300),
 evidence text not null check (evidence in ('forte','moderada','limitada','pratica')),
 sources jsonb not null default '[]',
 status text not null default 'rascunho' check (status in ('rascunho','revisao','publicado','arquivado')),
 review_note text check (review_note is null or char_length(review_note) <= 300),
 reviewed_by uuid references public.profiles(id) on delete set null,
 reviewed_at timestamptz,
 updated_by uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create unique index if not exists exercise_rankings_name on public.exercise_rankings(muscle, lower(name));
create table if not exists public.ranking_reviewers (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 added_by uuid references public.profiles(id) on delete set null,
 added_at timestamptz not null default now()
);
alter table public.exercise_rankings enable row level security;
alter table public.ranking_reviewers enable row level security;
revoke all on public.exercise_rankings, public.ranking_reviewers from public, anon, authenticated;
grant select, insert, update, delete on public.exercise_rankings, public.ranking_reviewers to service_role;

-- Fontes: até 5, cada uma com título, referência e link https.
create or replace function wellness_private.valid_ranking_sources(s jsonb) returns boolean
 language plpgsql immutable set search_path = '' as $fn$
declare i jsonb;
begin
 if s is null or jsonb_typeof(s) <> 'array' or jsonb_array_length(s) > 5 then return false; end if;
 for i in select * from jsonb_array_elements(s) loop
  if jsonb_typeof(i) <> 'object' or (select count(*) from jsonb_object_keys(i) k where k not in ('title','ref','url')) > 0 then return false; end if;
  if char_length(btrim(coalesce(i->>'title',''))) not between 3 and 250 or char_length(coalesce(i->>'ref','')) > 150 then return false; end if;
  if coalesce(i->>'url','') <> '' and (i->>'url' !~ '^https://[^\s]+$' or char_length(i->>'url') > 500) then return false; end if;
 end loop;
 return true;
end $fn$;
revoke all on function wellness_private.valid_ranking_sources(jsonb) from public, anon, authenticated;

-- Quem está vendo: admin, revisor (parceiro indicado pelo admin) ou parceiro.
create or replace function wellness_private.ranking_role() returns text
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); r text := wellness_private.radar_viewer();
begin
 if r = 'profissional' and exists (select 1 from public.ranking_reviewers x where x.user_id = actor) then return 'revisor'; end if;
 return case when r = 'admin' then 'admin' else 'parceiro' end;
end $fn$;
revoke all on function wellness_private.ranking_role() from public, anon, authenticated;

-- Ranking de um músculo (null = todos). Parceiro: só publicado. Admin e revisor: tudo, com o status.
create or replace function wellness_private.list_exercise_ranking(p_muscle text)
 returns table (id uuid, muscle text, name text, library_id uuid, score smallint, place integer, why text, tip text, mistake text, evidence text, sources jsonb,
  status text, review_note text, reviewer_name text, reviewed_at timestamptz, updated_at timestamptz)
 language plpgsql stable security definer set search_path = '' as $fn$
declare v_role text := wellness_private.ranking_role();
begin
 return query select x.id, x.muscle, x.name, x.library_id, x.score,
  case when x.status = 'publicado' then (select count(*)::int + 1 from public.exercise_rankings y where y.muscle = x.muscle and y.status = 'publicado' and (y.score > x.score or (y.score = x.score and lower(y.name) < lower(x.name)))) end,
  x.why, x.tip, x.mistake, x.evidence, x.sources, x.status, case when v_role = 'parceiro' then null else x.review_note end,
  coalesce(p.display_name, ''), x.reviewed_at, x.updated_at
  from public.exercise_rankings x left join public.profiles p on p.id = x.reviewed_by
  where (p_muscle is null or x.muscle = p_muscle) and (x.status = 'publicado' or v_role <> 'parceiro')
  order by x.muscle, (x.status = 'publicado') desc, x.score desc, lower(x.name);
end $fn$;
revoke all on function wellness_private.list_exercise_ranking(text) from public, anon, authenticated;

create or replace function wellness_private.save_exercise_ranking(p_id uuid, p_muscle text, p_name text, p_score integer, p_why text, p_tip text, p_mistake text, p_evidence text, p_sources jsonb)
 returns uuid language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); v_role text := wellness_private.ranking_role(); old public.exercise_rankings; result uuid; lib uuid; nm text := btrim(coalesce(p_name, ''));
begin
 if v_role not in ('admin','revisor') then raise exception using errcode = '42501', message = 'Só a equipe 369 e os revisores editam o ranking.'; end if;
 if char_length(nm) not between 3 and 80 then raise exception using errcode = '22023', message = 'Nome do exercício de 3 a 80 letras.'; end if;
 if coalesce(p_score, -1) not between 0 and 100 then raise exception using errcode = '22023', message = 'Nota de 0 a 100.'; end if;
 if char_length(btrim(coalesce(p_why, ''))) not between 1 and 500 or char_length(btrim(coalesce(p_tip, ''))) not between 1 and 300 or char_length(btrim(coalesce(p_mistake, ''))) not between 1 and 300 then
  raise exception using errcode = '22023', message = 'Preencha o porquê da nota (até 500 letras), o ajuste e o erro a evitar (até 300 cada).'; end if;
 if coalesce(p_evidence, '') not in ('forte','moderada','limitada','pratica') then raise exception using errcode = '22023', message = 'Escolha o nível de evidência.'; end if;
 if not wellness_private.valid_ranking_sources(coalesce(p_sources, '[]')) then raise exception using errcode = '22023', message = 'Confira as fontes (até 5, com título e link https).'; end if;
 select l.id into lib from public.exercise_library l where l.owner_id is null and l.status = 'ativo' and (lower(l.name) = lower(nm) or lower(nm) = any(select lower(a) from unnest(l.aliases) a)) limit 1;
 if p_id is null then
  insert into public.exercise_rankings (muscle, name, library_id, score, why, tip, mistake, evidence, sources, updated_by)
   values (p_muscle, nm, lib, p_score, btrim(p_why), btrim(p_tip), btrim(p_mistake), p_evidence, coalesce(p_sources, '[]'), actor) returning id into result;
 else
  select * into old from public.exercise_rankings x where x.id = p_id for update;
  if old.id is null then raise exception using errcode = '42501', message = 'Exercício indisponível.'; end if;
  update public.exercise_rankings x set muscle = p_muscle, name = nm, library_id = lib, score = p_score, why = btrim(p_why), tip = btrim(p_tip), mistake = btrim(p_mistake),
   evidence = p_evidence, sources = coalesce(p_sources, '[]'), updated_by = actor, updated_at = now(),
   -- Publicado que mudou volta para revisão (outro revisor ou o mesmo confere de novo).
   status = case when old.status = 'publicado' then 'revisao' else old.status end
   where x.id = p_id returning x.id into result;
 end if;
 return result;
exception when unique_violation then raise exception using errcode = '23505', message = 'Este exercício já está no ranking deste músculo.';
end $fn$;
revoke all on function wellness_private.save_exercise_ranking(uuid, text, text, integer, text, text, text, text, jsonb) from public, anon, authenticated;

-- enviar (rascunho → revisão), aprovar (revisor: revisão → publicado), devolver (revisor: → rascunho com observação),
-- arquivar e restaurar (admin).
create or replace function wellness_private.set_exercise_ranking_status(p_id uuid, p_action text, p_note text) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_member(); v_role text := wellness_private.ranking_role(); x public.exercise_rankings; note text := nullif(btrim(coalesce(p_note, '')), '');
begin
 select * into x from public.exercise_rankings r where r.id = p_id for update;
 if x.id is null or v_role not in ('admin','revisor') then raise exception using errcode = '42501', message = 'Exercício indisponível.'; end if;
 if char_length(coalesce(note, '')) > 300 then raise exception using errcode = '22023', message = 'Observação até 300 letras.'; end if;
 if p_action = 'enviar' and x.status = 'rascunho' then
  update public.exercise_rankings set status = 'revisao', updated_at = now() where id = x.id;
 elsif p_action = 'aprovar' and x.status = 'revisao' then
  if v_role <> 'revisor' then raise exception using errcode = '42501', message = 'Só um profissional de educação física revisor pode publicar.'; end if;
  update public.exercise_rankings set status = 'publicado', reviewed_by = actor, reviewed_at = now(), review_note = note, updated_at = now() where id = x.id;
 elsif p_action = 'devolver' and x.status = 'revisao' then
  if v_role <> 'revisor' then raise exception using errcode = '42501', message = 'Só o revisor devolve.'; end if;
  if note is null then raise exception using errcode = '22023', message = 'Diga o que precisa mudar.'; end if;
  update public.exercise_rankings set status = 'rascunho', review_note = note, updated_at = now() where id = x.id;
 elsif p_action = 'arquivar' and v_role = 'admin' and x.status <> 'arquivado' then
  update public.exercise_rankings set status = 'arquivado', updated_at = now() where id = x.id;
 elsif p_action = 'restaurar' and v_role = 'admin' and x.status = 'arquivado' then
  update public.exercise_rankings set status = 'rascunho', updated_at = now() where id = x.id;
 else raise exception using errcode = '22023', message = 'Não é possível fazer isso com este exercício agora.'; end if;
end $fn$;
revoke all on function wellness_private.set_exercise_ranking_status(uuid, text, text) from public, anon, authenticated;

-- Admin: parceiros aprovados de educação física que podem ser revisores.
create or replace function wellness_private.admin_ranking_reviewers()
 returns table (user_id uuid, display_name text, credential text, reviewer boolean)
 language plpgsql stable security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 return query select p.id, coalesce(p.display_name, ''), a.credential, exists (select 1 from public.ranking_reviewers r where r.user_id = p.id)
  from public.profiles p join public.professional_applications a on a.applicant_id = p.id and a.status = 'approved' and a.specialty = 'educacao_fisica'
  where p.role = 'profissional' and p.approved order by 4 desc, 2 limit 300;
end $fn$;
revoke all on function wellness_private.admin_ranking_reviewers() from public, anon, authenticated;
create or replace function wellness_private.admin_set_ranking_reviewer(p_user uuid, p_on boolean) returns void
 language plpgsql security definer set search_path = '' as $fn$
declare actor uuid := wellness_private.require_admin();
begin
 if p_on then
  if not exists (select 1 from public.profiles p join public.professional_applications a on a.applicant_id = p.id and a.status = 'approved' and a.specialty = 'educacao_fisica'
   where p.id = p_user and p.role = 'profissional' and p.approved) then raise exception using errcode = '22023', message = 'O revisor precisa ser parceiro aprovado de educação física.'; end if;
  insert into public.ranking_reviewers (user_id, added_by) values (p_user, actor) on conflict do nothing;
 else delete from public.ranking_reviewers where user_id = p_user; end if;
end $fn$;
revoke all on function wellness_private.admin_set_ranking_reviewer(uuid, boolean) from public, anon, authenticated;

create or replace function public.ranking_role() returns text language sql stable security invoker set search_path = '' as $$select wellness_private.ranking_role()$$;
create or replace function public.list_exercise_ranking(p_muscle text)
 returns table (id uuid, muscle text, name text, library_id uuid, score smallint, place integer, why text, tip text, mistake text, evidence text, sources jsonb,
  status text, review_note text, reviewer_name text, reviewed_at timestamptz, updated_at timestamptz)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.list_exercise_ranking(p_muscle)$$;
create or replace function public.save_exercise_ranking(p_id uuid, p_muscle text, p_name text, p_score integer, p_why text, p_tip text, p_mistake text, p_evidence text, p_sources jsonb) returns uuid
 language sql security invoker set search_path = '' as $$select wellness_private.save_exercise_ranking(p_id, p_muscle, p_name, p_score, p_why, p_tip, p_mistake, p_evidence, p_sources)$$;
create or replace function public.set_exercise_ranking_status(p_id uuid, p_action text, p_note text) returns void
 language sql security invoker set search_path = '' as $$select wellness_private.set_exercise_ranking_status(p_id, p_action, p_note)$$;
create or replace function public.admin_ranking_reviewers() returns table (user_id uuid, display_name text, credential text, reviewer boolean)
 language sql stable security invoker set search_path = '' as $$select * from wellness_private.admin_ranking_reviewers()$$;
create or replace function public.admin_set_ranking_reviewer(p_user uuid, p_on boolean) returns void
 language sql security invoker set search_path = '' as $$select wellness_private.admin_set_ranking_reviewer(p_user, p_on)$$;
revoke all on function public.ranking_role(), public.list_exercise_ranking(text), public.save_exercise_ranking(uuid, text, text, integer, text, text, text, text, jsonb),
 public.set_exercise_ranking_status(uuid, text, text), public.admin_ranking_reviewers(), public.admin_set_ranking_reviewer(uuid, boolean) from public, anon, authenticated;
grant execute on function wellness_private.ranking_role(), wellness_private.list_exercise_ranking(text), wellness_private.save_exercise_ranking(uuid, text, text, integer, text, text, text, text, jsonb),
 wellness_private.set_exercise_ranking_status(uuid, text, text), wellness_private.admin_ranking_reviewers(), wellness_private.admin_set_ranking_reviewer(uuid, boolean),
 public.ranking_role(), public.list_exercise_ranking(text), public.save_exercise_ranking(uuid, text, text, integer, text, text, text, text, jsonb),
 public.set_exercise_ranking_status(uuid, text, text), public.admin_ranking_reviewers(), public.admin_set_ranking_reviewer(uuid, boolean) to authenticated;

-- Rascunhos iniciais da 369 (textos próprios; fontes com busca no PubMed para o revisor conferir).
insert into public.exercise_rankings (muscle, name, score, why, tip, mistake, evidence, sources, review_note) select v.m, v.n, v.s, v.w, v.t, v.e, v.ev, v.src,
 'Rascunho inicial da 369: confira a nota, os textos e as fontes antes de aprovar.'
from (values
 ('peitoral', 'Supino reto com barra', 90, 'Permite carga alta com amplitude boa e é um dos exercícios mais estudados para o peitoral.', 'Escápulas encaixadas e barra descendo na linha do meio do peito, com os cotovelos a uns 45° do tronco.', 'Quicar a barra no peito ou tirar o quadril do banco para ganhar impulso.', 'moderada', '[{"title": "Effect of Five Bench Inclinations on the Electromyographic Activity of the Pectoralis Major, Anterior Deltoid, and Triceps Brachii during the Bench Press Exercise", "ref": "Rodríguez-Ridao D e cols., Int J Environ Res Public Health, 2020", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Effect%20of%20Five%20Bench%20Inclinations%20on%20the%20Electromyographic%20Activity%20of%20the%20Pectoralis%20Major%2C%20Anterior%20Deltoid%2C%20and%20Triceps%20Brachii%20during%20the%20Bench%20Press%20Exercise"}, {"title": "Bench press and push-up at comparable levels of muscle activity results in similar strength gains", "ref": "Calatayud J e cols., J Strength Cond Res, 2015", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Bench%20press%20and%20push-up%20at%20comparable%20levels%20of%20muscle%20activity%20results%20in%20similar%20strength%20gains"}]'::jsonb),
 ('peitoral', 'Supino inclinado com halteres (30°)', 88, 'Inclinação leve mantém o peitoral trabalhando forte e dá mais ênfase à parte de cima; os halteres deixam alongar mais.', 'Banco em até 30° e descida até sentir o peito alongar, sem perder o encaixe dos ombros.', 'Inclinar demais o banco: acima de 45° o ombro passa a fazer boa parte do trabalho.', 'moderada', '[{"title": "Effect of Five Bench Inclinations on the Electromyographic Activity of the Pectoralis Major, Anterior Deltoid, and Triceps Brachii during the Bench Press Exercise", "ref": "Rodríguez-Ridao D e cols., Int J Environ Res Public Health, 2020", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Effect%20of%20Five%20Bench%20Inclinations%20on%20the%20Electromyographic%20Activity%20of%20the%20Pectoralis%20Major%2C%20Anterior%20Deltoid%2C%20and%20Triceps%20Brachii%20during%20the%20Bench%20Press%20Exercise"}]'::jsonb),
 ('peitoral', 'Flexão de braços', 78, 'Com esforço parecido, os ganhos de força são semelhantes aos do supino; ótima opção sem equipamento.', 'Corpo em prancha do começo ao fim e mãos um pouco mais abertas que os ombros.', 'Deixar o quadril cair ou fazer só a metade de cima do movimento.', 'moderada', '[{"title": "Bench press and push-up at comparable levels of muscle activity results in similar strength gains", "ref": "Calatayud J e cols., J Strength Cond Res, 2015", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Bench%20press%20and%20push-up%20at%20comparable%20levels%20of%20muscle%20activity%20results%20in%20similar%20strength%20gains"}]'::jsonb),
 ('peitoral', 'Crucifixo com halteres ou no cabo', 80, 'Trabalha o peitoral em posição alongada com pouca ajuda do tríceps.', 'Cotovelos levemente dobrados e fixos; pense em abraçar uma árvore.', 'Dobrar os cotovelos na subida e transformar o exercício em um supino.', 'pratica', '[]'::jsonb),
 ('peitoral', 'Paralelas com tronco à frente', 76, 'Inclinar o tronco desloca o trabalho para o peitoral e permite progredir com carga.', 'Tronco inclinado à frente e descida controlada até onde o ombro fica confortável.', 'Descer além do conforto do ombro ou balançar o corpo.', 'pratica', '[]'::jsonb),
 ('dorsal', 'Barra fixa', 90, 'Movimento de corpo inteiro com grande ativação do grande dorsal; progride bem com carga.', 'Comece cada repetição com os braços estendidos e o corpo alongado.', 'Fazer meia amplitude ou chutar as pernas para subir.', 'moderada', '[{"title": "Surface electromyographic activation patterns and elbow joint motion during a pull-up, chin-up, or perfect-pullup rotational exercise", "ref": "Youdas JW e cols., J Strength Cond Res, 2010", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Surface%20electromyographic%20activation%20patterns%20and%20elbow%20joint%20motion%20during%20a%20pull-up%2C%20chin-up%2C%20or%20perfect-pullup%20rotational%20exercise"}]'::jsonb),
 ('dorsal', 'Puxada frontal pegada aberta', 88, 'A pegada pronada média a aberta ativa bem o grande dorsal e é fácil de ajustar a carga.', 'Puxe a barra até o alto do peito levando os cotovelos para baixo e para trás.', 'Jogar o tronco muito para trás e puxar no balanço.', 'moderada', '[{"title": "A comparative electromyographical investigation of muscle utilization patterns using various hand positions during the lat pull-down", "ref": "Signorile JF e cols., J Strength Cond Res, 2002", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=A%20comparative%20electromyographical%20investigation%20of%20muscle%20utilization%20patterns%20using%20various%20hand%20positions%20during%20the%20lat%20pull-down"}, {"title": "Variations in muscle activation levels during traditional latissimus dorsi weight training exercises: An experimental study", "ref": "Lehman GJ e cols., Dyn Med, 2004", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Variations%20in%20muscle%20activation%20levels%20during%20traditional%20latissimus%20dorsi%20weight%20training%20exercises%3A%20An%20experimental%20study"}]'::jsonb),
 ('dorsal', 'Remada curvada com barra', 85, 'Permite carga alta e trabalha dorsal e meio das costas juntos.', 'Tronco firme perto de 45° e barra vindo em direção ao umbigo.', 'Arredondar a lombar ou levantar o tronco a cada repetição.', 'limitada', '[{"title": "Variations in muscle activation levels during traditional latissimus dorsi weight training exercises: An experimental study", "ref": "Lehman GJ e cols., Dyn Med, 2004", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Variations%20in%20muscle%20activation%20levels%20during%20traditional%20latissimus%20dorsi%20weight%20training%20exercises%3A%20An%20experimental%20study"}]'::jsonb),
 ('dorsal', 'Remada unilateral com halter', 84, 'Uma lado por vez deixa alongar mais e corrige diferenças entre os lados.', 'Deixe o ombro descer no alongamento e puxe o cotovelo em direção ao quadril.', 'Girar o tronco para subir o peso.', 'pratica', '[]'::jsonb),
 ('dorsal', 'Pulldown com braços estendidos no cabo', 75, 'Isola o dorsal sem depender da força do bíceps.', 'Braços quase estendidos e movimento só no ombro, até a barra encostar nas coxas.', 'Dobrar os cotovelos e virar um tríceps.', 'pratica', '[]'::jsonb),
 ('trapezio', 'Encolhimento com halteres', 85, 'Trabalha diretamente o trapézio superior, com carga fácil de progredir.', 'Suba os ombros em direção às orelhas e segure 1 segundo no alto.', 'Girar os ombros em círculos: não ajuda e irrita a articulação.', 'moderada', '[{"title": "Surface electromyographic analysis of exercises for the trapezius and serratus anterior muscles", "ref": "Ekstrom RA e cols., J Orthop Sports Phys Ther, 2003", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Surface%20electromyographic%20analysis%20of%20exercises%20for%20the%20trapezius%20and%20serratus%20anterior%20muscles"}]'::jsonb),
 ('trapezio', 'Elevação em Y inclinado', 78, 'Uma das melhores opções para o trapézio médio e inferior, importantes para a postura.', 'Peito apoiado no banco inclinado, polegares para cima, braços subindo em Y.', 'Usar peso demais e compensar levantando o tronco.', 'moderada', '[{"title": "Surface electromyographic analysis of exercises for the trapezius and serratus anterior muscles", "ref": "Ekstrom RA e cols., J Orthop Sports Phys Ther, 2003", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Surface%20electromyographic%20analysis%20of%20exercises%20for%20the%20trapezius%20and%20serratus%20anterior%20muscles"}]'::jsonb),
 ('trapezio', 'Remada alta pegada aberta', 72, 'Trabalha trapézio e deltoide juntos.', 'Pegada na largura dos ombros ou mais aberta, cotovelos até a linha dos ombros.', 'Pegada fechada e subir acima dos ombros com dor.', 'pratica', '[]'::jsonb),
 ('deltoide_anterior', 'Desenvolvimento com halteres sentado', 85, 'Grande ativação da parte da frente do ombro, com encosto que protege a lombar.', 'Halteres descem até perto das orelhas e sobem sem bater em cima.', 'Arquear a lombar para empurrar mais peso.', 'moderada', '[{"title": "Effects of body position and loading modality on muscle activity and strength in shoulder presses", "ref": "Saeterbakken AH, Fimland MS, J Strength Cond Res, 2013", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Effects%20of%20body%20position%20and%20loading%20modality%20on%20muscle%20activity%20and%20strength%20in%20shoulder%20presses"}]'::jsonb),
 ('deltoide_anterior', 'Desenvolvimento em pé com barra', 84, 'Exige o core e permite carga alta.', 'Glúteos e abdômen contraídos, barra passando rente ao rosto.', 'Inclinar o tronco para trás e transformar em supino inclinado.', 'moderada', '[{"title": "Effects of body position and loading modality on muscle activity and strength in shoulder presses", "ref": "Saeterbakken AH, Fimland MS, J Strength Cond Res, 2013", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Effects%20of%20body%20position%20and%20loading%20modality%20on%20muscle%20activity%20and%20strength%20in%20shoulder%20presses"}]'::jsonb),
 ('deltoide_anterior', 'Elevação frontal', 70, 'Isola a parte da frente do ombro, que já trabalha muito nos supinos.', 'Suba até a linha dos olhos com controle.', 'Balançar o corpo para levantar o peso.', 'limitada', '[{"title": "Different Shoulder Exercises Affect the Activation of Deltoid Portions in Resistance-Trained Individuals", "ref": "Campos YAC e cols., J Hum Kinet, 2020", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Different%20Shoulder%20Exercises%20Affect%20the%20Activation%20of%20Deltoid%20Portions%20in%20Resistance-Trained%20Individuals"}]'::jsonb),
 ('deltoide_lateral', 'Elevação lateral com halteres', 88, 'O exercício que mais trabalha a parte lateral do ombro.', 'Suba até a linha dos ombros com os cotovelos levemente à frente do corpo.', 'Usar impulso do tronco ou subir os ombros em direção às orelhas.', 'moderada', '[{"title": "Different Shoulder Exercises Affect the Activation of Deltoid Portions in Resistance-Trained Individuals", "ref": "Campos YAC e cols., J Hum Kinet, 2020", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Different%20Shoulder%20Exercises%20Affect%20the%20Activation%20of%20Deltoid%20Portions%20in%20Resistance-Trained%20Individuals"}]'::jsonb),
 ('deltoide_lateral', 'Elevação lateral no cabo', 86, 'O cabo mantém tensão desde o começo do movimento.', 'Cabo passando por trás ou pela frente do corpo, sobe até a linha do ombro.', 'Puxar com o trapézio, encolhendo o ombro.', 'pratica', '[]'::jsonb),
 ('deltoide_lateral', 'Desenvolvimento com halteres', 75, 'Trabalha também a parte lateral, junto com a frente do ombro.', 'Cotovelos um pouco à frente do corpo, sem travar no alto.', 'Descer pouco e encurtar o movimento.', 'limitada', '[{"title": "Different Shoulder Exercises Affect the Activation of Deltoid Portions in Resistance-Trained Individuals", "ref": "Campos YAC e cols., J Hum Kinet, 2020", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Different%20Shoulder%20Exercises%20Affect%20the%20Activation%20of%20Deltoid%20Portions%20in%20Resistance-Trained%20Individuals"}, {"title": "Effects of body position and loading modality on muscle activity and strength in shoulder presses", "ref": "Saeterbakken AH, Fimland MS, J Strength Cond Res, 2013", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Effects%20of%20body%20position%20and%20loading%20modality%20on%20muscle%20activity%20and%20strength%20in%20shoulder%20presses"}]'::jsonb),
 ('deltoide_posterior', 'Crucifixo inverso (voador inverso)', 86, 'Isola a parte de trás do ombro, que costuma ficar para trás no treino.', 'Braços quase estendidos, abra até a linha do corpo sem juntar as escápulas no fim.', 'Usar peso demais e puxar com as costas.', 'pratica', '[]'::jsonb),
 ('deltoide_posterior', 'Face pull no cabo', 80, 'Trabalha parte de trás do ombro e rotadores externos, bom para a postura.', 'Corda na altura do rosto, puxe abrindo as mãos e girando os braços para fora.', 'Puxar a corda para o peito com os cotovelos baixos.', 'pratica', '[]'::jsonb),
 ('deltoide_posterior', 'Remada aberta com cotovelos altos', 72, 'Variação de remada que leva o trabalho para a parte de trás do ombro.', 'Cotovelos na altura dos ombros durante toda a puxada.', 'Deixar os cotovelos caírem e virar uma remada comum.', 'pratica', '[]'::jsonb),
 ('biceps', 'Rosca inclinada com halteres', 88, 'Com o ombro para trás, a cabeça longa do bíceps trabalha mais alongada.', 'Banco perto de 45°, braços pendurados e cotovelos parados.', 'Trazer os cotovelos para frente na subida.', 'moderada', '[{"title": "Effect of the shoulder position on the biceps brachii EMG in different dumbbell curls", "ref": "Oliveira LF e cols., J Sports Sci Med, 2009", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Effect%20of%20the%20shoulder%20position%20on%20the%20biceps%20brachii%20EMG%20in%20different%20dumbbell%20curls"}]'::jsonb),
 ('biceps', 'Rosca direta com barra', 85, 'Permite carga alta e amplitude completa, que deu mais ganho de força e espessura.', 'Desça até estender o braço por completo e suba sem mexer os cotovelos.', 'Balançar o tronco para levantar o peso.', 'moderada', '[{"title": "Effect of range of motion on muscle strength and thickness", "ref": "Pinto RS e cols., J Strength Cond Res, 2012", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Effect%20of%20range%20of%20motion%20on%20muscle%20strength%20and%20thickness"}]'::jsonb),
 ('biceps', 'Rosca Scott', 82, 'Braço apoiado à frente evita roubar e trabalha bem o início do movimento.', 'Desça até quase estender, com controle, sem tirar o braço do apoio.', 'Soltar o peso na descida e travar o cotovelo com tranco.', 'limitada', '[{"title": "Effect of the shoulder position on the biceps brachii EMG in different dumbbell curls", "ref": "Oliveira LF e cols., J Sports Sci Med, 2009", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Effect%20of%20the%20shoulder%20position%20on%20the%20biceps%20brachii%20EMG%20in%20different%20dumbbell%20curls"}]'::jsonb),
 ('biceps', 'Rosca martelo', 75, 'Pegada neutra trabalha também o braquial e o antebraço.', 'Polegares para cima o tempo todo e cotovelos colados no corpo.', 'Girar o tronco para subir.', 'pratica', '[]'::jsonb),
 ('triceps', 'Tríceps francês (extensão acima da cabeça)', 92, 'Com o braço acima da cabeça a cabeça longa trabalha alongada, e o ganho de massa foi bem maior que no cabo.', 'Cotovelos apontando para cima e descida até sentir o tríceps alongar.', 'Abrir os cotovelos para os lados e mexer o ombro.', 'moderada', '[{"title": "Triceps brachii hypertrophy is substantially greater after elbow extension training performed in the overhead versus neutral arm position", "ref": "Maeo S e cols., Eur J Sport Sci, 2023", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Triceps%20brachii%20hypertrophy%20is%20substantially%20greater%20after%20elbow%20extension%20training%20performed%20in%20the%20overhead%20versus%20neutral%20arm%20position"}]'::jsonb),
 ('triceps', 'Tríceps no cabo (pushdown)', 80, 'Fácil de aprender e de dosar a carga; bom complemento ao francês.', 'Cotovelos parados ao lado do corpo e extensão completa embaixo.', 'Inclinar o tronco sobre o cabo e empurrar com o ombro.', 'moderada', '[{"title": "Triceps brachii hypertrophy is substantially greater after elbow extension training performed in the overhead versus neutral arm position", "ref": "Maeo S e cols., Eur J Sport Sci, 2023", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Triceps%20brachii%20hypertrophy%20is%20substantially%20greater%20after%20elbow%20extension%20training%20performed%20in%20the%20overhead%20versus%20neutral%20arm%20position"}]'::jsonb),
 ('triceps', 'Supino fechado', 80, 'Permite carga alta para o tríceps junto com peitoral e ombro.', 'Mãos na largura dos ombros e cotovelos perto do corpo.', 'Mãos coladas demais: força o punho sem ganho.', 'pratica', '[]'::jsonb),
 ('triceps', 'Mergulho no banco', 65, 'Opção sem equipamento, mas com pouca margem para progredir.', 'Quadril perto do banco e descida curta, confortável para o ombro.', 'Descer muito e forçar a frente do ombro.', 'pratica', '[]'::jsonb),
 ('antebraco', 'Caminhada do fazendeiro', 80, 'Trabalha pegada, antebraço e core ao mesmo tempo.', 'Pesos pesados, ombros para trás e passos curtos.', 'Deixar os ombros caírem para frente.', 'pratica', '[]'::jsonb),
 ('antebraco', 'Rosca de punho', 78, 'Isola os flexores do antebraço.', 'Antebraço apoiado na coxa e movimento só do punho, com amplitude completa.', 'Usar peso demais e mexer o cotovelo.', 'pratica', '[]'::jsonb),
 ('antebraco', 'Rosca inversa', 75, 'Pegada pronada trabalha a parte de cima do antebraço.', 'Cotovelos parados e punhos firmes.', 'Deixar o punho dobrar para baixo durante a subida.', 'pratica', '[]'::jsonb),
 ('abdomen', 'Elevação de pernas pendurado', 84, 'Trabalha forte o abdômen, principalmente a parte de baixo.', 'Suba as pernas enrolando o quadril, sem balançar.', 'Subir só as pernas com o quadril parado (vira exercício de flexor de quadril).', 'moderada', '[{"title": "Electromyographic analysis of traditional and nontraditional abdominal exercises: implications for rehabilitation and training", "ref": "Escamilla RF e cols., Phys Ther, 2006", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Electromyographic%20analysis%20of%20traditional%20and%20nontraditional%20abdominal%20exercises%3A%20implications%20for%20rehabilitation%20and%20training"}]'::jsonb),
 ('abdomen', 'Roda abdominal', 82, 'Grande ativação do abdômen com o corpo alongado.', 'Abdômen contraído e quadril alinhado; vá só até onde mantém a lombar neutra.', 'Deixar a lombar afundar no fim do movimento.', 'moderada', '[{"title": "Electromyographic analysis of traditional and nontraditional abdominal exercises: implications for rehabilitation and training", "ref": "Escamilla RF e cols., Phys Ther, 2006", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Electromyographic%20analysis%20of%20traditional%20and%20nontraditional%20abdominal%20exercises%3A%20implications%20for%20rehabilitation%20and%20training"}]'::jsonb),
 ('abdomen', 'Abdominal supra', 80, 'Simples e eficaz para o reto abdominal.', 'Suba enrolando a coluna e expire no alto.', 'Puxar a cabeça com as mãos.', 'moderada', '[{"title": "Electromyographic analysis of traditional and nontraditional abdominal exercises: implications for rehabilitation and training", "ref": "Escamilla RF e cols., Phys Ther, 2006", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Electromyographic%20analysis%20of%20traditional%20and%20nontraditional%20abdominal%20exercises%3A%20implications%20for%20rehabilitation%20and%20training"}]'::jsonb),
 ('abdomen', 'Prancha', 70, 'Trabalha a estabilidade do tronco; boa para iniciantes.', 'Glúteos e abdômen contraídos, corpo reto da cabeça aos pés.', 'Ficar muito tempo com a postura perdida: prefira séries curtas e bem feitas.', 'pratica', '[]'::jsonb),
 ('obliquos', 'Prancha lateral', 80, 'Trabalha oblíquos e estabilizadores da coluna com pouca carga na lombar.', 'Quadril alto e corpo alinhado; comece com os joelhos apoiados se precisar.', 'Deixar o quadril cair ou girar o tronco.', 'moderada', '[{"title": "Coordination of muscle activity to assure stability of the lumbar spine", "ref": "McGill SM e cols., J Electromyogr Kinesiol, 2003", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Coordination%20of%20muscle%20activity%20to%20assure%20stability%20of%20the%20lumbar%20spine"}]'::jsonb),
 ('obliquos', 'Pallof press', 78, 'Treina o tronco a resistir à rotação, útil para o esporte e a coluna.', 'Afaste do cabo até sentir a puxada e estenda os braços sem deixar o tronco girar.', 'Ficar perto demais do cabo, sem tensão.', 'pratica', '[]'::jsonb),
 ('obliquos', 'Lenhador no cabo', 76, 'Rotação com carga, do alto para baixo ou de baixo para cima.', 'O giro vem do tronco e do quadril juntos, braços quase estendidos.', 'Girar só os braços.', 'pratica', '[]'::jsonb),
 ('lombar', 'Levantamento terra', 86, 'Trabalha toda a parte de trás do corpo com carga alta.', 'Barra rente às pernas e coluna neutra do começo ao fim.', 'Arredondar a lombar para tirar a barra do chão.', 'limitada', '[{"title": "Electromyographic Comparison of Barbell Deadlift, Hex Bar Deadlift, and Hip Thrust Exercises: A Cross-Over Study", "ref": "Andersen V e cols., J Strength Cond Res, 2018", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Electromyographic%20Comparison%20of%20Barbell%20Deadlift%2C%20Hex%20Bar%20Deadlift%2C%20and%20Hip%20Thrust%20Exercises%3A%20A%20Cross-Over%20Study"}]'::jsonb),
 ('lombar', 'Extensão lombar no banco romano', 84, 'Isola os extensores da coluna e glúteos, fácil de dosar.', 'Suba até alinhar o tronco com as pernas, sem passar disso.', 'Hiperestender a coluna no alto com tranco.', 'pratica', '[]'::jsonb),
 ('lombar', 'Perdigueiro (bird dog)', 70, 'Ativa os estabilizadores da coluna com carga muito baixa; ótimo para começar ou voltar de dor.', 'Estenda braço e perna opostos devagar, sem o quadril girar.', 'Fazer rápido e perder o alinhamento.', 'moderada', '[{"title": "Coordination of muscle activity to assure stability of the lumbar spine", "ref": "McGill SM e cols., J Electromyogr Kinesiol, 2003", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Coordination%20of%20muscle%20activity%20to%20assure%20stability%20of%20the%20lumbar%20spine"}]'::jsonb),
 ('gluteo_maximo', 'Elevação pélvica (hip thrust)', 90, 'Grande ativação do glúteo e ganho de massa parecido com o do agachamento.', 'Queixo para baixo, costelas fechadas e quadril subindo até alinhar com o tronco.', 'Arquear a lombar no alto em vez de estender o quadril.', 'moderada', '[{"title": "Hip thrust and back squat training elicit similar gluteus muscle hypertrophy and transfer similarly to the deadlift", "ref": "Plotkin DL e cols., Front Physiol, 2023", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Hip%20thrust%20and%20back%20squat%20training%20elicit%20similar%20gluteus%20muscle%20hypertrophy%20and%20transfer%20similarly%20to%20the%20deadlift"}, {"title": "A Comparison of Gluteus Maximus, Biceps Femoris, and Vastus Lateralis Electromyographic Activity in the Back Squat and Barbell Hip Thrust Exercises", "ref": "Contreras B e cols., J Appl Biomech, 2015", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=A%20Comparison%20of%20Gluteus%20Maximus%2C%20Biceps%20Femoris%2C%20and%20Vastus%20Lateralis%20Electromyographic%20Activity%20in%20the%20Back%20Squat%20and%20Barbell%20Hip%20Thrust%20Exercises"}, {"title": "Gluteus Maximus Activation during Common Strength and Hypertrophy Exercises: A Systematic Review", "ref": "Neto WK e cols., J Sports Sci Med, 2020", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Gluteus%20Maximus%20Activation%20during%20Common%20Strength%20and%20Hypertrophy%20Exercises%3A%20A%20Systematic%20Review"}]'::jsonb),
 ('gluteo_maximo', 'Agachamento profundo', 90, 'Descer mais trouxe mais ganho de massa no glúteo do que o agachamento raso.', 'Desça até onde mantém a coluna neutra, de preferência abaixo da linha do joelho.', 'Encurtar a descida para usar mais peso.', 'moderada', '[{"title": "Hip thrust and back squat training elicit similar gluteus muscle hypertrophy and transfer similarly to the deadlift", "ref": "Plotkin DL e cols., Front Physiol, 2023", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Hip%20thrust%20and%20back%20squat%20training%20elicit%20similar%20gluteus%20muscle%20hypertrophy%20and%20transfer%20similarly%20to%20the%20deadlift"}, {"title": "Effects of squat training with different depths on lower limb muscle volumes", "ref": "Kubo K e cols., Eur J Appl Physiol, 2019", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Effects%20of%20squat%20training%20with%20different%20depths%20on%20lower%20limb%20muscle%20volumes"}]'::jsonb),
 ('gluteo_maximo', 'Agachamento búlgaro', 86, 'Unilateral, trabalha muito o glúteo com pouca carga na coluna.', 'Tronco levemente à frente e passada longa para mais glúteo.', 'Empurrar com o pé de trás.', 'limitada', '[{"title": "Gluteus Maximus Activation during Common Strength and Hypertrophy Exercises: A Systematic Review", "ref": "Neto WK e cols., J Sports Sci Med, 2020", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Gluteus%20Maximus%20Activation%20during%20Common%20Strength%20and%20Hypertrophy%20Exercises%3A%20A%20Systematic%20Review"}]'::jsonb),
 ('gluteo_maximo', 'Levantamento terra romeno', 80, 'Trabalha glúteo e posteriores em posição alongada.', 'Quadril vai para trás com os joelhos levemente dobrados; desça até sentir alongar.', 'Arredondar as costas para descer mais.', 'pratica', '[]'::jsonb),
 ('gluteo_medio', 'Abdução de quadril deitado de lado', 84, 'Um dos exercícios com maior ativação do glúteo médio.', 'Perna de cima levemente para trás e ponta do pé para frente ou para baixo.', 'Girar o quadril para trás e levantar com a frente da coxa.', 'moderada', '[{"title": "Gluteal muscle activation during common therapeutic exercises", "ref": "Distefano LJ e cols., J Orthop Sports Phys Ther, 2009", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Gluteal%20muscle%20activation%20during%20common%20therapeutic%20exercises"}]'::jsonb),
 ('gluteo_medio', 'Agachamento unilateral', 80, 'Exige muito do glúteo médio para manter o joelho alinhado.', 'Joelho alinhado com o pé o tempo todo.', 'Deixar o joelho cair para dentro.', 'moderada', '[{"title": "Gluteal muscle activation during common therapeutic exercises", "ref": "Distefano LJ e cols., J Orthop Sports Phys Ther, 2009", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Gluteal%20muscle%20activation%20during%20common%20therapeutic%20exercises"}]'::jsonb),
 ('gluteo_medio', 'Caminhada lateral com elástico', 72, 'Boa ativação do glúteo médio, prática para aquecimento.', 'Joelhos levemente dobrados e passos curtos, sem arrastar o pé.', 'Inclinar o tronco para os lados.', 'moderada', '[{"title": "Gluteal muscle activation during common therapeutic exercises", "ref": "Distefano LJ e cols., J Orthop Sports Phys Ther, 2009", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Gluteal%20muscle%20activation%20during%20common%20therapeutic%20exercises"}]'::jsonb),
 ('gluteo_medio', 'Abdução na máquina sentado', 76, 'Fácil de dosar carga e de aprender.', 'Tronco levemente inclinado à frente para mais glúteo.', 'Soltar o peso na volta.', 'pratica', '[]'::jsonb),
 ('quadriceps', 'Agachamento livre profundo', 92, 'Grande ganho de massa no quadríceps e no glúteo; a profundidade ajuda os glúteos e adutores.', 'Pés na largura dos ombros e joelhos acompanhando a ponta dos pés.', 'Tirar o calcanhar do chão ou deixar os joelhos caírem para dentro.', 'moderada', '[{"title": "Effects of squat training with different depths on lower limb muscle volumes", "ref": "Kubo K e cols., Eur J Appl Physiol, 2019", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Effects%20of%20squat%20training%20with%20different%20depths%20on%20lower%20limb%20muscle%20volumes"}]'::jsonb),
 ('quadriceps', 'Agachamento hack', 86, 'Encosto deixa o tronco estável e o quadríceps trabalha muito.', 'Pés mais baixos na plataforma para mais quadríceps.', 'Encurtar a descida.', 'pratica', '[]'::jsonb),
 ('quadriceps', 'Agachamento búlgaro', 86, 'Unilateral, com muito trabalho de quadríceps e pouca carga na coluna.', 'Passada mais curta e tronco mais em pé para mais quadríceps.', 'Deixar o joelho cair para dentro.', 'pratica', '[]'::jsonb),
 ('quadriceps', 'Cadeira extensora (ênfase na parte alongada)', 85, 'Treinar a parte inicial, com o músculo alongado, deu resultados tão bons ou melhores que a amplitude toda.', 'Encosto ajustado e foco nos primeiros graus do movimento, com controle.', 'Chutar o peso e soltar na volta.', 'moderada', '[{"title": "Partial range of motion training elicits favorable improvements in muscular adaptations when carried out at long muscle lengths", "ref": "Pedrosa GF e cols., Eur J Sport Sci, 2022", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Partial%20range%20of%20motion%20training%20elicits%20favorable%20improvements%20in%20muscular%20adaptations%20when%20carried%20out%20at%20long%20muscle%20lengths"}]'::jsonb),
 ('quadriceps', 'Leg press 45°', 84, 'Permite muita carga com segurança e pouca exigência técnica.', 'Desça até onde o quadril não sai do banco.', 'Tirar o quadril do encosto no fundo ou travar os joelhos com tranco.', 'pratica', '[]'::jsonb),
 ('posteriores', 'Mesa flexora sentada', 90, 'Com o quadril dobrado o posterior trabalha alongado, e o ganho de massa foi maior que na flexora deitada.', 'Ajuste a máquina para o joelho alinhar com o eixo e segure o banco.', 'Levantar o quadril do banco no fim do movimento.', 'moderada', '[{"title": "Greater Hamstrings Muscle Hypertrophy but Similar Damage Protection after Training at Long versus Short Muscle Lengths", "ref": "Maeo S e cols., Med Sci Sports Exerc, 2021", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Greater%20Hamstrings%20Muscle%20Hypertrophy%20but%20Similar%20Damage%20Protection%20after%20Training%20at%20Long%20versus%20Short%20Muscle%20Lengths"}]'::jsonb),
 ('posteriores', 'Levantamento terra romeno / stiff', 88, 'Trabalha os posteriores alongados e com carga alta.', 'Quadril para trás, barra rente às pernas e joelhos levemente dobrados.', 'Arredondar as costas para descer mais.', 'moderada', '[{"title": "Regional differences in muscle activation during hamstrings exercise", "ref": "Schoenfeld BJ e cols., J Strength Cond Res, 2015", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Regional%20differences%20in%20muscle%20activation%20during%20hamstrings%20exercise"}]'::jsonb),
 ('posteriores', 'Flexão nórdica', 82, 'Exercício excêntrico muito usado na prevenção de lesões de posterior.', 'Desça devagar o máximo que conseguir e use as mãos para voltar.', 'Dobrar o quadril para facilitar.', 'pratica', '[]'::jsonb),
 ('posteriores', 'Mesa flexora deitada', 80, 'Boa opção, mas o posterior trabalha mais encurtado que na sentada.', 'Quadril colado no banco durante todo o movimento.', 'Levantar o quadril para ajudar na subida.', 'moderada', '[{"title": "Greater Hamstrings Muscle Hypertrophy but Similar Damage Protection after Training at Long versus Short Muscle Lengths", "ref": "Maeo S e cols., Med Sci Sports Exerc, 2021", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Greater%20Hamstrings%20Muscle%20Hypertrophy%20but%20Similar%20Damage%20Protection%20after%20Training%20at%20Long%20versus%20Short%20Muscle%20Lengths"}, {"title": "Regional differences in muscle activation during hamstrings exercise", "ref": "Schoenfeld BJ e cols., J Strength Cond Res, 2015", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Regional%20differences%20in%20muscle%20activation%20during%20hamstrings%20exercise"}]'::jsonb),
 ('panturrilha', 'Panturrilha em pé (ênfase no alongamento)', 88, 'Treinar a parte alongada, com o calcanhar bem embaixo, deu mais ganho no gastrocnêmio.', 'Joelhos estendidos, desça o calcanhar ao máximo e pause 1 segundo embaixo.', 'Fazer repetições curtas e rápidas só na parte de cima.', 'moderada', '[{"title": "Greater Gastrocnemius Muscle Hypertrophy After Partial Range of Motion Training Performed at Long Muscle Lengths", "ref": "Kassiano W e cols., J Strength Cond Res, 2023", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Greater%20Gastrocnemius%20Muscle%20Hypertrophy%20After%20Partial%20Range%20of%20Motion%20Training%20Performed%20at%20Long%20Muscle%20Lengths"}]'::jsonb),
 ('panturrilha', 'Panturrilha no leg press', 84, 'Permite carga alta com o joelho estendido.', 'Só a ponta dos pés na plataforma e amplitude completa.', 'Dobrar os joelhos e empurrar com a coxa.', 'pratica', '[]'::jsonb),
 ('panturrilha', 'Panturrilha sentado', 75, 'Com o joelho dobrado trabalha mais o sóleo.', 'Desça bem o calcanhar e suba devagar.', 'Quicar no fundo do movimento.', 'pratica', '[]'::jsonb)
) as v(m, n, s, w, t, e, ev, src)
on conflict (muscle, lower(name)) do nothing;
update public.exercise_rankings x set library_id = l.id from public.exercise_library l
 where x.library_id is null and l.owner_id is null and l.status = 'ativo' and (lower(l.name) = lower(x.name) or lower(x.name) = any(select lower(a) from unnest(l.aliases) a));

notify pgrst, 'reload schema';
