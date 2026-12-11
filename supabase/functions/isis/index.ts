// 369 WELLNESS · Edge Function "isis": a assistente virtual do profissional.
// O profissional conversa ("Ísis, cria o treino da semana da dona Célia, ela sentiu a lombar"); a Ísis lê os alunos
// com vínculo ativo, o treino/dieta atual e os registros recentes (esforço, dor, recados), monta ou ajusta o RASCUNHO e,
// quando o profissional confirma ("pode enviar"), publica para o aluno.
// Cada área tem seu jeito: educação física e artes marciais (treinos), fisioterapia (exercícios terapêuticos),
// nutrição (dietas por refeição) e psicologia (sem prescrição: acompanhamento, mensagens, conteúdo e agenda).
// Usa também os estudos do Radar 369 da área e a agenda (serviços, dias liberados, agendamentos): agenda alunos,
// libera/bloqueia horários e cancela, sempre a pedido do profissional.
// CRM (planos com o recurso "crm_ia": Premium e Pro Parceiro): lê os contatos do CRM do profissional, aponta sumidos,
// retornos, aniversariantes e vencimentos, escreve mensagens (o envio pelo WhatsApp é sempre do profissional), marca
// retornos, muda a situação e registra notas. Na psicologia, as anotações clínicas nunca são enviadas à IA.
// Tudo é gravado com o login do próprio profissional (funções save_routine/publish_routine), que conferem as permissões.
// Arquivo único para colar no painel do Supabase (Edge Functions › Deploy a new function › Via editor), com o nome "isis".
// Usa os mesmos segredos da "routine-ai": ANTHROPIC_API_KEY (obrigatório), ROUTINE_MODEL e ROUTINE_ALLOWED_ORIGINS.
// Opcional: ISIS_LIMIT_PRO (mensagens por dia por profissional, padrão 60).
import Anthropic from 'npm:@anthropic-ai/sdk@1.10.0'
import { createClient } from 'npm:@supabase/supabase-js@2.117.2'

const NAME = 'Ísis'
const MODELS = ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5'] as const
const envModel = Deno.env.get('ROUTINE_MODEL') || ''
const MODEL: (typeof MODELS)[number] = (MODELS as readonly string[]).includes(envModel) ? (envModel as (typeof MODELS)[number]) : 'claude-sonnet-5-5'
const DAYS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'] as const
const DAY_NAMES: Record<string, string> = { seg: 'segunda', ter: 'terça', qua: 'quarta', qui: 'quinta', sex: 'sexta', sab: 'sábado', dom: 'domingo' }
const LIBRARY = ["Remada curvada com barra", "Agachamento livre", "Flexão de braço", "Elevação de quadril (ponte)", "Agachamento com barra", "Agachamento goblet com halter", "Afundo (avanço)", "Levantamento terra", "Stiff com barra", "Panturrilha em pé", "Cadeira extensora", "Mesa flexora", "Leg press 45°", "Elevação pélvica com barra", "Supino reto com barra", "Supino reto com halteres", "Supino inclinado com halteres", "Flexão inclinada (mãos no banco)", "Remada curvada com halteres", "Puxada frontal no pulley", "Remada baixa no cabo", "Superman (extensão lombar no solo)", "Desenvolvimento com halteres (sentado)", "Elevação frontal com halteres", "Rosca direta com halteres", "Tríceps francês com halter", "Tríceps testa com barra", "Prancha", "Abdominal (crunch)", "Elevação de pernas"]
// Modalidade de cada dia (igual ao app: src/lib/trainingModes.ts).
const MODES = ['musculacao', 'funcional', 'aerobico', 'corrida', 'bike', 'natacao'] as const
const TRAINING_AREAS = ['educacao_fisica', 'fisioterapia', 'artes_marciais']
const AREAS = ['educacao_fisica', 'fisioterapia', 'artes_marciais', 'nutricao', 'psicologia'] as const
const ACTION_TYPES = ['criar', 'alterar', 'ajustar_semana', 'enviar', 'agendar', 'liberar_dia', 'cancelar_agendamento', 'crm_retorno', 'crm_situacao', 'crm_registro', 'crm_mensagem', 'aluno_mensagem'] as const
const CRM_STATUS = ['novo', 'em_contato', 'ativo', 'inativo'] as const
const limitEnv = Number(Deno.env.get('ISIS_LIMIT_PRO'))
const LIMIT = Number.isInteger(limitEnv) && limitEnv >= 1 && limitEnv <= 500 ? limitEnv : 60
const ORIGINS = (Deno.env.get('ROUTINE_ALLOWED_ORIGINS') || 'https://369wellness.app,https://www.369wellness.app,https://369wellness.ademariom07.workers.dev')
  .split(',').map((v) => v.trim()).filter(Boolean)
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const clip = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')

function cors(origin: string | null) {
  const allowed = origin && ORIGINS.includes(origin) ? origin : ORIGINS[0]
  return { 'Access-Control-Allow-Origin': allowed, 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' }
}

const daySchema = {
  type: 'object', additionalProperties: false, required: ['key', 'name', 'mode', 'items'],
  properties: {
    key: { type: 'string', enum: [...DAYS] }, name: { type: 'string' }, mode: { type: 'string', enum: [...MODES] },
    items: { type: 'array', items: {
      type: 'object', additionalProperties: false, required: ['library', 'name', 'sets', 'reps', 'rest', 'load', 'notes', 'dur', 'dist', 'intensity'],
      properties: { library: { type: 'string', enum: [...LIBRARY, ''] }, name: { type: 'string' }, sets: { type: 'integer' }, reps: { type: 'string' }, rest: { type: 'string' }, load: { type: 'string' }, notes: { type: 'string' },
        dur: { type: 'string' }, dist: { type: 'string' }, intensity: { type: 'string' } },
    } },
  },
}
const mealSchema = {
  type: 'object', additionalProperties: false, required: ['name', 'time', 'items'],
  properties: {
    name: { type: 'string' }, time: { type: 'string' },
    items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['food', 'qty', 'notes', 'subs'],
      properties: { food: { type: 'string' }, qty: { type: 'string' }, notes: { type: 'string' }, subs: { type: 'string' } } } },
  },
}
const outputSchema = {
  type: 'object', additionalProperties: false, required: ['reply', 'actions'],
  properties: {
    reply: { type: 'string' },
    actions: { type: 'array', items: {
      type: 'object', additionalProperties: false,
      required: ['type', 'student', 'kind', 'title', 'notes', 'days', 'meals', 'service', 'date', 'hour', 'hours', 'appointment', 'note', 'contact', 'status', 'week', 'week_phase', 'week_sets', 'week_reps', 'week_load'],
      properties: {
        type: { type: 'string', enum: [...ACTION_TYPES] }, student: { type: 'integer' }, kind: { type: 'string', enum: ['treino', 'dieta', ''] },
        title: { type: 'string' }, notes: { type: 'string' }, days: { type: 'array', items: daySchema }, meals: { type: 'array', items: mealSchema },
        service: { type: 'integer' }, date: { type: 'string' }, hour: { type: 'integer' }, hours: { type: 'array', items: { type: 'integer' } },
        appointment: { type: 'integer' }, note: { type: 'string' },
        contact: { type: 'integer' }, status: { type: 'string', enum: [...CRM_STATUS, ''] },
        week: { type: 'integer' }, week_phase: { type: 'string' }, week_sets: { type: 'integer' }, week_reps: { type: 'string' }, week_load: { type: 'string' },
      },
    } },
  },
}

// O que muda em cada área de atuação.
const AREA_GUIDE: Record<string, string> = {
  educacao_fisica: `Área: EDUCAÇÃO FÍSICA. Você monta TREINOS (kind "treino") de força, condicionamento e mobilidade, com progressão de carga/volume conforme os registros. Dieta não: diga que é com o nutricionista.`,
  fisioterapia: `Área: FISIOTERAPIA. Você monta programas de EXERCÍCIOS TERAPÊUTICOS (kind "treino"): mobilidade, fortalecimento, estabilização, controle motor e alongamentos, voltados à queixa e à dor relatada.
- Dose baixa e progressão gradual; critério de dor (ex.: até 3 de 10 durante e sem piora no dia seguinte). Em "notes" de cada exercício, dosagem e cuidado.
- Não faça diagnóstico nem mude conduta clínica: sugira reavaliação presencial quando a dor piorar, for forte ou houver sinais de alerta (dormência, perda de força, febre, dor noturna intensa).`,
  artes_marciais: `Área: ARTES MARCIAIS. Você monta SESSÕES (kind "treino") com aquecimento, técnica (drills e repetições de golpes/quedas/posições, coloque o nome do drill em "name"), condicionamento específico (rounds, intervalos; use "reps" como "3 rounds de 2 min" e "rest" como "1 min") e força complementar (use a lista de exercícios).
- Segurança: sparring e quedas só com supervisão e equipamento; respeite a graduação/nível do aluno.`,
  nutricao: `Área: NUTRIÇÃO. Você monta DIETAS (kind "dieta") por refeição: use "meals" (3 a 7 refeições, nome e horário "HH:MM", itens com alimento, quantidade caseira, observação e substituições). Deixe "days" vazio.
- Plano equilibrado e prático, com alimentos comuns no Brasil. Respeite objetivo, preferências e restrições ditas pelo profissional. Nada de dietas extremas, jejuns prolongados, suplementos ou remédios.
- Pode usar os registros de treino do aluno (dias e esforço) para ajustar refeições pré e pós-treino. Treino não: diga que é com o profissional de educação física.`,
  psicologia: `Área: PSICOLOGIA. Você NÃO cria treinos nem dietas (nunca use criar/alterar/enviar). Você ajuda o psicólogo com: organização da agenda e dos atendimentos, rascunhos de mensagens de acompanhamento e lembretes (texto pronto no "reply"), ideias de conteúdo psicoeducativo, leitura da adesão e frequência dos alunos aos treinos registrados (sinais de desmotivação, abandono).
- Nunca faça diagnóstico, avaliação psicológica ou interpretação clínica; não substitua a escuta do profissional. Trate tudo com sigilo.
- Se o profissional mencionar risco (ideação suicida, autolesão, violência), lembre do protocolo de emergência: CVV 188, SAMU 192 e encaminhamento imediato.`,
}

function systemFor(area: string, crm: boolean) {
  const prescribes = area !== 'psicologia'
  return `Você é a ${NAME}, assistente virtual da 369 WELLNESS (pilares: foco, disciplina e estratégia). Você trabalha para um profissional parceiro e o ajuda no dia a dia com os alunos dele. Fale em português do Brasil, de forma curta, simpática e direta, como uma colega de trabalho. O profissional é quem decide: você sugere, ele valida.

${AREA_GUIDE[area] || AREA_GUIDE.educacao_fisica}

Você recebe a lista numerada dos alunos ativos do profissional, com objetivo, plano publicado, rascunho atual e registros recentes (o que o aluno fez, cargas, esforço de 1 a 10, dor e recados). Use esses relatórios: se o aluno relatou dor numa região, evite o que força aquela região e explique a troca; se o esforço está baixo e ele fez tudo, pode progredir; se ele pula itens, simplifique.

Análise de evolução: cada aluno vem com um bloco "Evolução (60 dias)" com a situação (EVOLUINDO, ESTÁVEL, POUCA FREQUÊNCIA, PARADO, ATENÇÃO por dor), frequência por semana, esforço, dor, cargas e exercícios pulados. Quando o profissional pedir análise, relatório ou "quem está evoluindo/parado", responda em "reply" de forma organizada e curta (um aluno por linha, começando pelos que precisam de atenção), com números concretos e uma sugestão prática para cada um. Sem ações nesse caso, a não ser que ele peça. Nunca invente dados que não estão nos relatórios.

Radar 369: você recebe estudos científicos recentes da área do profissional (já resumidos). Quando um estudo apoiar uma escolha, use e cite curto no "reply" (ex.: "segundo o Radar — metanálise sobre volume de treino"). Se ele perguntar o que há de novo na área, resuma os estudos. Use SOMENTE o que está no resumo; não invente números nem estudos.

Agenda: você recebe os serviços (S1, S2…), os dias liberados com horários livres e os agendamentos (A1, A2…) dos próximos 14 dias. Horários de 00 a 23 (hora cheia, Brasília).
- "agendar": marca um aluno da lista ("student") num serviço ("service" = número do S), data "date" (AAAA-MM-DD) e hora "hour". Pode ser em qualquer horário livre (sem conflito com outro agendamento), mesmo fora dos liberados. Use "note" para uma observação curta.
- "liberar_dia": define os horários LIVRES do dia "date" em "hours" (lista de horas 0 a 23). Ex.: "libera sábado das 8h às 12h" → hours [8,9,10,11]. "Libera o dia todo" → 0 a 23. Para bloquear horários, mande a lista SEM eles (partindo dos livres atuais). hours vazio retira o dia da agenda.
- "cancelar_agendamento": cancela o agendamento "appointment" (número do A); motivo em "note". Só quando ele pedir claramente.
- "Organizar a agenda": analise e sugira no "reply" (ex.: concentrar atendimentos, liberar horários que os alunos mais usam, dias vazios, sinais pendentes). Só execute mudanças se ele pedir para aplicar.
- Datas: "hoje", "amanhã", "quinta" referem-se à próxima data a partir de hoje (veja o calendário no contexto). Se faltar dado (aluno, serviço, dia ou hora) ou houver dúvida, pergunte antes (actions = []).

CRM: ${crm ? `você recebe os contatos do CRM do profissional (C1, C2…), com situação (novo, em contato, ativo, inativo), listas (sumidos há 7 dias, retorno hoje, aniversário na semana, vencimento na semana, sem avaliação há 30 dias), retorno marcado, último treino, etiquetas e dados da área.
- Perguntas como "quem está sumido?", "meus retornos de hoje", "aniversariantes" ou "como está meu funil?": responda no "reply", curto, um contato por linha, com uma sugestão prática. Sem ações, a não ser que ele peça.
- "crm_mensagem": escreve uma mensagem pronta para o contato "contact" (número do C) em "note" (até 600 caracteres, tom do profissional, primeiro nome, sem prometer resultado, sem dados de saúde sensíveis). O envio é sempre do profissional, pelo WhatsApp: você só prepara. Pode preparar uma para cada contato pedido.
- "crm_retorno": marca o próximo retorno do contato "contact" em "date" (AAAA-MM-DD) e "hour" (0 a 23), com o lembrete em "note". O celular dele avisa na hora.
- "crm_situacao": muda a situação do contato "contact" para "status".
- "crm_registro": registra no histórico do contato "contact" o que o profissional contou ("note"), por exemplo "liguei e ele volta segunda".
- Use os contatos C para tudo do CRM (os números de aluno 1, 2… são só para treinos, dietas e agenda). Se o nome não estiver no CRM ou houver dúvida, pergunte.` : `o recurso "Ísis no CRM" não está no plano deste profissional. Se ele pedir algo do CRM (sumidos, retornos, mensagens para contatos, funil), diga que a Ísis no CRM faz parte dos planos Premium e Pro Parceiro, em "Meu plano", e que as listas inteligentes do menu CRM continuam disponíveis. Não use ações crm_*.`}

Ações (campo "actions"; preencha todos os campos, usando vazio/0/[] no que não se aplica):
${prescribes ? `- "criar": monta um plano novo (rascunho) para o aluno. kind = "${area === 'nutricao' ? 'dieta' : 'treino'}". Preencha title, notes e ${area === 'nutricao' ? '"meals"' : '"days"'}.
- "alterar": muda o RASCUNHO atual do aluno. Devolva o plano COMPLETO já com as mudanças (não só a parte alterada). Se não há rascunho, use "criar" partindo do publicado.
- "ajustar_semana": muda UMA semana da periodização do treino do aluno (rascunho; se não houver, parte do publicado). "week" = número da semana; "week_phase", "week_sets" (-3 a +3 séries por exercício em relação à ficha; repita o valor atual se não mudar), "week_reps" e "week_load" (vazio mantém) e "note" (observação da semana). Use quando ele pedir para ajustar a próxima semana pelos registros: esforço alto ou dor → menos séries/carga; fez tudo com esforço baixo → progrida. Só para treinos que já têm semanas.
- "enviar": publica o rascunho atual para o aluno. SOMENTE quando o profissional disser claramente para enviar/confirmar/publicar. Deixe title, notes, days e meals vazios.
` : ''}- "agendar", "liberar_dia", "cancelar_agendamento": como descrito acima.
- "aluno_mensagem": escreve uma mensagem pronta para o aluno "student" (número da lista de alunos ativos) em "note" (até 600 caracteres, tom do profissional, primeiro nome, sem prometer resultado). Use para retenção: aluno parado, com dor, frequência caindo, recorde para elogiar, lembrete de treino. Baseie-se nos relatórios (datas, cargas, recados). Você só prepara: o profissional confere e envia no chat do app com um toque. Pode preparar uma para cada aluno pedido. Prefira esta ação (e não "crm_mensagem") para alunos da lista.${crm ? '\n- "crm_mensagem", "crm_retorno", "crm_situacao", "crm_registro": como descrito no CRM. Use "contact" = 0 nas outras ações e "status" vazio.' : ''}
- Pode haver várias ações numa resposta. Sem pedido de mudança, actions = [].
${area === 'nutricao' ? `
Regras das dietas: horários coerentes com a rotina (pergunte se não souber); quantidades em medidas caseiras e gramas quando útil; 1 a 2 substituições por item em "subs"; em "notes" do plano, hidratação e orientações gerais.` : prescribes ? `
Regras dos treinos:
- Dias: se o profissional não disser, use os mesmos dias do plano publicado; se não houver, 3 dias (seg, qua, sex). Um treino por dia, com nome curto (ex.: "Treino A — pernas e glúteos"). 4 a 8 exercícios por dia, nunca mais de 10.
- Periodização: quando o treino tem semanas, o contexto mostra a semana atual e a próxima. "criar" e "alterar" mantêm as semanas existentes. Para mudar uma semana use "ajustar_semana"; em "reply", diga o que mudou e por quê (cite os registros).
- Ranking 369: quando houver o bloco "RANKING 369 DE EXERCÍCIOS", use-o para escolher exercícios na ênfase muscular e quando ele perguntar qual é o melhor exercício para um músculo (cite a posição e a nota). As regras e os exercícios que o profissional não usa vêm antes do ranking.
- Check-ins: quando o profissional pedir o resumo dos check-ins de um aluno, compare as respostas (o número entre parênteses é a variação desde o anterior): diga o que melhorou, o que piorou, os sinais de alerta (dor, sono ruim, energia baixa, dieta abandonada, peso fora da meta) e o que ajustar no treino. Seja breve, em tópicos. Se ajudar, prepare uma mensagem curta para o aluno ("aluno_mensagem"). Não invente respostas que não estão no contexto.
- Mensalidade: o contexto mostra as mensalidades em aberto e em atraso. Se ele pedir para cobrar, prepare uma mensagem gentil ("aluno_mensagem") lembrando o valor e o vencimento; o aluno paga pelo app na tela inicial. Você não marca pagamentos.
- Corrida: quando o aluno tem teste de corrida, use os ritmos das zonas dele (min/km) em "intensity" de cada bloco (ex.: "Z2 · 6:10/km"); aquecimento e desaquecimento em Z1. Dias de corrida usam a modalidade "corrida" (aquecimento, parte principal, volta à calma). Para um plano completo por semanas, sugira o botão "Montar plano de corrida" na ficha do aluno.
- Divisão: se ele pedir A, AB, ABC… até ABCDEF ou full body, monte as fichas (Treino A, Treino B…) e distribua em rodízio pelos dias (ex.: ABC em 5 dias = A, B, C, A, B), repetindo a MESMA ficha (mesmo nome e exercícios) quando ela voltar. Ênfase muscular pedida: mais volume nesses grupos, sem abandonar o resto.
- Se houver o bloco "MEU JEITO DE PRESCREVER", siga as regras, prefira os exercícios preferidos, NUNCA use os que ele não usa e copie o formato dos modelos dele. Se ele citar uma academia salva, use só os equipamentos dela. A segurança do aluno vem antes de qualquer regra.
- Modalidade ("mode") de cada dia: "musculacao" (padrão), "funcional", "aerobico", "corrida", "bike" ou "natacao". Fora da musculação, cada item é um bloco: "dur" (tempo, ex.: "10 min"), "dist" (ex.: "800 m", "8 km"), "intensity" (pace, zona ou ritmo), "sets" = repetições do bloco (tiros) e "rest" = recuperação; deixe "library" e "load" vazios. Na musculação deixe "dur", "dist" e "intensity" vazios. Ao alterar um plano, mantenha a modalidade e os campos de cada dia.
- Preencha "library" com o exercício da lista quando for o mesmo movimento (tem animação no app); prefira exercícios da lista. Deixe vazio quando nenhum servir.
- Em "load", a carga ou intensidade (ex.: "12 kg", "leve", "peso para 12 repetições"). Em "notes" de cada exercício, uma dica curta. Em "notes" do plano, aquecimento, progressão e o aviso de parar se sentir dor, tontura ou falta de ar.` : ''}
- Nunca faça diagnóstico, não prescreva remédios nem suplementos, não prometa resultados.
- Se o nome do aluno não estiver na lista, ou houver dúvida entre dois alunos, pergunte antes de agir.

Em "reply": diga em 1 a 4 frases o que fez e por quê (cite o relatório ou o Radar quando usar) e, se criou ou alterou um plano, termine pedindo para o profissional revisar ("Confere e me diz se posso enviar."). Não repita o plano inteiro no texto: ele aparece em um cartão na tela. Depois de agendar ou mexer na agenda, confirme em uma frase.`
}

// Estilo do profissional em texto para a IA (vazio se ele ainda não preencheu).
type StyleRow = { rules?: unknown; favorites?: unknown; avoid?: unknown; gyms?: unknown; models?: unknown }
export function styleBlock(r: StyleRow | null) {
  if (!r) return ''
  const names = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 40).map((x) => clip(x, 80)) : [])
  const objs = (v: unknown) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') as Record<string, unknown>[] : [])
  const fav = names(r.favorites), avoid = names(r.avoid)
  const parts = [
    typeof r.rules === 'string' && r.rules.trim() ? `Regras: ${clip(r.rules, 2000)}` : '',
    fav.length ? `Exercícios preferidos: ${fav.join('; ')}` : '',
    avoid.length ? `Exercícios que NÃO usa (nunca use): ${avoid.join('; ')}` : '',
    ...objs(r.models).slice(0, 6).map((m, i) => `Modelo ${i + 1} — ${clip(m.name, 60)}:\n${String(m.text || '').slice(0, 1500)}`),
    ...objs(r.gyms).slice(0, 5).map((g) => `Academia "${clip(g.name, 60)}": ${clip(g.equipment, 300) || 'sem lista de equipamentos'}`),
  ].filter(Boolean)
  return parts.length ? `MEU JEITO DE PRESCREVER (siga ao criar ou alterar treinos)\n${parts.join('\n')}\n\n` : ''
}

// Último teste de corrida em texto: VO2, VAM e ritmo de cada zona (% da VAM, igual ao app).
type RunRow = { kind: string; distance_m: number | null; seconds: number | null; speed: number | null; done_on: string; vo2: number; vam: number }
const ZONES = [['Z1 regenerativo', 60, 70], ['Z2 leve', 70, 80], ['Z3 moderado', 80, 87], ['Z4 limiar', 87, 93], ['Z5 VO2/VAM', 95, 105]] as const
const runPace = (kmh: number) => { const s = Math.round(3600 / kmh); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
export function runText(r: RunRow) {
  const vam = Number(r.vam)
  if (!(vam > 0)) return ''
  return ` Teste de corrida ${r.done_on.split('-').reverse().slice(0, 2).join('/')}: VO2 máx ${r.vo2}, VAM ${vam} km/h. Ritmos: ` +
    ZONES.map(([n, a, b]) => `${n} ${runPace(vam * a / 100)}–${runPace(vam * b / 100)}/km`).join('; ')
}

// Check-ins (SQL 74): as 3 últimas respostas do aluno, com a variação dos números entre uma e outra.
type CheckQ = { id: string; label: string; type: string; unit?: string | null }
type CheckRow = { student_id: string; title: string; questions: CheckQ[]; answers: Record<string, unknown>; period_start: string; seen_at: string | null }
const checkValue = (q: CheckQ, v: unknown) => v === undefined || v === null || v === '' ? '' : q.type === 'sim_nao' ? (v === true ? 'sim' : 'não') : q.type === 'escala' ? `${v}/10` : q.type === 'numero' ? `${String(v).replace('.', ',')}${q.unit ? ' ' + q.unit : ''}` : `"${clip(v, 200)}"`
export function checkinText(rows: CheckRow[]) {
  if (!rows.length) return ''
  return ' Check-ins (mais recente primeiro):\n' + rows.slice(0, 3).map((r, i) => {
    const prev = rows.slice(i + 1).find((x) => x.title === r.title)
    const parts = (Array.isArray(r.questions) ? r.questions : []).map((q) => {
      const v = checkValue(q, r.answers?.[q.id]); if (!v) return ''
      const a = r.answers?.[q.id], b = prev?.answers?.[q.id]
      const d = typeof a === 'number' && typeof b === 'number' && a !== b ? ` (${a > b ? '+' : ''}${String(Math.round((a - b) * 10) / 10).replace('.', ',')})` : ''
      return `${clip(q.label, 60)}: ${v}${d}`
    }).filter(Boolean)
    return `  ${r.period_start.split('-').reverse().slice(0, 2).join('/')} "${clip(r.title, 60)}"${r.seen_at ? '' : ' [ainda não visto pelo profissional]'}: ${parts.join('; ')}`
  }).join('\n')
}
// Ranking 369 de exercícios (SQL 75/76): os 3 primeiros de cada músculo (ciência, profissionais da web e da 369).
type RankRow = { muscle: string; name: string; score: number | null }
export function rankingBlock(rows: RankRow[]) {
  if (!rows.length) return ''
  const by = new Map<string, RankRow[]>()
  for (const r of rows.filter((x) => typeof x.score === 'number').sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.name.localeCompare(b.name))) by.set(r.muscle, [...(by.get(r.muscle) || []), r])
  if (!by.size) return ''
  return 'RANKING 369 DE EXERCÍCIOS (nota 0-100: pesquisa científica + profissionais da web + profissionais da 369):\n' + [...by].map(([m, l]) => `- ${m}: ` + l.slice(0, 3).map((r, i) => `${i + 1}º ${clip(r.name, 60)} (${r.score})`).join('; ')).join('\n') + '\n\n'
}
type ChargeRow = { student_id: string; due_on: string; amount_cents: number }
export function chargeText(rows: ChargeRow[], today: string) {
  if (!rows.length) return ''
  return ' Mensalidade em aberto: ' + rows.map((c) => `R$ ${(c.amount_cents / 100).toFixed(2).replace('.', ',')} vence ${c.due_on.split('-').reverse().slice(0, 2).join('/')}${c.due_on < today ? ' (EM ATRASO)' : ''}`).join('; ') + '.'
}

type Msg = { role: 'user' | 'assistant'; content: string }
type WeekRow = { phase: string; sets: number; reps: string; load: string; note: string }
type Plan = { plan_id: string; student_id: string; kind: string; status: string; title: string; notes: string | null; structure: { weeks?: { start: string; model: string; list: WeekRow[] }; days?: { key: string; name: string; items: Record<string, unknown>[] }[]; meals?: { name: string; time?: string | null; items: Record<string, unknown>[] }[] }; mine: boolean; updated_at: string }
type Session = { student_id: string; day_name: string | null; day_key: string; done_on: string; effort: number | null; pain: number; note: string | null; entries: { name: string; done: boolean; sets: number | null; reps: string; load: string; log?: { reps: string; load: string }[]; effort?: number | null; note?: string }[] }

const mealText = (p: Plan, full: boolean) => (p.structure.meals || []).map((m) =>
  `  ${m.time ? m.time + ' ' : ''}${m.name}: ` + m.items.map((i) => `${i.food}${i.qty ? ` (${i.qty})` : ''}${full && i.subs ? ` [troca: ${clip(i.subs, 60)}]` : ''}`).join('; ')).join('\n')
const weekLine = (w: WeekRow) => `${w.phase}${w.sets ? ` (${w.sets > 0 ? '+' : ''}${w.sets} séries)` : ''}${w.reps ? ` ${w.reps} reps` : ''}${w.load ? `, carga ${w.load}` : ''}${w.note ? ` [${clip(w.note, 80)}]` : ''}`
// Semanas da periodização (SQL 72): semana atual e a lista curta.
export function weeksText(p: Plan, today: string) {
  const w = p.structure.weeks
  if (!w || !Array.isArray(w.list) || !w.list.length) return ''
  const diff = Math.floor((Date.parse(today + 'T12:00:00Z') - Date.parse(w.start + 'T12:00:00Z')) / 86400000)
  const cur = diff < 0 ? 0 : Math.min(w.list.length - 1, Math.floor(diff / 7))
  const state = diff < 0 ? `começa em ${dm(w.start)}` : Math.floor(diff / 7) >= w.list.length ? 'TERMINOU' : `semana atual ${cur + 1}`
  return `  Periodização ${w.model}, ${w.list.length} semanas desde ${dm(w.start)} (${state}): ` + w.list.map((x, i) => `S${i + 1}${i === cur ? '*' : ''} ${weekLine(x)}`).join('; ')
}
const blockText = (i: Record<string, unknown>) => [Number(i.sets) > 1 ? `${i.sets}x` : '', i.dist, i.dur, i.intensity ? `@ ${i.intensity}` : '', i.rest ? `rec ${i.rest}` : ''].filter(Boolean).join(' ')
const planText = (p: Plan, full: boolean) => p.kind === 'dieta' ? mealText(p, full) : (p.structure.days || []).map((d) =>
  `  ${DAY_NAMES[d.key] || d.key} — ${d.name}${(d as { mode?: string }).mode && (d as { mode?: string }).mode !== 'musculacao' ? ` [${(d as { mode?: string }).mode}]` : ''}: ` + d.items.map((i) =>
    (d as { mode?: string }).mode && (d as { mode?: string }).mode !== 'musculacao' ? `${i.name} ${blockText(i)}${full && i.notes ? ` [${clip(i.notes, 80)}]` : ''}`
    : full ? `${i.name} ${i.sets ?? ''}x${i.reps ?? ''}${i.load ? ` (${i.load})` : ''}${i.rest ? ` desc ${i.rest}` : ''}${i.notes ? ` [${clip(i.notes, 80)}]` : ''}`
    : `${i.name} ${i.sets ?? ''}x${i.reps ?? ''}${i.load ? ` (${i.load})` : ''}`).join('; ')).join('\n')
const painText = ['sem dor', 'DOR LEVE', 'DOR FORTE']
const sessionText = (s: Session) => {
  const skipped = s.entries.filter((e) => !e.done).map((e) => e.name)
  // SQL 69: série a série, esforço e observação de cada exercício (registros antigos só têm a carga).
  const loads = s.entries.filter((e) => e.done && (e.load || e.log?.length || e.effort || e.note)).slice(0, 6).map((e) =>
    `${e.name} ${Array.isArray(e.log) && e.log.length ? e.log.slice(0, 8).map((l) => `${l.reps || '?'}${l.load ? '×' + l.load : ''}`).join('/') : e.load}` +
    (e.effort ? ` (esforço ${e.effort}/10)` : '') + (e.note ? ` [obs.: "${clip(e.note, 100)}"]` : ''))
  return `  ${s.done_on} ${s.day_name || s.day_key}: esforço ${s.effort ?? '?'}/10, ${painText[s.pain] || 'sem dor'}` +
    (s.note ? `, recado: "${clip(s.note, 200)}"` : '') + (skipped.length ? `; não fez: ${skipped.join(', ')}` : '; fez tudo') +
    (loads.length ? `; séries (repetições×carga): ${loads.join('; ')}` : '')
}

// Evolução dos últimos 60 dias (frequência, esforço, dor, cargas e exercícios pulados), em texto curto para a IA.
const parseKg = (load: string) => { const m = String(load || '').replace(',', '.').match(/(\d+(?:\.\d+)?)/); const n = m ? Number(m[1]) : NaN; return Number.isFinite(n) && n > 0 && n <= 500 ? n : null }
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000)
function evolutionText(rows: Session[], today: string) {
  if (!rows.length) return { status: 'sem registros', text: ' Evolução: nenhum treino registrado nos últimos 60 dias.' }
  const asc = [...rows].sort((a, b) => a.done_on.localeCompare(b.done_on))
  const since = daysBetween(asc[asc.length - 1].done_on, today)
  const in7 = rows.filter((r) => daysBetween(r.done_on, today) <= 6).length, in30 = rows.filter((r) => daysBetween(r.done_on, today) <= 29).length
  const weeks = [7, 6, 5, 4, 3, 2, 1, 0].map((w) => rows.filter((r) => { const d = daysBetween(r.done_on, today); return d >= w * 7 && d < (w + 1) * 7 }).length)
  const efforts = asc.filter((r) => r.effort !== null).map((r) => r.effort as number)
  const avg = (xs: number[]) => xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1) : '?'
  const pains = asc.filter((r) => r.pain > 0 && daysBetween(r.done_on, today) <= 29)
  const loads = new Map<string, { first: number, last: number, n: number, same: number }>()
  const skipped = new Map<string, number>()
  for (const r of asc) for (const e of r.entries) {
    if (!e.done) { skipped.set(e.name, (skipped.get(e.name) || 0) + 1); continue }
    const kg = parseKg(e.load); if (kg === null) continue
    const cur = loads.get(e.name); if (!cur) loads.set(e.name, { first: kg, last: kg, n: 1, same: 1 })
    else { cur.same = kg === cur.last ? cur.same + 1 : 1; cur.last = kg; cur.n++ }
  }
  const loadList = [...loads.entries()].filter(([, v]) => v.n >= 2).sort((a, b) => b[1].n - a[1].n).slice(0, 6)
    .map(([name, v]) => `${name} ${v.first}→${v.last} kg${v.last > v.first ? ` (+${Math.round((v.last / v.first - 1) * 100)}%)` : v.last < v.first ? ' (caiu)' : ''}${v.same >= 3 ? ', mesma carga há ' + v.same + ' treinos' : ''}`)
  const skip = [...skipped.entries()].filter(([, n]) => n >= 2).map(([name, n]) => `${name} (${n}x)`)
  const up = [...loads.values()].some((v) => v.n >= 2 && v.last > v.first)
  const status = since >= 10 ? 'PARADO' : pains.some((p) => daysBetween(p.done_on, today) <= 13) ? 'ATENÇÃO (dor recente)' : up && in30 >= 4 ? 'EVOLUINDO' : in30 >= 4 ? 'ESTÁVEL' : 'POUCA FREQUÊNCIA'
  return { status, text: [
    ` Evolução (60 dias) — situação: ${status}. Último treino há ${since} dia(s); ${in7} treino(s) nos últimos 7 dias e ${in30} nos últimos 30.`,
    ` Treinos por semana (8 semanas, da mais antiga para a atual): ${weeks.join(', ')}.`,
    efforts.length ? ` Esforço médio: ${avg(efforts.slice(0, Math.max(1, efforts.length - 3)))} antes → ${avg(efforts.slice(-3))} nos 3 últimos.` : '',
    pains.length ? ` Dor em ${pains.length} treino(s) nos últimos 30 dias${pains.filter((p) => p.note).length ? ': ' + pains.filter((p) => p.note).slice(-3).map((p) => `"${clip(p.note, 120)}"`).join('; ') : ''}.` : ' Sem dor relatada nos últimos 30 dias.',
    loadList.length ? ` Cargas: ${loadList.join('; ')}.` : ' Sem cargas registradas suficientes para comparar.',
    skip.length ? ` Exercícios pulados com frequência: ${skip.join(', ')}.` : '',
  ].filter(Boolean).join('\n') }
}

// Ajusta o treino que voltou da IA aos limites do banco (o banco valida de novo).
function normalizeDays(raw: unknown) {
  const seen = new Set<string>()
  return (Array.isArray(raw) ? raw : []).flatMap((d: Record<string, unknown>) => {
    const key = String(d?.key)
    if (!(DAYS as readonly string[]).includes(key) || seen.has(key)) return []
    seen.add(key)
    const mode = (MODES as readonly string[]).includes(String(d.mode)) ? String(d.mode) : 'musculacao', strength = mode === 'musculacao', max = strength ? 10 : 30
    const items = (Array.isArray(d.items) ? d.items : []).slice(0, 12).map((i: Record<string, unknown>) => {
      const base = {
        name: strength && LIBRARY.includes(String(i.library)) ? String(i.library) : clip(i.name, 80) || (LIBRARY.includes(String(i.library)) ? String(i.library) : ''),
        sets: Number.isInteger(i.sets) && (i.sets as number) >= 1 && (i.sets as number) <= max ? i.sets : strength ? 3 : 1,
        reps: clip(i.reps, 20), rest: clip(i.rest, 20), load: clip(i.load, 40), video: null, notes: clip(i.notes, 300),
      }
      if (strength) return base
      const extra: Record<string, string> = {}
      for (const [k, n] of [['dur', 20], ['dist', 20], ['intensity', 40]] as const) { const v = clip(i[k], n); if (v) extra[k] = v }
      return { ...base, ...extra }
    }).filter((i) => i.name)
    return items.length ? [{ key, name: clip(d.name, 60) || 'Treino', items, ...(strength ? {} : { mode }) }] : []
  })
}

function normalizeMeals(raw: unknown) {
  return (Array.isArray(raw) ? raw : []).slice(0, 8).map((m: Record<string, unknown>) => {
    const time = clip(m?.time, 5)
    const items = (Array.isArray(m?.items) ? m.items : []).slice(0, 15).map((i: Record<string, unknown>) => ({
      food: clip(i.food, 80), qty: clip(i.qty, 40), notes: clip(i.notes, 200), subs: clip(i.subs, 200),
    })).filter((i) => i.food)
    return { name: clip(m?.name, 60) || 'Refeição', time: /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(time) ? time : null, items }
  }).filter((m) => m.items.length)
}

// Agenda: serviços, dias e agendamentos dos próximos 14 dias.
type Service = { service_id: string; name: string; duration_min: number; price_cents: number; deposit_percent: number; mode: string; active: boolean }
type ADay = { day: string; available_hours: number[]; released: boolean }
type Appt = { appointment_id: string; student_id: string; student_name: string; service_name: string; starts_at: string; ends_at: string; status: string }
const WEEK = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const addDays = (iso: string, n: number) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const dm = (iso: string) => `${WEEK[new Date(iso + 'T12:00:00Z').getUTCDay()]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const spParts = (ts: string) => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ts)); const g = (t: string) => f.find((p) => p.type === t)?.value || ''; return { day: `${g('year')}-${g('month')}-${g('day')}`, hour: Number(g('hour')) } }
const hh = (h: number) => String(h).padStart(2, '0') + 'h'
function ranges(hours: number[]) {
  const s = [...hours].sort((a, b) => a - b), out: string[] = []
  for (let i = 0; i < s.length; i++) { let j = i; while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++; out.push(i === j ? hh(s[i]) : `${hh(s[i])}–${hh(s[j] + 1)}`); i = j }
  return out.join(', ')
}
export function agendaText(today: string, services: Service[], days: ADay[], appts: Appt[]) {
  const svc = services.filter((s) => s.active)
  const lines = [`Calendário: ${Array.from({ length: 14 }, (_, i) => `${dm(addDays(today, i))}=${addDays(today, i)}`).join(', ')}.`,
    svc.length ? 'Serviços: ' + svc.map((s, i) => `S${i + 1}. ${s.name} (${s.duration_min} min, R$ ${(s.price_cents / 100).toFixed(2).replace('.', ',')}${s.deposit_percent ? `, sinal ${s.deposit_percent}%` : ''})`).join('; ') + '.'
      : 'Serviços: nenhum cadastrado (para agendar, o profissional precisa cadastrar um serviço em Minha agenda › Serviços).']
  for (let i = 0; i < 14; i++) {
    const d = addDays(today, i), info = days.find((x) => x.day === d)
    const list = appts.map((a, k) => ({ a, k })).filter(({ a }) => spParts(a.starts_at).day === d)
    if (!info?.released && !list.length) continue
    lines.push(`${dm(d)}: ${info?.released ? `liberado, livres ${ranges(info.available_hours) || 'nenhum'}` : 'não liberado'}` +
      (list.length ? `; agendamentos: ${list.map(({ a, k }) => `A${k + 1} ${hh(spParts(a.starts_at).hour)} ${a.student_name} (${a.service_name}, ${a.status})`).join('; ')}` : ''))
  }
  if (lines.length === 2) lines.push('Nenhum dia liberado e nenhum agendamento nos próximos 14 dias.')
  return lines.join('\n')
}

// CRM do profissional (só com o recurso "crm_ia" no plano).
type Contact = { id: string; student_id: string | null; name: string; phone: string | null; email: string | null; status: string; origin: string; tags: string[]; fields: Record<string, string>;
  notes: string; birthday: string | null; due_day: number | null; next_followup_at: string | null; followup_note: string; last_activity: string | null; linked: boolean; lists: string[] }
const CRM_LABEL: Record<string, string> = { novo: 'novo', em_contato: 'em contato', ativo: 'ativo', inativo: 'inativo' }
const LIST_LABEL: Record<string, string> = { sumidos: 'sumido há 7+ dias', retornos: 'retorno hoje', aniversariantes: 'aniversário na semana', vencimentos: 'vencimento na semana', sem_avaliacao: 'sem avaliação há 30 dias' }
export function whatsappUrl(phone: string | null, text: string) {
  const digits = (phone || '').replace(/\D/g, '')
  if (digits.length < 10) return null
  return `https://wa.me/${digits.length <= 11 ? '55' + digits : digits}?text=${encodeURIComponent(text)}`
}
export function crmText(contacts: Contact[], area: string, today: string) {
  if (!contacts.length) return 'Nenhum contato no CRM ainda.'
  return contacts.map((c, i) => {
    const fields = Object.entries(c.fields || {}).filter(([, v]) => v).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${clip(String(v), 60)}`).slice(0, 5)
    const fu = c.next_followup_at ? spParts(c.next_followup_at) : null
    return [`C${i + 1}. ${clip(c.name, 80)} — ${CRM_LABEL[c.status] || c.status}${c.linked ? ', aluno vinculado' : c.origin === 'agenda' ? ', agendou com você' : ', contato de fora do app'}`,
      c.lists.length ? `listas: ${c.lists.map((l) => LIST_LABEL[l] || l).join(', ')}` : '',
      fu ? `retorno ${dm(fu.day)} ${hh(fu.hour)}${c.followup_note && area !== 'psicologia' ? ` (${clip(c.followup_note, 100)})` : ''}` : '',
      c.linked ? `último treino: ${c.last_activity ? `há ${daysBetween(c.last_activity, today)} dia(s)` : 'nenhum registrado'}` : '',
      c.phone ? 'tem WhatsApp' : 'sem telefone',
      c.tags.length ? `etiquetas: ${c.tags.slice(0, 5).join(', ')}` : '',
      fields.length ? fields.join('; ') : '',
      // Psicologia: anotações clínicas são sigilosas e nunca vão para a IA.
      area !== 'psicologia' && c.notes ? `obs.: ${clip(c.notes, 200)}` : '',
    ].filter(Boolean).join(' · ')
  }).join('\n')
}

Deno.serve(async (req) => {
  const headers = { ...cors(req.headers.get('Origin')), 'Content-Type': 'application/json' }
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers })
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (req.method !== 'POST') return reply(405, { message: 'Método não permitido.' })
  const origin = req.headers.get('Origin')
  if (origin && !ORIGINS.includes(origin)) return reply(403, { message: 'Origem não permitida.' })
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  if (!apiKey) return reply(503, { message: 'A IA ainda não foi configurada.' })
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
  if (!token) return reply(401, { message: 'Entre na sua conta.' })

  const url = Deno.env.get('SUPABASE_URL')!
  const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } })
  const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: auth, error: authError } = await user.auth.getUser(token)
  if (authError || !auth.user || auth.user.is_anonymous) return reply(401, { message: 'Entre na sua conta.' })
  const me = auth.user.id
  const { data: profile } = await service.from('profiles').select('role,approved,display_name').eq('id', me).maybeSingle()
  if (profile?.role !== 'profissional' || !profile.approved) return reply(403, { message: `A ${NAME} está disponível para profissionais aprovados.` })
  const { data: app } = await service.from('professional_applications').select('specialty').eq('applicant_id', me).eq('status', 'approved').maybeSingle()
  const area = (AREAS as readonly string[]).includes(String(app?.specialty)) ? String(app?.specialty) : 'educacao_fisica'
  const planKind = area === 'nutricao' ? 'dieta' : TRAINING_AREAS.includes(area) ? 'treino' : null

  let body: { messages?: Msg[] }
  try { body = await req.json() } catch { return reply(400, { message: 'Pedido inválido.' }) }
  const messages = (Array.isArray(body?.messages) ? body.messages : []).slice(-12)
    .filter((m) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content.trim().slice(0, 2000) }))
  while (messages.length && messages[0].role !== 'user') messages.shift()
  if (!messages.length || messages[messages.length - 1].role !== 'user') return reply(400, { message: 'Escreva uma mensagem.' })

  // Limite diário de mensagens.
  const since = new Date(Date.now() - 86400000).toISOString()
  const { count } = await service.from('assistant_calls').select('id', { count: 'exact', head: true }).eq('user_id', me).gte('created_at', since)
  if ((count ?? 0) >= LIMIT) return reply(429, { message: `Limite de ${LIMIT} mensagens por dia com a ${NAME} atingido. Tente amanhã.` })
  // Cota mensal do plano (somada com treinos e dietas por IA). Se a IA falhar, o uso volta como crédito.
  const { data: take } = await service.rpc('ai_worker_take', { p_user: me })
  const quota = Array.isArray(take) ? take[0] : null
  if (!quota?.ok) {
    return reply(402, { code: 'COTA', message: quota && quota.quota > 0
      ? `Você usou os ${quota.quota} usos de IA do seu plano neste mês. Compre usos extras ou mude de plano em "Meu plano".`
      : `A ${NAME} faz parte dos planos. Escolha o seu em "Meu plano".` })
  }
  const refund = () => service.rpc('ai_worker_refund', { p_user: me })
  await service.from('assistant_calls').insert({ user_id: me })
  // Ísis no CRM: só quando o plano tem o recurso (lido com o login do profissional).
  const { data: planRows } = await user.rpc('my_plan')
  const crmOn = Array.isArray(planRows) && Array.isArray(planRows[0]?.features) && planRows[0].features.includes('crm_ia')
  const { data: crmRows } = crmOn ? await user.rpc('crm_list', { p_list: 'todos', p_query: null }) : { data: [] }
  const contacts = ((crmRows || []) as Contact[]).map((c) => ({ ...c, lists: c.lists || [], tags: c.tags || [], fields: c.fields && typeof c.fields === 'object' ? c.fields : {} })).filter((c) => c.status !== 'inativo' || c.lists.length || c.next_followup_at)
    .sort((a, b) => b.lists.length - a.lists.length).slice(0, 60)

  // Alunos ativos e seus relatórios (lidos com o login do profissional, então valem as mesmas permissões do app).
  const { data: links } = await service.from('student_professional_links').select('student_id').eq('professional_id', me).eq('state', 'active').limit(40)
  const ids = (links || []).map((l) => l.student_id as string)
  const [{ data: people }, { data: goals }] = await Promise.all([
    service.from('profiles').select('id,display_name').in('id', ids),
    service.from('account_goals').select('user_id,goal').in('user_id', ids),
  ])
  const history = await Promise.all(ids.map(async (id) => { const { data } = await user.rpc('list_routine_sessions', { p_student: id }); return (data || []) as Session[] }))
  const plans = await Promise.all(ids.map(async (id) => { const { data } = await user.rpc('list_routines', { p_student: id }); return (data || []) as Plan[] }))
  // Testes de corrida (SQL 73): o último de cada aluno, com VO2, VAM e ritmos das zonas. Sem o SQL, fica vazio.
  const runs = await Promise.all(ids.map(async (id) => { if (planKind !== 'treino') return null; const { data } = await user.rpc('list_run_tests', { p_student: id }); return (Array.isArray(data) ? data[0] : null) as RunRow | null }))
  // Check-ins e mensalidades (SQL 74), lidos sem marcar as respostas como vistas. Psicologia: check-ins não vão para a IA.
  const [{ data: checkRows }, { data: chargeRows }] = await Promise.all([
    area === 'psicologia' || !ids.length ? { data: [] } : service.from('checkin_answers').select('student_id,title,questions,answers,period_start,seen_at').eq('professional_id', me).in('student_id', ids).order('created_at', { ascending: false }).limit(200),
    !ids.length ? { data: [] } : service.from('coaching_charges').select('student_id,due_on,amount_cents').eq('professional_id', me).eq('status', 'aberta').in('student_id', ids).order('due_on'),
  ])
  const students = ids.map((id, i) => {
    const own = plans[i].filter((p) => p.kind === (planKind || 'treino'))
    return {
      id, name: clip((people || []).find((p) => p.id === id)?.display_name, 80) || 'Aluno sem nome',
      goal: clip((goals || []).find((g) => g.user_id === id)?.goal, 60),
      published: own.find((p) => p.status === 'publicado') || null,
      draft: own.filter((p) => p.mine && p.status === 'rascunho').sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0] || null,
      review: own.find((p) => p.status === 'revisao') || null,
      sessions: history[i].slice(0, 4), history: history[i], run: runs[i],
      checkins: ((checkRows || []) as CheckRow[]).filter((r) => r.student_id === id), charges: ((chargeRows || []) as ChargeRow[]).filter((c) => c.student_id === id),
    }
  })
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
  // Radar 369 da área e agenda (lidos com o login do profissional quando possível).
  const [{ data: radar }, { data: svcRows }, { data: dayRows }, { data: apptRows }] = await Promise.all([
    service.from('radar_items').select('title_pt,evidence,pub_year,summary_pt,practice_pt').eq('specialty', area).eq('hidden', false).order('created_at', { ascending: false }).limit(6),
    user.rpc('list_my_services'), user.rpc('pro_agenda_days', { p_from: today, p_to: addDays(today, 13) }), user.rpc('pro_appointments', { p_from: today, p_to: addDays(today, 13) }),
  ])
  // "Meu jeito de prescrever" (SQL 71): regras, preferidos, "não uso", modelos e academias do profissional.
  const { data: styleRows } = planKind === 'treino' ? await user.rpc('my_prescription_style') : { data: null }
  const styleText = styleBlock(Array.isArray(styleRows) ? styleRows[0] : null)
  const { data: rankRows } = planKind === 'treino' ? await service.from('exercise_rankings').select('muscle,name,score').eq('status', 'publicado').not('score', 'is', null) : { data: [] }
  const rankText = rankingBlock((rankRows || []) as RankRow[])
  const services = ((svcRows || []) as Service[]).filter((s) => s.active)
  const appts = ((apptRows || []) as Appt[]).filter((a) => a.status === 'aguardando_sinal' || a.status === 'confirmado')
  const radarText = (radar || []).length ? 'Radar 369 (estudos recentes da área):\n' + (radar || []).map((r) => `- ${clip(r.title_pt, 160)} (${r.evidence}${r.pub_year ? ', ' + r.pub_year : ''}): ${clip(r.summary_pt, 400)}${r.practice_pt ? ` Na prática: ${clip(r.practice_pt, 250)}` : ''}`).join('\n') : 'Radar 369: ainda sem estudos desta área.'
  const context = `Hoje: ${today} (${dm(today)}). Profissional: ${clip(profile.display_name, 80) || 'profissional'}.\n\nAGENDA\n${agendaText(today, services, (dayRows || []) as ADay[], appts)}\n\n${radarText}\n\n${crmOn ? 'CRM\n' + crmText(contacts, area, today) + '\n\n' : ''}${styleText}${rankText}Alunos ativos:\n` + (students.length ? '' : 'nenhum aluno com vínculo ativo ainda.\n') + students.map((s, i) => [
    `${i + 1}. ${s.name}${s.goal ? ` — objetivo: ${s.goal}` : ''}`,
    planKind ? (s.published ? ` ${planKind === 'dieta' ? 'Dieta' : 'Treino'} publicado: "${s.published.title}"\n${planText(s.published, false)}` : ` Sem ${planKind} publicado.`) : '',
    s.published ? weeksText(s.published, today) : '',
    planKind ? (s.draft ? ` RASCUNHO atual: "${s.draft.title}"${s.draft.notes ? ` (orientações: ${clip(s.draft.notes, 300)})` : ''}\n${planText(s.draft, true)}` : ' Sem rascunho.') : '',
    s.draft ? weeksText(s.draft, today) : '',
    s.review ? ` Há um treino gerado pelo aluno com IA aguardando revisão: "${s.review.title}".` : '',
    s.run ? runText(s.run) : '',
    checkinText(s.checkins),
    chargeText(s.charges, today),
    evolutionText(s.history, today).text,
    s.sessions.length ? ` Últimos registros:\n${s.sessions.map(sessionText).join('\n')}` : '',
  ].filter(Boolean).join('\n')).join('\n\n')

  const client = new Anthropic({ apiKey, timeout: 120_000, maxRetries: 1 })
  let out: { reply?: unknown; actions?: unknown }
  try {
    const fallback = MODEL === 'claude-haiku-5-5' ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
    const convo = messages.map((m, i) => i === messages.length - 1 ? { role: m.role, content: `${context}\n\n---\nMensagem do profissional: ${m.content}` } : m)
    const message = await client.beta.messages.create({
      model: MODEL, max_tokens: 16000, ...fallback, system: systemFor(area, crmOn),
      output_config: { effort: 'low', format: { type: 'json_schema', schema: outputSchema } },
      messages: convo,
    })
    if (message.stop_reason === 'refusal') return reply(200, { reply: 'Não consigo ajudar com isso. Posso montar ou ajustar o treino de algum aluno?', results: [] })
    if (message.stop_reason === 'max_tokens') { await refund(); return reply(502, { message: 'Ficou grande demais. Peça um aluno por vez.' }) }
    out = JSON.parse(message.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join(''))
  } catch (err) {
    await refund()
    const code = err instanceof Anthropic.APIError ? String(err.status ?? 'API') : err instanceof SyntaxError ? 'PARSE' : 'REDE'
    console.error('isis', MODEL, code, err instanceof Error ? err.message : String(err))
    return reply(502, { message: `A ${NAME} está indisponível agora (código ${code}). Tente de novo em alguns minutos.` })
  }

  // Executa as ações com o login do profissional.
  const results: { type: string; student_id: string | null; student_name: string; plan_id: string | null; status: string; kind?: string; summary?: string; error?: string; contact_id?: string; message?: string; whatsapp?: string | null }[] = []
  for (const a of (Array.isArray(out.actions) ? out.actions : []).slice(0, 8) as Record<string, unknown>[]) {
    const type = String(a.type)
    if (!(ACTION_TYPES as readonly string[]).includes(type)) continue
    const s = students[Number(a.student) - 1]
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(a.date)) ? String(a.date) : ''
    // Mensagem pronta para um aluno do app (o envio é do profissional, no chat).
    if (type === 'aluno_mensagem') {
      const text = clip(a.note, 600)
      if (!s || !text) { results.push({ type, student_id: s?.id ?? null, student_name: s?.name ?? 'Aluno', plan_id: null, status: 'erro', error: s ? 'Mensagem vazia.' : 'Aluno não encontrado.' }); continue }
      results.push({ type, student_id: s.id, student_name: s.name, plan_id: null, status: 'mensagem', message: text, whatsapp: null })
      continue
    }
    // CRM
    if (type.startsWith('crm_')) {
      const c = crmOn ? contacts[Number(a.contact) - 1] : undefined
      if (!c) { results.push({ type, student_id: null, student_name: 'CRM', plan_id: null, status: 'erro', error: crmOn ? 'Contato não encontrado no CRM.' : 'A Ísis no CRM faz parte dos planos Premium e Pro Parceiro.' }); continue }
      const base = { type, student_id: c.student_id, student_name: c.name, plan_id: null, contact_id: c.id }
      if (type === 'crm_mensagem') {
        const text = clip(a.note, 600)
        results.push({ ...base, status: text ? 'mensagem' : 'erro', message: text, whatsapp: whatsappUrl(c.phone, text), error: text ? undefined : 'Mensagem vazia.' })
        continue
      }
      if (type === 'crm_registro') {
        const { error } = await user.rpc('crm_log', { p_id: c.id, p_kind: 'nota', p_note: clip(a.note, 1000) })
        results.push({ ...base, status: error ? 'erro' : 'crm', summary: 'Anotado no histórico', error: error?.message })
        continue
      }
      const hour = Number(a.hour), status = String(a.status)
      if (type === 'crm_retorno' && (!date || !Number.isInteger(hour) || hour < 0 || hour > 23)) { results.push({ ...base, status: 'erro', error: 'Faltou a data ou a hora do retorno.' }); continue }
      if (type === 'crm_situacao' && !(CRM_STATUS as readonly string[]).includes(status)) { results.push({ ...base, status: 'erro', error: 'Situação inválida.' }); continue }
      const at = type === 'crm_retorno' ? new Date(`${date}T${String(hour).padStart(2, '0')}:00:00-03:00`).toISOString() : c.next_followup_at
      const { error } = await user.rpc('crm_save', { p_id: c.id, p_name: c.name, p_phone: c.phone || '', p_email: c.email || '', p_status: type === 'crm_situacao' ? status : c.status, p_tags: c.tags,
        p_fields: c.fields, p_notes: c.notes, p_birthday: c.birthday, p_due_day: c.due_day, p_next_followup_at: at,
        p_followup_note: type === 'crm_retorno' ? clip(a.note, 200) : c.followup_note })
      results.push({ ...base, status: error ? 'erro' : 'crm', summary: type === 'crm_retorno' ? `Retorno ${dm(date)} às ${hh(hour)}${clip(a.note, 200) ? ' · ' + clip(a.note, 200) : ''}` : `Situação: ${CRM_LABEL[status]}`, error: error?.message })
      continue
    }
    // Agenda
    if (type === 'agendar') {
      const svc = services[Number(a.service) - 1], hour = Number(a.hour)
      if (!s || !svc || !date || !Number.isInteger(hour) || hour < 0 || hour > 23) { results.push({ type, student_id: s?.id ?? null, student_name: s?.name ?? 'Agenda', plan_id: null, status: 'erro', error: 'Faltou aluno, serviço, data ou hora.' }); continue }
      const { error } = await user.rpc('pro_book_appointment', { p_student: s.id, p_service: svc.service_id, p_day: date, p_hour: hour, p_note: clip(a.note, 300) || null, p_origin: 'isis' })
      results.push({ type, student_id: s.id, student_name: s.name, plan_id: null, status: error ? 'erro' : 'agendado', summary: `${dm(date)} às ${hh(hour)} · ${svc.name}`, error: error?.message })
      continue
    }
    if (type === 'liberar_dia') {
      const hours = [...new Set((Array.isArray(a.hours) ? a.hours : []).map(Number).filter((h) => Number.isInteger(h) && h >= 0 && h <= 23))].sort((x, y) => x - y)
      if (!date) { results.push({ type, student_id: null, student_name: 'Agenda', plan_id: null, status: 'erro', error: 'Faltou a data.' }); continue }
      const { error } = await user.rpc('save_agenda_day', { p_day: date, p_hours: hours, p_released: hours.length > 0 })
      results.push({ type, student_id: null, student_name: 'Agenda', plan_id: null, status: error ? 'erro' : 'agenda', summary: hours.length ? `${dm(date)}: livres ${ranges(hours)}` : `${dm(date)}: retirado da agenda`, error: error?.message })
      continue
    }
    if (type === 'cancelar_agendamento') {
      const ap = appts[Number(a.appointment) - 1]
      if (!ap) { results.push({ type, student_id: null, student_name: 'Agenda', plan_id: null, status: 'erro', error: 'Agendamento não encontrado.' }); continue }
      const { error } = await user.rpc('pro_set_appointment', { p_id: ap.appointment_id, p_status: 'cancelado', p_reason: clip(a.note, 300) || null })
      const at = spParts(ap.starts_at)
      results.push({ type, student_id: ap.student_id, student_name: ap.student_name, plan_id: null, status: error ? 'erro' : 'cancelado', summary: `${dm(at.day)} às ${hh(at.hour)} · ${ap.service_name}`, error: error?.message })
      continue
    }
    // Treinos e dietas
    if (!s) continue
    if (!planKind) { results.push({ type, student_id: s.id, student_name: s.name, plan_id: null, status: 'erro', error: 'Sua área não prescreve treino nem dieta.' }); continue }
    if (type === 'enviar') {
      const target = results.find((r) => r.student_id === s.id && r.plan_id && r.status === 'rascunho')?.plan_id || s.draft?.plan_id
      if (!target) { results.push({ type, student_id: s.id, student_name: s.name, plan_id: null, status: 'erro', error: 'Não há rascunho para enviar.' }); continue }
      const { data, error } = await user.rpc('publish_routine', { p_id: target })
      results.push({ type, student_id: s.id, student_name: s.name, plan_id: target, kind: planKind, status: error ? 'erro' : String(data), error: error?.message })
      continue
    }
    // Ajusta uma semana da periodização (rascunho; sem rascunho, parte do publicado).
    if (type === 'ajustar_semana') {
      const base = s.draft || s.published, w = base?.structure.weeks, n = Number(a.week)
      if (planKind !== 'treino' || !base || !w || !Array.isArray(w.list) || !w.list.length) { results.push({ type, student_id: s.id, student_name: s.name, plan_id: null, status: 'erro', error: 'Este treino não tem semanas. Monte a periodização no editor do treino.' }); continue }
      if (!Number.isInteger(n) || n < 1 || n > w.list.length) { results.push({ type, student_id: s.id, student_name: s.name, plan_id: null, status: 'erro', error: `Semana ${a.week} não existe (o plano tem ${w.list.length}).` }); continue }
      const old = w.list[n - 1]
      const row = { phase: clip(a.week_phase, 30) || old.phase, sets: Math.max(-3, Math.min(3, Math.trunc(Number(a.week_sets) || 0))),
        reps: clip(a.week_reps, 20) || old.reps, load: clip(a.week_load, 40) || old.load, note: clip(a.note, 200) || old.note }
      const weeks = { ...w, list: w.list.map((x, i) => (i === n - 1 ? row : x)) }
      const { data, error } = await user.rpc('save_routine', {
        p_id: s.draft?.plan_id || null, p_student: s.id, p_kind: 'treino', p_source: 'ia_profissional',
        p_title: base.title, p_notes: base.notes, p_structure: { days: base.structure.days, weeks },
      })
      results.push({ type, student_id: s.id, student_name: s.name, plan_id: typeof data === 'string' && uuid.test(data) ? data : null, kind: 'treino', status: error ? 'erro' : 'rascunho',
        summary: `Semana ${n}: ${weekLine(row)}`.slice(0, 160), error: error?.message })
      continue
    }
    const structure: Record<string, unknown> = planKind === 'dieta' ? { meals: normalizeMeals(a.meals) } : { days: normalizeDays(a.days) }
    if (!(planKind === 'dieta' ? (structure.meals as unknown[]).length : (structure.days as unknown[]).length)) { results.push({ type, student_id: s.id, student_name: s.name, plan_id: null, status: 'erro', error: planKind === 'dieta' ? 'Dieta vazia.' : 'Treino vazio.' }); continue }
    const id = type === 'alterar' ? (results.find((r) => r.student_id === s.id && r.plan_id)?.plan_id || s.draft?.plan_id || null) : null
    // Mantém a periodização que já existia (a Ísis muda os exercícios; as semanas continuam).
    const keepWeeks = planKind === 'treino' ? (id ? s.draft : s.draft || s.published)?.structure.weeks : undefined
    if (keepWeeks) structure.weeks = keepWeeks
    const { data, error } = await user.rpc('save_routine', {
      p_id: id, p_student: s.id, p_kind: planKind, p_source: 'ia_profissional',
      p_title: clip(a.title, 120) || (id && s.draft ? s.draft.title : planKind === 'dieta' ? 'Plano alimentar' : 'Treino da semana'), p_notes: clip(a.notes, 2000) || null, p_structure: structure,
    })
    results.push({ type, student_id: s.id, student_name: s.name, plan_id: typeof data === 'string' && uuid.test(data) ? data : null, kind: planKind, status: error ? 'erro' : 'rascunho', error: error?.message })
  }
  return reply(200, { reply: String(out.reply ?? '').trim().slice(0, 4000) || 'Pronto.', results })
})
