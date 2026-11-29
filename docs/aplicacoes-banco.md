# Registro de mudanças aplicadas no Supabase (projeto elahjmtboqhqqxmoaths)

As migrações em `supabase/migrations/` até 20261102131112 foram aplicadas antes da mudança para este repositório.
A partir daqui, cada migração nova é colada no SQL Editor do Supabase pelo proprietário (envolvida em
`begin; ... commit;`) e conferida com o teste correspondente de `supabase/tests/`.
Antes de gerar o arquivo para colar, rodar `scripts/qa/run-sql-tests.sh` (PostgreSQL local descartável).

| Data | Migração | Teste no banco real | Observação |
| --- | --- | --- | --- |
| 15/11/2026 | 20261115120000_quick_signup_contacts.sql | quick_signup_contacts.sql: 18 verificações OK | Cadastro rápido: nome, celular, e-mail e senha. |
| 16/11/2026 | 20261116120000_professional_video_feed.sql | professional_video_feed.sql: 28 verificações (aplicada; teste não confirmado) | Feed de vídeos (YouTube) dos profissionais, com aprovação do admin e ordem por proximidade. |
| 17/11/2026 | 20261117120000_video_feed_flow.sql | video_feed_flow.sql: 9 verificações (conferido aplicado em 25/11) | Links do YouTube em mais formatos; admin publica como Equipe 369 WELLNESS; prévia do feed no admin. |
| 18/11/2026 | 20261118120000_onboarding_goal_phone.sql | onboarding_goal_phone.sql: 8 verificações (não tinha sido aplicada; aplicada pelo 30 em 25/11) | Fase 1: objetivo do aluno e celular editável. |
| 19/11/2026 | 20261119120000_showcase_search_chat.sql | showcase_search_chat.sql: 27 verificações OK | Fase 2: vitrine, busca por modalidade/região e chat (vínculo e suporte). |
| 20/11/2026 | 20261120120000_routine_plans.sql | routine_plans.sql: 26 verificações OK | Fase 3: treino por dia da semana e dieta por refeição, registro do que o aluno fez, base para IA. |
| 21/11/2026 | 20261121120000_exercise_library.sql | exercise_library.sql: 15 verificações OK | Biblioteca de exercícios: textos oficiais editáveis pelo admin e exercícios próprios dos profissionais. |
| 22/11/2026 | 20261122120000_routine_sessions.sql | routine_sessions.sql: 19 verificações OK | Registro do treino feito pelo aluno (exercícios, carga, esforço, dor, recado) e acompanhamento pelo profissional. |
| 23/11/2026 | 20261123120000_assistant_usage.sql | assistant_usage.sql: 3 verificações (aplicada; teste 21 não rodado) | Contador de mensagens da assistente Ísis (limite diário). |
| 24/11/2026 | 20261124120000_professional_contents.sql | professional_contents.sql: 21 verificações OK (testado no app) | Conteúdos e e-books (grátis/pago; público com aprovação, meus alunos, alunos escolhidos), grupos de alunos e bucket privado "conteudos" no Storage. |
| 25/11/2026 | 20261125120000_challenges_hydration.sql | challenges_hydration.sql: 18 verificações OK (testado no app) | Desafios (manual, treino, hidratação) do admin para todos e do profissional para os alunos; hidratação diária com meta e lembretes. |
| 26/11/2026 | 20261126120000_reviews.sql | reviews.sql: 15 verificações OK (testado no app) | Avaliações aluno ↔ profissional (1 a 5 + comentário, a cada 30 dias); média das 100 últimas sem as 3 piores; admin oculta. |
| 27/11/2026 | 20261127120000_admin_users.sql | admin_users.sql: 16 verificações OK (após o 30) | Admin: busca de usuários, aprovar/recusar/suspender/reativar parceiro, excluir conta (ou anonimizar quando há registros a guardar), registro de ações. |
| 28/11/2026 | 20261128120000_fix_goals_and_admin_delete.sql | admin_users.sql e onboarding_goal_phone.sql OK (conferido: tabela e funções presentes) | Aplica a Fase 1 (objetivo/celular), que não estava no banco real, e torna a exclusão de contas tolerante a tabelas ausentes. |
| 29/11/2026 | 20261129120000_delete_my_account.sql | delete_my_account.sql: 8 verificações OK | O próprio aluno/parceiro exclui a conta (LGPD), com a mesma lógica do admin (função interna erase_account). |
| 30/11/2026 | 20261130120000_admin_make_partner.sql | admin_make_partner.sql: 10 verificações OK | Admin aprova/torna parceiro mesmo sem pedido, com pedido recusado ou com vínculo de aluno (encerra o vínculo se marcado). |
| 01/12/2026 | 20261201120000_unique_credentials.sql | unique_credentials.sql: 12 verificações OK (repetidos antigos de teste mantidos por decisão do proprietário) | Registro profissional único (CREF/CONFEF, CRN, CREFITO, CRP/CFP, CBJ, CBJJ, CBK) entre contas; trava no banco para todos os caminhos; conferência de repetidos no admin. |
| 02/12/2026 | 20261202120000_identity_verification.sql | identity_verification.sql: 19 verificações OK (RLS ativado em app_settings) | CPF (código com segredo + 2 últimos dígitos; repetido → análise do admin); etapa 2 do parceiro (3 fotos em bucket privado "verificacao", apagadas após a análise); parceiro sem verificação não aceita alunos (app_settings.exigir_verificacao_parceiro). |
| 03/12/2026 | 20261203120000_body_progress.sql | body_progress.sql: 16 verificações OK | Fase 4: avaliação física (aluno ou profissional ativo) e fotos de evolução (bucket privado "evolucao"; profissional vê se o aluno compartilhar). |
| 04/12/2026 | 20261204120000_push_notifications.sql | push_notifications.sql: 14 verificações OK (agendador ativo, chaves VAPID criadas, resposta 200) | Notificações push: aparelhos, preferências, fila com gatilhos (mensagem, treino, conteúdo, vínculo, verificação) e lembretes (água, treino); pg_cron + pg_net chamam a função "push" a cada minuto. |
| 05/12/2026 | 20261205120000_push_function_name.sql | — | Agendador de push aponta para a função publicada "super-task" (já aplicado à mão). |
| 06/12/2026 | 20261206120000_radar_369.sql | radar_369.sql: 11 verificações (aplicada; teste 44 não rodado) — primeira atualização trouxe estudos | Radar 369: estudos do PubMed resumidos por IA, por especialidade; notas do admin; agenda semanal chamando a função "radar". |
| 07/12/2026 | 20261207120000_legal_documents.sql | legal_documents.sql: 24 verificações OK (aplicada e testada pelo proprietário) | Termos de Uso, Termos do Parceiro, Política de Privacidade e Consentimento de dados de saúde versionados; aceite único por perfil configurável no admin (novo aceite quando muda); página pública /termos; relatórios do agente jurídico; agenda semanal chamando a função "juridico". Textos iniciais entram como RASCUNHO com campos [PREENCHER]. |
| 08/12/2026 | 20261208120000_agenda_services.sql | agenda_services.sql: 19 verificações OK; professional_availability_days.sql ajustado (00h–23h) (aplicada e testada pelo proprietário) | Agenda nova: serviços (duração, valor, sinal em %), regras (público ou só meus alunos, antecedência, prazo de cancelamento, como pagar o sinal), dia de 00h a 23h ("liberar dia" + bloqueios), agendamentos pelo aluno (aguardando sinal → parceiro confirma), pelo parceiro e pela Ísis; avisos push tipo "agenda". |
| 09/12/2026 | 20261209120000_agenda_reminders.sql | agenda_reminders.sql: 6 verificações OK (aplicada pelo proprietário) | Lembretes push da agenda 24h (se marcado com antecedência) e 1h antes, para aluno e parceiro, uma vez só; pg_cron a cada 10 min (wellness-agenda-reminders). |
| 10/12/2026 | 20261210120000_menu_badges.sql | menu_badges.sql: 6 verificações OK (aguardando aplicação) | Números no menu: aluno (agenda, treino/dieta, conteúdos), parceiro (pedidos de alunos, agenda, treinos registrados, meus conteúdos, Radar), admin (aprovações, verificações, conteúdos); zera ao abrir (menu_seen). Push quando chegam estudos do Radar da área. |

## Edge Functions

| Data | Função | Segredos | Observação |
| --- | --- | --- | --- |
| 23/11/2026 | Isis (supabase/functions/isis/index.ts; publicada com I maiúsculo) | Usa ANTHROPIC_API_KEY, ROUTINE_MODEL e ROUTINE_ALLOWED_ORIGINS; opcional ISIS_LIMIT_PRO (padrão 60/dia) | Assistente virtual do profissional: cria, ajusta e envia treinos conversando, usando os registros do aluno. Publicada em 23/11/2026 (aguardando primeiro teste). |
| 06/12/2026 | radar (supabase/functions/radar/index.ts) | Usa ANTHROPIC_API_KEY e ROUTINE_MODEL; Verify JWT DESLIGADO (confere token do agendador ou admin logado) | Busca estudos no PubMed toda semana e resume em português. Publicada e testada ("Atualizar agora" trouxe estudos). |
| 07/12/2026 | juridico (supabase/functions/juridico/index.ts) | Usa ANTHROPIC_API_KEY; opcional LEGAL_MODEL (padrão claude-sonnet-5-5). Verify JWT DESLIGADO (confere token do agendador ou admin logado) | Agente jurídico: busca na web só em fontes oficiais (ANPD, Planalto, DOU, STF, STJ, Câmara, Senado, conselhos) e sugere ajustes nos termos. Nunca publica. Publicada e testada. |
| 08/12/2026 | Isis (nova versão; supabase/functions/isis/index.ts) | Mesmos segredos | Ísis por área: treinos (educação física, artes marciais), exercícios terapêuticos (fisioterapia), dietas por refeição (nutrição), psicologia sem prescrição (agenda, mensagens, conteúdo, adesão). Usa os estudos do Radar da área e a agenda (agendar, liberar/bloquear horários, cancelar). Publicada e testada. |
| 04/12/2026 | super-task (código em supabase/functions/push/index.ts; publicada com o nome sugerido pelo editor) | Nenhum segredo novo (chaves VAPID e token criados no banco). Verify JWT DESLIGADO | Envia a fila de notificações a cada minuto (cron aponta para /functions/v1/super-task, migração 20261205120000). |
| 25/11/2026 | Isis (nova versão) | Mesmos segredos | Ísis lê a evolução de 60 dias de cada aluno (frequência por semana, esforço, dor, cargas, exercícios pulados) e faz análises/relatórios. Publicada e testada pelo proprietário. |
| 20/11/2026 | routine-ai (supabase/functions/routine-ai/index.ts) | ANTHROPIC_API_KEY (obrigatório), ROUTINE_MODEL e ROUTINE_ALLOWED_ORIGINS (opcionais) | Treino/dieta com IA. Publicada; em uso com ROUTINE_MODEL=claude-haiku-5-5. Limites: ROUTINE_LIMIT_ALUNO/ROUTINE_LIMIT_PRO (padrão 3 e 15 por dia). Aguardando publicação no painel. |

## Configurações do painel (Auth)

| Data | Configuração | Valor | Motivo |
| --- | --- | --- | --- |
| 15/11/2026 | Auth → Sign In / Providers → Confirm email | Desligado | Cadastro rápido entra direto; a confirmação de e-mail passa para a etapa "complete seu cadastro", antes do uso real. Conferido em /auth/v1/settings (mailer_autoconfirm=true). |
| 15/11/2026 | Authentication → Emails → SMTP Settings | Brevo (smtp-relay.brevo.com:587) | Envio de e-mails para qualquer endereço; o envio embutido do Supabase só atende a equipe do projeto. |
| 15/11/2026 | Authentication → Emails → Templates → Reset Password | Modelo em português com {{ .Token }} (código de 6 dígitos) | Recuperação por código no site, sem depender do link nem do endereço de retorno. Testado: funcionou. |
| 16/11/2026 | Authentication → URL Configuration | Site URL https://369wellness.ademariom07.workers.dev; Redirect URLs /acesso.html e /acesso | Corrigido (antes: chatgpt.site + localhost, gerava 404). Conferir que a 2ª URL não ficou com ponto final. |
| 16/11/2026 | Authentication → Sign In / Providers → Google | Ligado (Google Cloud: projeto 369 Wellness, cliente Web) | Entrar/cadastrar com Google. Testado: funcionou. Projeto do Google sem faturamento. |
| 24/11/2026 | Authentication → URL Configuration; Edge Functions → Secrets | Site URL https://369wellness.app; Redirect URLs + https://369wellness.app/acesso(.html) e www; ROUTINE_ALLOWED_ORIGINS com o domínio novo e o antigo | Domínio próprio 369wellness.app (registrado na Cloudflare, ligado ao Worker 369wellness). Aplicado e testado pelo proprietário. |
