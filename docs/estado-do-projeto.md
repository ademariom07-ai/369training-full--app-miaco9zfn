# 369 WELLNESS — estado do projeto (para retomar a conversa)

Atualizado em 24/11/2026. Branch publicado: `prep/supabase-vite` → https://369wellness.app (também em https://369wellness.ademariom07.workers.dev)
Registro das mudanças no banco e no painel: `docs/aplicacoes-banco.md`.

## Pronto e publicado
- Endereço oficial: https://369wellness.app (o antigo 369wellness.ademariom07.workers.dev continua funcionando).
- Home individual por perfil (aluno, parceiro, admin) com "Seu caminho", "Como funciona" e ajuda (?) em cada tela.
- Pilares: Foco, Disciplina e Estratégia (site e app).
- Cadastro rápido, login com Google, recuperação de senha por código de 6 dígitos (e-mail via Brevo).
- App instalável (PWA) e cabeçalhos de segurança.
- Feed de vídeos (YouTube) por proximidade, com aprovação do admin.
- Fase 2: vitrine do profissional, busca por modalidade/região/online, chat (aluno↔profissional do vínculo e todos↔equipe).
- Fase 3: treino por dia da semana e dieta por refeição, registro do que o aluno fez, "Treinos com IA" (Edge Function `routine-ai`).
- Biblioteca de animações próprias (protótipo): remada curvada, agachamento livre, flexão, elevação de quadril — com legendas,
  pausa, fase anterior/próxima e "parar em cada fase". Código: `src/lib/exerciseAnimations.ts` e `src/components/ExerciseAnimationView.tsx`.
- 30 exercícios animados, biblioteca no banco (admin edita, profissional cadastra os seus); nomes parecidos também acham a animação.
- Registro de treino (item 1 do roteiro "Jair/Tiago"): o aluno registra o que fez (exercícios, séries, carga, esforço 1–10,
  dor, recado) até 7 dias atrás, ou "Concluí todos os exercícios" num toque; o profissional vê "O que seus alunos fizeram". Banco: 18/19.
- Ísis, assistente virtual do profissional (menu "Ísis — assistente"): conversa (texto ou microfone), lê treino atual e registros
  dos alunos, cria/ajusta rascunhos e envia quando o profissional confirma. Edge Function `Isis` (publicada com I maiúsculo); banco 20/21. Nome em
  `ASSISTANT_NAME` (src/lib/supabase/isis.ts) e `NAME` (função).

## Pendências do proprietário
- Vídeo da Ísis: versão com foto em movimento e legendas publicada (site/assets/brand/isis-369.mp4); trocar por versão com voz quando houver; confirmar direito de uso da imagem da modelo da apresentação GRAZ.
- CRM: SQL 53 aplicado e testado. Ísis no CRM publicada e testada (mensagem editável e envio no chat do app).
- Ísis do aluno (passo 4): SQL 54 e função "isis-aluno" aplicados e testados.
- Conferência de 15/12/2026 (scripts/qa/conferir-migracoes.sql): todas as 56 migrações e os 7 agendamentos presentes no banco. Rodar de novo depois de aplicar migrações novas.
- Pontos e ranking (passo 5): SQL 55 aplicado e testado (a migração de avaliações, que faltava, foi aplicada; o SQL 56 não foi necessário). Carteira antiga escondida (SQL 57, aplicado).
- Cashback no modelo 369GAISER (SQL 58, aplicado e testado): ranking único, cashback = % da receita da 369 dividido por posição (topo 20% leva 80%, linha reta com razão 10). "Meu cashback" dentro de Pontos e ranking; admin ajusta regras, valor do mês e confirma. O pagamento do cashback às pessoas (Pix) ainda é feito por fora.
- Aula inteira online (SQL 59 + nova versão da função pagamentos, aplicados e testados): o aluno paga a aula ou o restante; a taxa da 369 sai no split; o parceiro vê o extrato (pago, taxa, líquido) em Agenda › Regras.
- Reserva de R$ 1 + carteira (SQL 61 + nova versão da função pagamentos, aguardando aplicação): o aluno paga R$ 1 de reserva (Pix/cartão) para confirmar o horário (sem reserva no Pro Parceiro); se pagar o sinal online, a reserva vai junto no split; na conclusão o resto da tarifa sai da Carteira do parceiro (pode ficar negativa); menu Carteira para aluno e parceiro (cashback, extrato, saque por Pix); Admin › Financeiro mostra os saques; +1 ponto ao aluno por aula concluída paga pelo app. Regras explicadas só em Agenda › Regras. SQL 62: o adiantamento é o sinal configurado pelo parceiro, com mínimo de R$ 1. SQL 63: sem Mercado Pago, o sinal é pago pelo app à 369 e vai para a Carteira do parceiro (menos R$ 1).
- Modalidades de treino (SQL 64, aplicado): cada dia do plano escolhe musculação, funcional, aeróbico, corrida, bike ou natação, com campos próprios e ditado por voz; treino guiado com cronômetro geral e cronômetro do bloco (regressivo com alarme ou progressivo). Aluno agenda direto com o profissional vinculado em Minha agenda. Parceiro: Cadastro profissional e Meus vídeos agora são abas de Meu perfil, com lembrete de pendências (sino). Cartões da Visão geral viraram atalhos.
- Cadastro profissional e vídeos (SQL 65, aplicado; SQL 66 aplicado; SQL 67 aplicado; SQL 68 aplicado: alterações de dados do parceiro e exclusão de conta passam pelo admin): campo de registros (CREF, CRP, CRN, CREFITO, filiação de artes marciais) com análise do admin a cada alteração; fotos da verificação guardadas (só o parceiro vê depois da aprovação; troca volta para análise); vídeos curtos em arquivo além do link do YouTube.
- Registro completo do treino (SQL 69 aplicado; isis e isis-aluno republicadas): treino guiado grava cada série no aparelho na hora (continua de onde parou se o app fechar), pergunta o esforço ao terminar cada exercício, observação por exercício, "desfazer a última série", volume do treino e recordes na tela final; histórico mostra série a série; Evolução ganha volume por semana e recordes; sugestão de carga usa o esforço do exercício; a Ísis lê série a série.
- Relacionamento (SQL 70 aplicado e isis republicada em 10/12/2026; testes simulados ok, falta teste no aparelho): cartão do treino para stories (gerado no aparelho, com nome do profissional); chat com mensagem de voz e imagem; profissional envia relatório de evolução (imagem) ao aluno no chat; painel de retenção (dor, parado, não começou, frequência caindo, recorde para elogiar) com mensagem pronta para o chat; Ísis prepara mensagens para alunos (aluno_mensagem) e o profissional envia no chat com um toque.
- Prescrição do jeito do profissional (SQL 71 aplicado e routine-ai/Isis republicadas em 10/12/2026): "Meu jeito de prescrever" (regras, preferidos, "não uso", modelos copiados de treinos já montados); "Minha academia" salva (profissional e aluno); objetivos técnicos (hipertrofia, força, emagrecimento, fortalecimento, funcional, HIIT, dor, mobilidade, 60+…); divisão A até ABCDEF ou full body em rodízio pelos dias; ênfase muscular; editor de treino com arrastar, setas e "mover para outro dia". A Ísis também segue o jeito do profissional.
- Periodização em semanas (SQL 72 aplicado e routine-ai/Isis republicadas em 10/12/2026): no editor do treino, modelo (linear, ondulatória, em blocos, reversa ou livre), nº de semanas (1 a 16) e início; cada semana com fase, séries ±, repetições, carga e observação, com recuperação a cada 4 semanas. O aluno vê "Semana X de N" e a ficha já ajustada (inclusive no treino guiado). Treino com IA pode sair com semanas. A Ísis vê a semana atual e ajusta uma semana pelos registros (ajustar_semana, rascunho para o profissional enviar).
- Corrida (SQL 73 aplicado; Isis republicada): testes de pista, Cooper, por tempo, esteira e prova → VO2 máx, VAM, zonas Z1 a Z5 com ritmo (min/km) e tempo previsto em 5/10/21/42 km (sem IA). Aluno tem a aba "Corrida" em Meu treino; profissional tem "Corrida: testes, zonas e plano" na ficha do aluno e o botão "Montar plano de corrida" (prova alvo, semanas, nível, volume, dias): tiros/fartlek, limiar, rodagem, regenerativo e longão com ritmos da VAM, semanas Base→Construção→Específico, recuperação, polimento e semana da prova (volume % por semana). Sai como rascunho no editor. A Ísis vê o último teste e os ritmos e agora monta/altera dias de corrida, bike e natação.
- Check-in e mensalidade (SQL 74 aplicado; Isis e pagamentos republicadas; verificação em docs/verificacoes/etapa-6.sql): parceiro tem o menu "Check-ins e mensalidades": modelos prontos (semanal, avaliação mensal, bem-estar), perguntas de nota 0–10, sim/não, número e texto, frequência e alunos; o check-in abre sozinho no dia e avisa no celular; respostas com variação e botão "Pedir resumo à Ísis". Mensalidade por aluno (valor, dia, início); cobrança do mês aparece 5 dias antes; aluno paga pelo app (Mercado Pago do parceiro; a 369 não cobra tarifa, só sai a do Mercado Pago) ou o parceiro marca "Recebido"; avisos no vencimento e com 3 dias de atraso. Aluno vê check-ins pendentes e mensalidade em aberto na tela inicial e no menu "Check-in e mensalidade". A Ísis vê as 3 últimas respostas (menos para psicologia) e as mensalidades em aberto e prepara a mensagem de cobrança.
- Ranking de exercícios (SQL 75 e 76 aplicados; republicar radar, Isis e routine-ai): Radar 369 › aba "Ranking de exercícios": 17 músculos, top 5 + "Saiba mais", ficha com nota, ajuste, erro a evitar, "de onde vem a nota" e links. Sem revisão (simplificado a pedido do proprietário): a nota junta pesquisa científica, profissionais da web (a função radar pesquisa 1 músculo por dia; o admin pode pedir "Pesquisar na web agora") e profissionais da 369 (quantos prescreveram, a partir de 3). Admin edita, oculta, ajusta os pesos e vê as sugestões dos exercícios mais prescritos fora do ranking. A Ísis e o Treinos com IA usam as notas.
- Planner do aluno (SQL 77 aplicada): menu "Agenda e planner": calendário do mês com o número de compromissos que faltam em cada dia (diminui ao marcar feito), lista do dia com horários, compromissos próprios com repetição e lembretes (2 h, 1 h, 30 min, 15 min, na hora) por notificação e som escolhido no app; atendimentos e treinos do plano entram sozinhos; botão "Pôr no calendário do celular" (.ics com alarmes). Agendar com o profissional continua logo abaixo. Ditado por voz no nome e na observação do compromisso; dia escolhido no calendário com fundo claro e contorno (número visível). A Ísis do aluno marca compromissos (ação "compromisso": dia, horário, repetição, lembretes; cartão com "Ver no planner" e "Desfazer") e enxerga a agenda dos próximos 14 dias — republicar **isis-aluno**. A Ísis do aluno também propõe **atendimento com o profissional vinculado** (só horários livres da agenda dele; serviço, valor e sinal no cartão); o aluno toca em Confirmar e paga o sinal ali mesmo — ela nunca agenda sozinha. Sem SQL novo; republicar **isis-aluno**.
- Pendente (pedido do proprietário, 11/12/2026): pontos separados para mensalidade paga pelo app, com valor configurável no admin (hoje a mensalidade não conta no ranking de pontos).
- Menus do aluno e do parceiro ordenados do mais usado para o menos usado (10/12/2026): aluno — Visão geral, Meu treino, Mensagens, Agenda, Ísis, Medidas, Desafios, Treinos com IA, Encontrar profissionais, Conteúdos, Pontos, Plano, Carteira, Projetos sociais, Como funciona, Seja parceiro, Perfil; parceiro — Visão geral, Meus alunos, Treinos e dietas, Mensagens, Agenda, Ísis, Treinos com IA, CRM, Meus exercícios, Radar, Desafios, Meus conteúdos, Vitrine, Carteira, Plano, Pontos, Projetos sociais, Como funciona, Meu perfil.
- Depois: automatizar o bônus de usos de IA por engajamento (hoje manual, pela cortesia do admin).
- Planos e cotas: rodar SQL 51 e republicar routine-ai, Isis e pagamentos; conferir valores em Admin › Planos e cotas.
- Pagamentos: rodar SQL 50, criar a aplicação no Mercado Pago Developers, secrets MP_CLIENT_ID/MP_CLIENT_SECRET, publicar a função "pagamentos" (Verify JWT desligado) e testar com valor baixo. Estorno ainda manual pelo painel do Mercado Pago.
- Supabase: 20 aplicado; 21 (teste da Ísis) opcional.
- Supabase: colar 13/14 (Fase 3) se ainda não colou; publicar a função `routine-ai` e o segredo `ANTHROPIC_API_KEY`
  (opcional `ROUTINE_MODEL=claude-haiku-5-5` para custo mínimo).
- Rodar 7 e 8 (encerrar sessões) e conferir a Redirect URL `.../acesso` sem ponto final.
- Auth › Email: OTP 900 s e senha mínima 10.
- Auth › proteção contra senhas vazadas ativada (04/12/2026); o app mostra mensagem clara quando o Supabase recusa a senha.

- Gráficos de evolução (aba "Evolução" do aluno; no profissional, em "O que seus alunos fizeram").
- Conteúdos e e-books: parceiro publica em "Meus conteúdos" (aula, vídeo, dica, e-book, estudo, material; grátis ou pago;
  todos da 369 com aprovação do admin, meus alunos, ou alunos/grupos escolhidos; libera acesso dos pagos manualmente);
  aluno vê em "Conteúdos e e-books", na home e abaixo do treino; admin aprova em "Conteúdos". Arquivos no bucket privado
  `conteudos` (até 25 MB).

- Treino guiado ("Começar treino guiado"): um exercício por vez, séries marcadas uma a uma, cronômetro de descanso com
  bipe/vibração, tela acesa, sugestão de carga (sobrecarga progressiva, regras em `src/lib/evolution.ts`) e registro no final.
- Desafios e água: aluno em "Desafios e água" (aceitar, marcar dia; treino e água contam sozinhos; copos de água,
  meta, gráfico de 7 dias e lembretes com o app aberto); parceiro em "Desafios" (cria para os alunos, vê participantes);
  admin em "Desafios" (para todos). Home do aluno: água de hoje e desafio em andamento.
- Avaliações: aluno avalia o profissional e vice-versa (depois de vínculo aceito; uma a cada 30 dias). Média = 100 últimas
  sem as 3 piores (com 3 ou menos, todas). Estrelas na busca e na vitrine, comentários na vitrine, nota do aluno para os
  profissionais em "Meus alunos"; admin modera em "Avaliações".
- Admin › Usuários: busca por nome/e-mail; aprova/recusa pedidos de parceiro; suspende/reativa parceiro; exclui conta
  (motivo + confirmação com e-mail/nome; se houver reservas/carteira/histórico, anonimiza e bloqueia o login); registro de ações.
  Arquivos enviados por um usuário excluído ficam inacessíveis no Storage (limpeza manual, se quiser).
- Meu perfil › Excluir minha conta (aluno e parceiro; admin não): confirma com o e-mail, motivo opcional; apaga ou anonimiza
  como na exclusão pelo admin e encerra a sessão. Fica no registro de ações como autoexclusão.
- Cadastro com escolha "Aluno" ou "Profissional (parceiro)"; profissional cai em "Seja parceiro" logo após entrar (também com
  Google). Link do site: /acesso?perfil=parceiro. Admin › Usuários: "Aprovar" (pedido pendente) e "Tornar parceiro" (sem pedido),
  com área, registro e opção de encerrar vínculo de aluno.
- Registro profissional único: mesmo número no mesmo conselho (CONFEF=CREF, CFP=CRP) não pode estar em duas contas com pedido
  pendente/aprovado; recusado não bloqueia. Admin › Usuários › "Conferir registros profissionais repetidos".
- Verificação em 2 etapas. Etapa 1 = cadastro simples. Etapa 2: CPF em Meu perfil (válido; único → confirmado na hora;
  repetido → aviso e, se a pessoa quiser, análise do admin). Parceiro: CPF + 3 fotos (documento, selfie com documento, selfie
  com carteira do conselho) em Meu cadastro profissional; admin analisa em "Verificações" (fotos apagadas depois). Sem
  verificação o parceiro não aceita novos alunos; selo "Identidade verificada" na busca e na vitrine. Desligar a exigência:
  update wellness_private.app_settings set value='false' where key='exigir_verificacao_parceiro'.
  Futuro (pago): biometria automática com prova de vida (Serpro Datavalid / unico / similares) no lugar da análise manual.
- Fase 4: aluno em "Medidas e fotos" (avaliações com IMC e cintura/quadril, gráficos de peso/gordura/cintura, fotos frente/lado/
  costas privadas com comparar antes/depois e compartilhamento opcional com o profissional); profissional registra e vê em
  Treinos e dietas › "Avaliação física e fotos deste aluno".
- Protótipo antigo (demonstracao.html, evolucao, historico, videos, evidencias, pendencias): demonstração com dados fictícios no
  navegador, trazida do site publicado (versão 54) em 15/11. Saiu da página inicial; fica em Admin › "Protótipo antigo";
  noindex no _headers. Pode ser apagada de vez se não for mais útil.
- Notificações push: Meu perfil › Notificações (ativar por aparelho, preferências, lembrete de treino, teste). Avisos de
  mensagem (sem o texto), treino/dieta novos, conteúdo novo, vínculo, verificação, água e treino do dia. iPhone: só com o app
  instalado na Tela de Início (iOS 16.4+).
- Radar 369 (parceiro e admin): estudos reais do PubMed (metanálises, revisões, ensaios; artes marciais aceita outros tipos),
  resumidos por IA (resumo, na prática, ideia de conteúdo), nível de evidência pelo tipo de publicação, link do original.
  Semanal (segunda 02:00 UTC) ou "Atualizar agora" no admin; admin oculta itens e publica notas de conselho.
- Home do site refeita (feedback do parceiro + identidade GRAZ): banner com foto e pedaços do ícone 369 em vetor, botões "Para alunos | Quero começar" e "Para profissionais | Quero ser parceiro", Por que 369, benefícios por público (6+6, com fotos), Como começar em 2 trilhas com ícones, "Quer conhecer antes?" com telas reais do app (aluno no celular, parceiro no computador; nomes de exemplo), FAQ e fecho. Fotos tiradas do PDF da GRAZ (site/assets/brand/home-*.jpg); confirmar licença de uso web. Pendente: treino por IA que o parceiro não conseguiu usar (pedir print).
- Marca 369 (3 ar, água e alimento · 6 dias de cuidado · 9 meses; Tesla; "Respire. Repita. Renasça.") na página inicial do site (Por que 369?) e em "Como funciona" no app. Visão geral do aluno e do parceiro: espaço do vídeo da Ísis em primeiro e, logo abaixo, o feed de vídeos dos profissionais.
- Menu: no celular, rodapé com 4 atalhos por perfil + "Menu" (lista vertical); no computador, menu vertical. Números de novidades em cada item.
- Agenda (publicada e testada): parceiro cadastra serviços (duração, valor, sinal %), regras (quem agenda, antecedência,
  cancelamento, como pagar o sinal); "Liberar dia" abre 00h–23h e ele bloqueia o que não quer; aluno agenda pela vitrine
  (aguardando sinal → parceiro confirma), vê em "Minha agenda" e cancela; parceiro agenda os próprios alunos; avisos push.
  A 369 ainda não cobra: o sinal é pago direto ao parceiro. A agenda antiga (preço único, reservas do piloto) saiu da tela.
- Ísis por área (publicada e testada): treinos, fisioterapia, artes marciais, dietas (nutrição) e psicologia sem prescrição;
  usa o Radar da área e mexe na agenda a pedido. Menu e atalhos do parceiro mudam conforme a área.
- Termos e LGPD (publicado e testado): documentos versionados (Termos de Uso, Termos do Parceiro,
  Política de Privacidade, Consentimento de dados de saúde), editados e publicados no admin › Termos e LGPD. Aceite ÚNICO por
  perfil (aluno: 3 documentos; parceiro: 4), configurável; novo aceite com "o que mudou" quando o admin publica exigindo.
  Página pública /termos. Agente jurídico (IA com busca só em fontes oficiais) toda segunda 03:00 UTC ou "Analisar agora":
  achados com link e sugestões de texto que viram rascunho; nunca publica sozinho. Textos iniciais são rascunhos com
  [PREENCHER] (razão social, CNPJ, endereço, encarregado/DPO, e-mail, foro) — não publicam até completar. Revisão de advogado recomendada.

## Decisões e próximos passos
- Análise do app do Skip (branch main): trazer na ordem 1) evolução (feito), 2) treino guiado com cronômetro e
  sugestão de carga (feito), 3) Ísis analisando a evolução (feito), 4) desafios e hidratação (feito). Planos/créditos, carteira, ranking e dados
  clínicos só com pagamentos e jurídico (Fase 6).
- Roteiro do comercial (Jair/Tiago): itens 1 (registro), 2 (assistente) e 3 (IA lendo os registros) feitos com a Ísis;
  falta 4) gráfico de evolução para o aluno.
- Imagens/vídeos dos exercícios: plano grátis = animações próprias 369 (ou ExerciseDB, compra única, se preferir);
  plano pago = + vídeo do YouTube por busca automática (profissional pode trocar).
- Próximo: ampliar a biblioteca para os 30 exercícios mais usados (com revisão de um profissional), IA preferindo a biblioteca,
  campo de plano (grátis × pago) por aluno.
- Depois: mais de um profissional por aluno (personal + nutricionista), avaliação física e fotos de evolução (Fase 4),
  desafios/hidratação/e-books (Fase 5), pagamentos (Fase 6).
- Ranking da rede privado (SQL 78 aplicada): outros participantes aparecem só pelo nº de inscrição (ordem de cadastro) e iniciais; cada um vê o próprio nome, o aluno vê o do seu profissional e o profissional vê o dos seus alunos (SQL 79 aplicada). Campos de senha do /acesso (entrar, cadastro, nova senha) com botão de olho para mostrar/esconder (`src/components/ui/password-input.tsx`); telas antigas da Skip não foram mexidas.
- Ísis sugere vídeo do YouTube na Biblioteca de exercícios (admin) e em Meus exercícios (profissional): botão "Ísis, sugerir vídeo" no campo do vídeo. A função **radar** (modo vídeo) usa a busca na web do Claude só em youtube.com e confere cada vídeo no oEmbed público do YouTube; até 3 opções com miniatura, "Assistir aqui" e "Usar este vídeo" (só grava ao salvar o exercício). Para o profissional conta 1 uso de IA (devolvido se falhar ou não achar). Sem chave do YouTube nem da OpenAI. O antigo "Vídeos — piloto" (OpenAI, nunca publicado) saiu do menu do admin. Republicar **radar**.
- Revisão do fluxo do treino do aluno — fase 1 (só tela): em "Meu treino", card "Hoje" no topo (treino do dia, semana da periodização e o botão Começar; no descanso, o próximo treino com "Adiantar"); selo de origem (verde = do profissional; roxo = feito com a Ísis); descrição do plano recolhida em "Sobre este plano"; "Meus planos" (em uso, rascunhos com "Usar este" — vai para revisão se houver profissional — e os em revisão) com "Pedir treino à Ísis" e "Montar pelo questionário"; card "Meu acompanhamento" (próxima aula, check-in pendente, mensalidade em aberto; sem profissional, convite para encontrar um). "Treinos com IA" saiu do menu do aluno (a tela continua pelo botão). Componentes em `src/components/StudentTraining.tsx`. Próximas: fase 2 (tipo de pacote e avaliação por aula, SQL 80) e fase 3 (lado do profissional).
- Revisão do fluxo do treino do aluno — fase 2 (SQL 80, aplicada): pacote do aluno (presencial, semipresencial, online, offline) na ficha do aluno do profissional; o aluno vê em "Meu acompanhamento" ("3 de 8 aulas neste mês"). Depois de cada aula, o app pede a avaliação ao aluno (tela inicial e Meu treino): estrelas + comentário (com voz) ou "a aula não aconteceu". Nos pacotes não presenciais, avaliação do mês a partir do dia 20. Só contam pontos as aulas concluídas **e** avaliadas; a avaliação do mês vale 1 serviço. Componentes em `src/components/Coaching.tsx`, chamadas em `src/lib/supabase/coaching.ts`.
- Pacotes do profissional (SQL 81, aplicada): menu "Meus pacotes" do parceiro (nome, tipo, preço/mês, aulas/mês, o que inclui, ativo); pacotes ativos na vitrine; na ficha do aluno o profissional escolhe um dos seus pacotes e pode ligar a mensalidade com o preço. O tipo do pacote continua definindo a avaliação (aula a aula e, nos não presenciais, o mês).
- Revisão do fluxo do treino — fase 3 (SQL 82, aplicada): o menu do parceiro virou "Pacotes e acompanhamento" com as abas "Acompanhamento do mês" (aulas para fechar com Concluída/Faltou e o que o aluno disse; números do mês; um cartão por aluno com pacote, aulas, avaliações e avisos; "Abrir ficha"/"Escolher pacote") e "Meus pacotes". No home do parceiro aparece o aviso das aulas para fechar.
- Anti-robô (Cloudflare Turnstile) nas telas Entrar, Criar conta, Recuperar senha e Reenviar confirmação (`src/components/AntiBot.tsx`; token enviado ao Supabase Auth como `captchaToken`). CSP de /acesso libera challenges.cloudflare.com. Chave PÚBLICA do site em `vite.access.config.ts` (VITE_TURNSTILE_SITE_KEY), publicada em 25/12/2026; Captcha (Turnstile) ligado no Supabase e testado pelo proprietário em 25/12/2026. Ordem: 1) publicar com a chave do site; 2) só depois ligar Captcha (Turnstile + chave secreta) no Supabase → Authentication → Attack Protection. Ao contrário, ninguém consegue entrar.
