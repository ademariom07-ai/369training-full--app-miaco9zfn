-- Ísis do aluno: busca por compatibilidade, questionário de saúde, dieta da IA pelo plano e rotina da semana.
-- Tudo é desfeito no final.
do $test$
declare p1 uuid := gen_random_uuid(); p2 uuid := gen_random_uuid(); p3 uuid := gen_random_uuid(); al uuid := gen_random_uuid(); al2 uuid := gen_random_uuid();
 r record; n integer; wk date := date_trunc('week', (now() at time zone 'America/Sao_Paulo')::date)::date; checks integer := 0;
 good jsonb := '{"summary":"Semana de retomada","days":[{"key":"seg","focus":"Força","training":"Treino A","meals":"Café reforçado","habits":"2 L de água"}],"radar":[{"title":"Volume de treino","tip":"Mais séries ajudam"}],"notes":""}';
begin
  begin
    insert into auth.users(id, email, raw_user_meta_data) values (p1,'p1@x.com','{"full_name":"Paula Personal"}'),(p2,'p2@x.com','{"full_name":"Rui Nutri"}'),
     (p3,'p3@x.com','{"full_name":"Sara Online"}'),(al,'al@x.com','{"full_name":"Ana"}'),(al2,'al2@x.com','{"full_name":"Bia"}');
    update public.profiles set role = 'profissional', approved = true where id in (p1, p2, p3);
    insert into public.professional_profiles(user_id, headline, bio, modalities, modes) values
     (p1, 'Personal para emagrecimento', 'Treinos de força e emagrecimento para iniciantes', array['educacao_fisica'], array['presencial','online']),
     (p2, 'Nutrição esportiva', 'Planos alimentares', array['nutricao'], array['presencial']),
     (p3, 'Personal online', 'Hipertrofia', array['educacao_fisica'], array['online']);
    insert into public.account_locations(user_id, uf, city) values (p1, 'SP', 'São Paulo'), (p2, 'SP', 'São Paulo'), (p3, 'RJ', 'Niterói'), (al, 'SP', 'Sao Paulo');
    insert into public.professional_availability_days(professional_id, day, available_hours, released) values (p1, (now() at time zone 'America/Sao_Paulo')::date + 2, array[7,8]::smallint[], true);
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', al, 'role','authenticated','is_anonymous',false)::text, true);
    -- Preferências vêm com a cidade do cadastro.
    if (select city from public.my_match_preferences()) <> 'Sao Paulo' then raise exception 'prefs city'; end if; checks := checks + 1;
    -- Presencial em São Paulo, educação física, de manhã, emagrecer: Paula primeiro; nutricionista fora (área); Sara entra (online).
    select * into r from public.match_professionals('são paulo', 'educacao_fisica', 'quero emagrecimento', 'manha', 'presencial') limit 1;
    if r.professional_id <> p1 or r.score < 80 or not ('Tem horários de manhã' = any(r.reasons)) or not ('Atende na sua cidade' = any(r.reasons)) or not ('Trabalha com o seu objetivo' = any(r.reasons)) then raise exception 'best %', r; end if; checks := checks + 1;
    if exists (select 1 from public.match_professionals('são paulo', 'educacao_fisica', null, null, 'presencial') where professional_id = p2) then raise exception 'area filter'; end if; checks := checks + 1;
    -- Online: só quem atende online.
    if exists (select 1 from public.match_professionals(null, null, null, null, 'online') where professional_id = p2)
     or (select count(*) from public.match_professionals(null, null, null, null, 'online') where professional_id in (p1, p3)) <> 2 then raise exception 'online'; end if; checks := checks + 1;
    -- Respostas ficaram salvas.
    select * into r from public.my_match_preferences();
    if r.mode <> 'online' or r.city is distinct from 'Sao Paulo' then raise exception 'saved %', r; end if; checks := checks + 1;
    begin perform public.match_professionals(null, 'xadrez', null, null, null); raise exception 'bad modality';
    exception when invalid_parameter_value then checks := checks + 1; end;
    -- Questionário de saúde.
    if (select status from public.my_health_check()) <> 'pendente' then raise exception 'hc pending'; end if; checks := checks + 1;
    perform public.save_health_check(array[false,false,false,false,false,false,false]);
    if (select status from public.my_health_check()) <> 'liberado' then raise exception 'hc ok'; end if; checks := checks + 1;
    perform public.save_health_check(array[false,true,false,false,false,false,false]);
    if (select status from public.my_health_check()) <> 'procure_profissional' then raise exception 'hc risk'; end if; checks := checks + 1;
    begin perform public.save_health_check(array[false,false]); raise exception 'hc size';
    exception when invalid_parameter_value then checks := checks + 1; end;
    -- Dieta da IA: o teste do aluno é no Básico (sem dieta_ia); treino continua liberado.
    begin perform public.save_routine(null, al, 'dieta', 'ia_aluno', 'Minha dieta', null, '{"meals":[{"name":"Café","time":"07:00","items":[{"food":"Ovo","qty":"2","notes":"","subs":""}]}]}'); raise exception 'diet basico';
    exception when insufficient_privilege then checks := checks + 1; end;
    begin perform public.save_weekly_routine(wk, good); raise exception 'weekly basico';
    exception when insufficient_privilege then checks := checks + 1; end;
    reset role;
    update wellness_private.app_settings set value = 'pro' where key = 'teste_plano_aluno';
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', al, 'role','authenticated','is_anonymous',false)::text, true);
    if public.save_routine(null, al, 'dieta', 'ia_aluno', 'Minha dieta', null, '{"meals":[{"name":"Café","time":"07:00","items":[{"food":"Ovo","qty":"2","notes":"","subs":""}]}]}') is null then raise exception 'diet pro'; end if; checks := checks + 1;
    -- Rotina da semana: grava, atualiza na mesma semana e recusa formato errado.
    perform public.save_weekly_routine(wk, good);
    perform public.save_weekly_routine(wk, jsonb_set(good, '{summary}', '"Semana de força"'));
    if (select count(*) from public.my_weekly_routines()) <> 1 or (select content->>'summary' from public.my_weekly_routines()) <> 'Semana de força' then raise exception 'weekly'; end if; checks := checks + 1;
    begin perform public.save_weekly_routine(wk + 1, good); raise exception 'not monday';
    exception when invalid_parameter_value then checks := checks + 1; end;
    begin perform public.save_weekly_routine(wk, '{"summary":"x","days":[{"key":"xyz"}]}'); raise exception 'bad content';
    exception when invalid_parameter_value then checks := checks + 1; end;
    -- Outro aluno não vê a rotina; tabelas fechadas.
    perform set_config('request.jwt.claims', json_build_object('sub', al2, 'role','authenticated','is_anonymous',false)::text, true);
    if exists (select 1 from public.my_weekly_routines()) then raise exception 'leak'; end if; checks := checks + 1;
    begin perform 1 from public.health_checks; raise exception 'table open';
    exception when insufficient_privilege then checks := checks + 1; end;
    -- Profissional não grava rotina de aluno.
    perform set_config('request.jwt.claims', json_build_object('sub', p1, 'role','authenticated','is_anonymous',false)::text, true);
    begin perform public.save_weekly_routine(wk, good); raise exception 'pro weekly';
    exception when insufficient_privilege then checks := checks + 1; end;
    reset role;
    if checks <> 19 then raise exception 'unexpected check count %', checks; end if;
    raise sqlstate 'W3690' using message = '19 Ísis do aluno checks passed; rolling back fixtures';
  exception when sqlstate 'W3690' then null;
  end;
end $test$;
