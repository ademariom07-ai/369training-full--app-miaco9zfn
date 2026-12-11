# Melhorias de prescrição (áudios do proprietário, dezembro/2026)

O proprietário está mandando áudios de demonstração de outros apps. Combinado: juntar todos e fazer as mudanças no final.

## Áudio 1: musculação (prescrição automática)
- Academia completa ou só os aparelhos que a academia tem (salvo como "Minha academia").
- Objetivos técnicos: hipertrofia, força, emagrecimento, fortalecimento, funcional, HIIT, dor, mobilidade, 60+.
- Modalidade e modelo de periodização.
- Ênfase por grupo muscular.
- Frequência semanal e padrão da prescrição (A, AB, ABC... até ABCDEF, full body).
- Gera a progressão completa, fichas A até F; profissional arrasta para reordenar/trocar.

Hoje no 369: IA com objetivo (8, linguagem do aluno), nível, dias, minutos, local, equipamentos (não salvos), lesões e PAR-Q; plano por dia da semana; edição sem arrastar.

## Áudio 2: corrida (prescrição automática)
- Escolhe o atleta e o nível; a VAM (velocidade aeróbia máxima) vem do teste do aluno.
- Escolhe a prova (5 km, 10 km, 21 km, 42 km...), modelo de periodização, frequência semanal, total de semanas e volume semanal (km).
- Gera o plano completo; visualização semana por semana.
- Cada sessão: aquecimento, série principal, volta à calma, com ritmos (min/km) calculados da VAM.

Hoje no 369: modalidade corrida com cronômetro e voz; não há teste de VAM, provas, semanas nem ritmos calculados.

## Áudio 3: testes de corrida e app com a marca do profissional
- Tela "Teste" com tipos: pista (distância fixa, ex. 1.000 m, 3.000 m, Cooper 12 min), esteira, teste por tempo e resultado de prova.
- Escolhe o aluno, o teste feito e digita o tempo (ou a distância).
- Calcula na hora: VO2 máximo, VAM e zonas de intensidade (ritmos por zona).
- Esses números alimentam a prescrição e a periodização da corrida (áudio 2).
- App personalizado: o aluno vê o app com logo, cor e nome do profissional (white label).

Hoje no 369: não há testes nem cálculo de VO2/VAM/zonas. O app tem só a marca 369; o profissional aparece na vitrine, não há tema por profissional.

## Áudio 4: visão do aluno durante o treino
- Aluno abre e já vê o treino de hoje; "Iniciar treino".
- Escolhe o exercício, vê as instruções, registra peso, repetições e observação.
- Completou a série: grava na hora.
- Terminou o exercício: responde o esforço (por exercício) e o app calcula e grava tudo.

Hoje no 369 (WorkoutRunner): já tem treino de hoje, iniciar, vídeo, repetições e carga por série, descanso com voz, sugestão de carga, esforço (0-10) e dor no fim do treino, observação do treino.
Faltam: esforço por exercício; observação por exercício/série; gravar cada série (hoje salva só o resumo: nº de séries, últimas reps, maior carga); salvar parcial durante o treino (hoje grava só ao concluir); cálculos (volume total = séries × reps × carga, recordes) para aluno e profissional.

## Áudio 5: ranking de exercícios por músculo (pode ir no Radar 369)
- 17 músculos (peitoral, costas, tríceps, quadríceps, glúteo...), cada um com ranking: posição e nota 0-100.
- Toca no exercício: ficha técnica com posição, "o ajuste que faz diferença" e "o erro a evitar".
- ~150 fichas; quando existe, o estudo por trás da nota. "Saiba mais" abre o ranking completo.
- Proprietário: este pode ir dentro do Radar 369.

Hoje no 369: Radar 369 (estudos e notas para parceiros, com nível de evidência); biblioteca de exercícios (exercise_library: nome, músculos, instruções, dicas por fase, vídeo, nível, equipamento). Não há ranking, nota nem vínculo exercício ↔ estudo.
Cuidado: notas e textos precisam ser nossos (não copiar o ranking do outro app), com fonte citada e revisão de um profissional de educação física antes de publicar.

## Áudio 6: a rotina do profissional (automação e relacionamento)
- Nada no WhatsApp: tudo dentro do app.
- Avaliações respondidas pelo aluno automaticamente (formulários enviados sozinhos, ex. check-in semanal/mensal).
- Cobranças automáticas (mensalidade recorrente da consultoria).
- IA monta os treinos "do jeito que eu ensinei": o profissional ensina o estilo dele (modelos, exercícios preferidos, regras) e só revisa e ajusta.
- Tempo livre vai para vender e para relacionamento: mandar áudio aos alunos, mandar print dos gráficos de treino, manter a retenção.
- Alunos postam o treino nos stories divulgando a consultoria (cartão pronto para compartilhar com a marca do profissional).

Hoje no 369: chat dentro do app (texto); avaliação física salva pelo profissional ou aluno; pagamentos pelo Mercado Pago; IA de treino com revisão (rascunho → revisão → publicado); gráficos de evolução; push.
Faltam: formulário de check-in agendado automático; cobrança recorrente automática; "estilo do profissional" para a IA (modelos/regras próprias); mensagem de áudio no chat; enviar gráfico do aluno no chat com um toque; cartão de treino concluído para stories (imagem com marca 369 + profissional); painel de retenção (alunos sem treinar, plano vencendo).

## Ordem de execução proposta (09/12/2026)
1. [feito, SQL 69] Registro completo do treino (áudio 4): cada série gravada na hora, esforço e observação por exercício, volume e recordes. Base de dados para a Ísis, gráficos, stories e retenção.
2. [feito, SQL 70] Relacionamento (áudio 6): cartão para stories; enviar gráfico no chat; áudio no chat; painel de retenção com alunos do app (a Ísis já aponta sumidos no CRM: estender aos alunos e mandar pelo chat do app, não WhatsApp).
3. [feito, SQL 71] "Meu jeito de prescrever" + prescrição completa (áudios 1 e 6): Minha academia salva, objetivos técnicos, divisão A–F, ênfase muscular; Ísis e routine-ai passam a seguir as regras e modelos do profissional; arrastar para reordenar.
4. [feito, SQL 72] Periodização em semanas (áudios 1 e 2): plano com várias semanas; aluno vê a semana atual; Ísis ajusta a próxima semana pelos registros.
5. [feito, SQL 73] Corrida (áudios 3 e 2): testes → VO2 máx, VAM, zonas (cálculo sem IA) → plano de corrida com ritmos.
6. [feito, SQL 74] Check-in automático e mensalidade recorrente (áudio 6): Ísis resume as respostas do check-in para o profissional.
7. [feito, SQL 75 + 76] Ranking de exercícios no Radar (áudio 5). Simplificado no SQL 76 (pedido do proprietário, 11/12/2026): sem revisão; a nota junta três fontes — pesquisa científica, profissionais da web (pesquisa automática diária pela função radar) e profissionais da plataforma (o que prescrevem); Ísis e routine-ai usam o ranking na ênfase muscular.
8. Marca do profissional (áudio 3): decisão do proprietário (sugestão: opção leve).
