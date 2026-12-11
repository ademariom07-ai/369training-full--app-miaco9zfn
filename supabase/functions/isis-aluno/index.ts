// 369 WELLNESS · Edge Function "isis-aluno": a Ísis para o aluno, conforme o plano.
// - Básico: conversa (também por voz no app) e monta o TREINO da semana do aluno, com o questionário de saúde (PAR-Q)
//   respondido e sem "sim". Usa os registros de treino dele.
// - Pro e Premium: também a DIETA sugerida a partir dos treinos e da rotina (recurso "dieta_ia") e a ROTINA DA SEMANA
//   com as novidades do Radar 369 (recurso "rotina_semanal").
// - Todos os planos com IA: marca COMPROMISSOS no planner do aluno (SQL 77), com horário, repetição e lembretes.
// - Propõe ATENDIMENTO com o profissional vinculado (horário livre da agenda dele); o aluno confirma no cartão e paga o sinal ali.
// - A busca de profissionais por compatibilidade é feita no banco (sem IA, inclusive no plano grátis).
// Se o aluno tiver profissional ativo, o treino ou a dieta vai para a revisão dele antes de valer (regra do banco).
// Tudo é gravado com o login do próprio aluno (save_routine, save_weekly_routine), que conferem as permissões.
// Cada mensagem conta 1 uso de IA do plano (ai_worker_take); se a IA falhar, o uso volta.
// Arquivo único para colar no painel do Supabase (Edge Functions › Deploy a new function › Via editor), com o nome "isis-aluno".
// Usa os mesmos segredos da "routine-ai": ANTHROPIC_API_KEY (obrigatório), ROUTINE_MODEL e ROUTINE_ALLOWED_ORIGINS.
import Anthropic from 'npm:@anthropic-ai/sdk@1.10.0'
import { createClient } from 'npm:@supabase/supabase-js@2.117.2'

const NAME = 'Ísis'
const MODELS = ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5'] as const
const envModel = Deno.env.get('ROUTINE_MODEL') || ''
const MODEL: (typeof MODELS)[number] = (MODELS as readonly string[]).includes(envModel) ? (envModel as (typeof MODELS)[number]) : 'claude-sonnet-5-5'
const DAYS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'] as const
const DAY_NAMES: Record<string, string> = { seg: 'segunda', ter: 'terça', qua: 'quarta', qui: 'quinta', sex: 'sexta', sab: 'sábado', dom: 'domingo' }
const LIBRARY = ["Remada curvada com barra", "Agachamento livre", "Flexão de braço", "Elevação de quadril (ponte)", "Agachamento com barra", "Agachamento goblet com halter", "Afundo (avanço)", "Levantamento terra", "Stiff com barra", "Panturrilha em pé", "Cadeira extensora", "Mesa flexora", "Leg press 45°", "Elevação pélvica com barra", "Supino reto com barra", "Supino reto com halteres", "Supino inclinado com halteres", "Flexão inclinada (mãos no banco)", "Remada curvada com halteres", "Puxada frontal no pulley", "Remada baixa no cabo", "Superman (extensão lombar no solo)", "Desenvolvimento com halteres (sentado)", "Elevação frontal com halteres", "Rosca direta com halteres", "Tríceps francês com halter", "Tríceps testa com barra", "Prancha", "Abdominal (crunch)", "Elevação de pernas"]
const ACTION_TYPES = ['treino', 'dieta', 'rotina', 'compromisso', 'atendimento'] as const
const CATEGORIES = ['treino', 'consulta', 'alimentacao', 'saude', 'pessoal', 'outro'] as const
const REPEATS = ['nao', 'diario', 'semanal', 'mensal'] as const
const ORIGINS = (Deno.env.get('ROUTINE_ALLOWED_ORIGINS') || 'https://369wellness.app,https://www.369wellness.app,https://369wellness.ademariom07.workers.dev')
  .split(',').map((v) => v.trim()).filter(Boolean)
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const clip = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const AREA_NAMES: Record<string, string> = { educacao_fisica: 'educação física', nutricao: 'nutrição', fisioterapia: 'fisioterapia', psicologia: 'psicologia', artes_marciais: 'artes marciais' }

function cors(origin: string | null) {
  const allowed = origin && ORIGINS.includes(origin) ? origin : ORIGINS[0]
  return { 'Access-Control-Allow-Origin': allowed, 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' }
}

const daySchema = {
  type: 'object', additionalProperties: false, required: ['key', 'name', 'items'],
  properties: {
    key: { type: 'string', enum: [...DAYS] }, name: { type: 'string' },
    items: { type: 'array', items: {
      type: 'object', additionalProperties: false, required: ['library', 'name', 'sets', 'reps', 'rest', 'load', 'notes'],
      properties: { library: { type: 'string', enum: [...LIBRARY, ''] }, name: { type: 'string' }, sets: { type: 'integer' }, reps: { type: 'string' }, rest: { type: 'string' }, load: { type: 'string' }, notes: { type: 'string' } },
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
const routineSchema = {
  type: 'object', additionalProperties: false, required: ['summary', 'days', 'radar'],
  properties: {
    summary: { type: 'string' },
    days: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['key', 'focus', 'training', 'meals', 'habits'],
      properties: { key: { type: 'string', enum: [...DAYS] }, focus: { type: 'string' }, training: { type: 'string' }, meals: { type: 'string' }, habits: { type: 'string' } } } },
    radar: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['title', 'tip'], properties: { title: { type: 'string' }, tip: { type: 'string' } } } },
  },
}
// Compromisso no planner (SQL 77). Datas "AAAA-MM-DD", horário "HH:MM" ou vazio (dia todo), duração 0 = sem duração.
const eventSchema = {
  type: 'object', additionalProperties: false, required: ['title', 'category', 'day', 'time', 'duration', 'repeat', 'until', 'reminders', 'notes'],
  properties: {
    title: { type: 'string' }, category: { type: 'string', enum: [...CATEGORIES] }, day: { type: 'string' }, time: { type: 'string' }, duration: { type: 'integer' },
    repeat: { type: 'string', enum: [...REPEATS] }, until: { type: 'string' }, reminders: { type: 'array', items: { type: 'integer', enum: [120, 60, 30, 15, 0] } }, notes: { type: 'string' },
  },
}
// Atendimento com o profissional: serviço pelo código do contexto (S1, S2…), dia e hora cheia livres.
const bookingSchema = {
  type: 'object', additionalProperties: false, required: ['service', 'day', 'hour', 'note'],
  properties: { service: { type: 'string' }, day: { type: 'string' }, hour: { type: 'integer' }, note: { type: 'string' } },
}
const outputSchema = {
  type: 'object', additionalProperties: false, required: ['reply', 'actions'],
  properties: {
    reply: { type: 'string' },
    actions: { type: 'array', items: {
      type: 'object', additionalProperties: false, required: ['type', 'title', 'notes', 'days', 'meals', 'routine', 'event', 'booking'],
      properties: {
        type: { type: 'string', enum: [...ACTION_TYPES] }, title: { type: 'string' }, notes: { type: 'string' },
        days: { type: 'array', items: daySchema }, meals: { type: 'array', items: mealSchema }, routine: routineSchema, event: eventSchema, booking: bookingSchema,
      },
    } },
  },
}

type Can = { treino: boolean; dieta: boolean; rotina: boolean; health: string; linked: string | null }
export function systemFor(can: Can) {
  return `Você é a ${NAME}, assistente virtual da 369 WELLNESS (pilares: foco, disciplina e estratégia). Você conversa com um ALUNO (não com um profissional). Fale em português do Brasil, curto, acolhedor e motivador, como uma treinadora amiga. Ele pode estar falando pelo microfone: entenda frases soltas.

O que você pode fazer neste plano:
- Treino da semana ("treino"): ${can.treino ? (can.health === 'liberado' ? 'SIM.' : can.health === 'procure_profissional'
    ? 'NÃO: pelo questionário de saúde, ele deve começar com um profissional e liberação médica. Explique com carinho e indique "Encontre seu profissional" nesta tela.'
    : 'ainda NÃO: antes, ele precisa responder o questionário de saúde que aparece nesta tela (7 perguntas rápidas). Peça isso.') : 'NÃO neste plano (faz parte do Básico em diante, em "Meu plano").'}
- Dieta sugerida ("dieta"): ${can.dieta ? 'SIM, a partir dos treinos registrados e da rotina dele.' : 'NÃO neste plano (faz parte do Pro e do Premium, em "Meu plano").'}
- Rotina da semana com o Radar 369 ("rotina"): ${can.rotina ? 'SIM.' : 'NÃO neste plano (faz parte do Pro e do Premium, em "Meu plano").'}
- Encontrar profissional: há a busca por compatibilidade nesta mesma tela (cidade, área, objetivo, turno e formato). Indique-a quando ele quiser um profissional.
${can.linked ? `- Ele tem acompanhamento ativo com ${can.linked}. Treino e dieta que você montar vão para a revisão desse profissional antes de valer. Diga isso. Para dúvidas de saúde, dor ou ajustes finos, oriente a falar com ele em "Mensagens".` : '- Ele não tem profissional ativo. Sugira, com leveza, buscar um para acompanhar de perto quando fizer sentido.'}

Antes de montar um TREINO, garanta (perguntando, se não souber pelo contexto): objetivo, dias da semana disponíveis, tempo por sessão, local (academia, casa, parque) e equipamentos, nível e limitações ou dores. Pergunte tudo de uma vez, em lista curta. Use o treino atual e os registros (esforço, dor, cargas, o que pulou) para ajustar.
Regras dos treinos: só os dias informados; 4 a 8 exercícios por dia (nunca mais de 10); iniciante começa leve, foco em técnica; respeite dores e limitações (evite o que força a região); "library" com o exercício da lista quando for o mesmo movimento; "load" com a intensidade; dica curta em "notes" de cada exercício; em "notes" do plano, aquecimento, progressão e o aviso de parar e procurar ajuda se sentir dor, tontura ou falta de ar.

Antes de montar uma DIETA, garanta: objetivo, horários de acordar, treinar e dormir, refeições por dia, alimentos que não come, alergias e restrições. Use os dias e horários de treino para pré e pós-treino. Regras: alimentos comuns no Brasil e acessíveis, medidas caseiras e gramas quando útil, 1 a 2 substituições em "subs", horários "HH:MM"; nada de dietas extremas, jejuns prolongados, contagem agressiva de calorias, suplementos ou remédios. Em "notes", hidratação e o aviso de que é uma sugestão geral e que um nutricionista ajusta ao caso dele. Se ele relatar doença (diabetes, doença renal, gestação, transtorno alimentar), não monte: indique um nutricionista.

ROTINA DA SEMANA: um plano simples de segunda a domingo ("days", 1 entrada por dia) com o foco do dia, o treino (do plano atual, se houver), as refeições-chave e hábitos (água, sono, alongamento, pausas). Em "radar", 1 a 3 novidades do Radar 369 do contexto traduzidas em dica prática ("tip"), usando SÓ o que está no resumo. "summary" com 1 a 3 frases motivadoras e objetivas.

PLANNER (agenda do aluno): ele pode pedir para marcar compromissos ("marca dentista sexta às 15h", "me lembra de tomar água todo dia às 10h", "consulta com a nutri dia 20 às 9h, me avisa 1 hora antes"). Use o bloco "Agenda" do contexto para saber o que ele já tem e avisar conflitos de horário. Converta datas relativas (hoje, amanhã, sexta, dia 20) para "AAAA-MM-DD" a partir de "Hoje" (sempre a próxima data, nunca no passado). Sem horário dito: pergunte, a não ser que seja coisa do dia todo. Lembretes: os que ele pedir (2 h = 120, 1 h = 60, 30 min, 15 min, na hora = 0); se ele não disser e houver horário, use [30]. Repetição só se ele pedir ("todo dia", "toda semana", "todo mês"), com "until" se ele disser até quando. Categoria pelo assunto (consulta médica = saude; nutricionista ou dentista = consulta; refeição = alimentacao; treino; pessoal; outro). Título curto. ATENDIMENTO com o profissional dele (aula, consulta, avaliação): use o bloco "Agendar com" do contexto. Só ofereça horários que aparecem ali como livres; se o pedido não bate, sugira os mais próximos e pergunte. Com serviço, dia e hora definidos, gere a ação "atendimento": ela NÃO marca sozinha, aparece um cartão para ele conferir, tocar em Confirmar e pagar o sinal quando houver. Diga isso em "reply" com valor e sinal. Se o contexto disser que não há profissional vinculado ou serviços, explique e indique "Profissionais" ou o chat. Não confunda: "compromisso" é anotação dele no planner; "atendimento" é com o profissional.

Ações ("actions"; preencha todos os campos, vazio/[] no que não se aplica; em "routine" use summary vazio, days [] e radar [] quando não for rotina; em "event" use title vazio, category "outro", day vazio, time vazio, duration 0, repeat "nao", until vazio, reminders [] e notes vazio quando não for compromisso; em "booking" use service vazio, day vazio, hour 0 e note vazio quando não for atendimento):
- "treino": devolva o plano COMPLETO em "days", com "title" e "notes".
- "dieta": devolva "meals" (3 a 7 refeições) com "title" e "notes".
- "rotina": devolva "routine".
- "compromisso": devolva "event" (até 3 compromissos por mensagem, um por ação). Em "reply", confirme dia, horário e lembrete.
- "atendimento": devolva "booking" (service = código S1, S2…; day "AAAA-MM-DD"; hour 0–23; note = recado curto para o profissional ou vazio). Um por mensagem.
Só gere uma ação quando ele pedir e você tiver as informações; senão, pergunte (actions = []). Nunca use uma ação que o plano dele não tem. "compromisso" e "atendimento" valem em todos os planos.

Nunca faça diagnóstico, não prescreva remédios nem suplementos, não prometa resultados. Se ele relatar dor forte, desmaio, dor no peito ou falta de ar, oriente parar e procurar atendimento (SAMU 192). Se falar de tristeza profunda ou de se machucar, acolha e indique o CVV (188) e a psicologia.

Em "reply": 1 a 5 frases. Se montou algo, diga o que fez e por quê (cite os registros ou o Radar) e que o plano aparece no cartão logo abaixo${can.linked ? ' e vai para a revisão do profissional' : ', onde ele toca em "Usar" para valer'}. Não repita o plano inteiro no texto.`
}

type Msg = { role: 'user' | 'assistant'; content: string }
type Plan = { plan_id: string; student_id: string; kind: string; status: string; source?: string; title: string; notes: string | null; structure: { days?: { key: string; name: string; items: Record<string, unknown>[] }[]; meals?: { name: string; time?: string | null; items: Record<string, unknown>[] }[] }; mine: boolean; updated_at: string }
type Session = { day_name: string | null; day_key: string; done_on: string; effort: number | null; pain: number; note: string | null; entries: { name: string; done: boolean; sets: number | null; reps: string; load: string; log?: { reps: string; load: string }[]; effort?: number | null; note?: string }[] }

const planText = (p: Plan) => p.kind === 'dieta'
  ? (p.structure.meals || []).map((m) => `  ${m.time ? m.time + ' ' : ''}${m.name}: ` + m.items.map((i) => `${i.food}${i.qty ? ` (${i.qty})` : ''}`).join('; ')).join('\n')
  : (p.structure.days || []).map((d) => `  ${DAY_NAMES[d.key] || d.key} — ${d.name}: ` + d.items.map((i) => `${i.name} ${i.sets ?? ''}x${i.reps ?? ''}${i.load ? ` (${i.load})` : ''}`).join('; ')).join('\n')
const painText = ['sem dor', 'DOR LEVE', 'DOR FORTE']
export const sessionText = (s: Session) => {
  const skipped = s.entries.filter((e) => !e.done).map((e) => e.name)
  // SQL 69: série a série, esforço e observação de cada exercício (registros antigos só têm a carga).
  const loads = s.entries.filter((e) => e.done && (e.load || e.log?.length || e.effort || e.note)).slice(0, 6).map((e) =>
    `${e.name} ${Array.isArray(e.log) && e.log.length ? e.log.slice(0, 8).map((l) => `${l.reps || '?'}${l.load ? '×' + l.load : ''}`).join('/') : e.load}` +
    (e.effort ? ` (esforço ${e.effort}/10)` : '') + (e.note ? ` [obs.: "${clip(e.note, 100)}"]` : ''))
  return `  ${s.done_on} ${s.day_name || s.day_key}: esforço ${s.effort ?? '?'}/10, ${painText[s.pain] || 'sem dor'}` +
    (s.note ? `, recado: "${clip(s.note, 200)}"` : '') + (skipped.length ? `; não fez: ${skipped.join(', ')}` : '; fez tudo') + (loads.length ? `; séries (repetições×carga): ${loads.join('; ')}` : '')
}

// Agenda dos próximos 14 dias (planner): compromissos, atendimentos e treinos.
type AgendaRow = { source: string; day: string; start_time: string | null; title: string; category: string; done: boolean; repeat: string }
export function agendaText(rows: AgendaRow[]) {
  if (!rows.length) return 'Agenda (próximos 14 dias): nada marcado.'
  return 'Agenda (próximos 14 dias):\n' + rows.slice(0, 40).map((r) => `- ${r.day} ${r.start_time || 'dia todo'} · ${clip(r.title, 60)} (${r.source === 'atendimento' ? 'atendimento com o profissional' : r.source === 'treino' ? 'treino do plano' : r.category}${r.repeat !== 'nao' && r.source === 'compromisso' ? ', repete' : ''})${r.done ? ' ✓ feito' : ''}`).join('\n')
}
// Compromisso da IA → campos do save_planner_event (o banco valida de novo).
export function normalizeEvent(raw: unknown, today: string) {
  const e = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(e.day)) ? String(e.day) : ''
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(e.time)) ? String(e.time) : ''
  const repeat = (REPEATS as readonly string[]).includes(String(e.repeat)) ? String(e.repeat) : 'nao'
  const until = repeat !== 'nao' && /^\d{4}-\d{2}-\d{2}$/.test(String(e.until)) && String(e.until) >= day ? String(e.until) : null
  const reminders = time ? [...new Set((Array.isArray(e.reminders) ? e.reminders : []).filter((m) => [120, 60, 30, 15, 0].includes(m as number)) as number[])] : []
  const duration = Number.isInteger(e.duration) && (e.duration as number) >= 5 && (e.duration as number) <= 720 ? (e.duration as number) : null
  return { title: clip(e.title, 80), category: (CATEGORIES as readonly string[]).includes(String(e.category)) ? String(e.category) : 'outro', day: day && day >= today ? day : '',
    time, duration, repeat, until, reminders, notes: clip(e.notes, 300) }
}

// Serviços e horários livres do profissional vinculado (próximos 14 dias), com códigos S1, S2… para a IA.
export type BookSvc = { code: string; service_id: string; name: string; duration_min: number; price_cents: number; deposit_percent: number; mode: string; cancel_hours: number; payment_info: string | null; slots: { day: string; hours: number[] }[] }
const WEEK = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
export const reais = (c: number) => 'R$ ' + (c / 100).toFixed(2).replace('.', ',')
export function bookingText(pro: string | null, svcs: BookSvc[] | null) {
  if (!pro) return 'Agendar com profissional: ele ainda não tem profissional vinculado.'
  if (!svcs || !svcs.length) return `Agendar com ${pro}: o profissional ainda não cadastrou serviços com agendamento pelo app (combinar pelo chat).`
  return `Agendar com ${pro} (horários livres, próximos 14 dias):\n` + svcs.map((v) => `${v.code} = ${clip(v.name, 60)} (${v.duration_min} min, ${v.mode}, ${reais(v.price_cents)}${v.deposit_percent > 0 ? `, sinal ${v.deposit_percent}%` : ''}, cancelamento sem perder o sinal até ${v.cancel_hours}h antes)\n` +
    (v.slots.length ? v.slots.map((d) => `  ${d.day} (${WEEK[new Date(d.day + 'T12:00:00Z').getUTCDay()]}): ${d.hours.map((h) => h + 'h').join(', ')}`).join('\n') : '  sem horários livres nesse período')).join('\n')
}
export function pickBooking(raw: unknown, svcs: BookSvc[]) {
  const b = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const v = svcs.find((x) => x.code === String(b.service).trim().toUpperCase())
  if (!v) return { error: 'Escolha um dos serviços do profissional.' }
  const day = String(b.day), hour = Number(b.hour)
  if (!v.slots.some((d) => d.day === day && d.hours.includes(hour))) return { error: 'Esse horário não está livre na agenda do profissional.' }
  return { svc: v, day, hour, note: clip(b.note, 300) }
}

function normalizeDays(raw: unknown) {
  const seen = new Set<string>()
  return (Array.isArray(raw) ? raw : []).flatMap((d: Record<string, unknown>) => {
    const key = String(d?.key)
    if (!(DAYS as readonly string[]).includes(key) || seen.has(key)) return []
    seen.add(key)
    const items = (Array.isArray(d.items) ? d.items : []).slice(0, 12).map((i: Record<string, unknown>) => ({
      name: LIBRARY.includes(String(i.library)) ? String(i.library) : clip(i.name, 80),
      sets: Number.isInteger(i.sets) && (i.sets as number) >= 1 && (i.sets as number) <= 10 ? i.sets : 3,
      reps: clip(i.reps, 20), rest: clip(i.rest, 20), load: clip(i.load, 40), video: null, notes: clip(i.notes, 300),
    })).filter((i) => i.name)
    return items.length ? [{ key, name: clip(d.name, 60) || 'Treino', items }] : []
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
// Rotina da semana nos limites do banco (o banco valida de novo).
export function normalizeRoutine(raw: unknown) {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const seen = new Set<string>()
  const days = (Array.isArray(r.days) ? r.days : []).flatMap((d: Record<string, unknown>) => {
    const key = String(d?.key)
    if (!(DAYS as readonly string[]).includes(key) || seen.has(key)) return []
    seen.add(key)
    return [{ key, focus: clip(d.focus, 120), training: clip(d.training, 600), meals: clip(d.meals, 600), habits: clip(d.habits, 400) }]
  }).sort((a, b) => DAYS.indexOf(a.key as typeof DAYS[number]) - DAYS.indexOf(b.key as typeof DAYS[number]))
  const radar = (Array.isArray(r.radar) ? r.radar : []).slice(0, 5).map((x: Record<string, unknown>) => ({ title: clip(x?.title, 300), tip: clip(x?.tip, 500) })).filter((x) => x.title)
  return { summary: clip(r.summary, 1000) || 'Sua semana 369.', days, radar }
}
// Segunda-feira da semana (horário de Brasília).
export function mondayOf(today: string) {
  const d = new Date(today + 'T12:00:00Z'), dow = (d.getUTCDay() + 6) % 7
  d.setUTCDate(d.getUTCDate() - dow)
  return d.toISOString().slice(0, 10)
}

Deno.serve(async (req) => {
  const headers = { ...cors(req.headers.get('Origin')), 'Content-Type': 'application/json' }
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers })
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (req.method !== 'POST') return reply(405, { message: 'Método não permitido.' })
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
  const { data: profile } = await service.from('profiles').select('role,display_name').eq('id', me).maybeSingle()
  if (profile?.role !== 'aluno') return reply(403, { message: `Esta ${NAME} é a do aluno.` })

  let body: { messages?: Msg[] }
  try { body = await req.json() } catch { return reply(400, { message: 'Pedido inválido.' }) }
  const messages = (Array.isArray(body?.messages) ? body.messages : []).slice(-12)
    .filter((m) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content.trim().slice(0, 2000) }))
  while (messages.length && messages[0].role !== 'user') messages.shift()
  if (!messages.length || messages[messages.length - 1].role !== 'user') return reply(400, { message: 'Escreva uma mensagem.' })

  // Cota mensal do plano. Se a IA falhar, o uso volta como crédito.
  const { data: take } = await service.rpc('ai_worker_take', { p_user: me })
  const quota = Array.isArray(take) ? take[0] : null
  if (!quota?.ok) {
    return reply(402, { code: 'COTA', message: quota && quota.quota > 0
      ? `Você usou os ${quota.quota} usos de IA do seu plano neste mês. Compre usos extras ou mude de plano em "Meu plano".`
      : `Conversar com a ${NAME} faz parte dos planos a partir do Básico. A busca por compatibilidade continua liberada aqui. Veja os planos em "Meu plano".` })
  }
  const refund = () => service.rpc('ai_worker_refund', { p_user: me })

  // Contexto do aluno, lido com o login dele (valem as mesmas permissões do app).
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
  const until14 = new Date(today + 'T12:00:00Z'); until14.setUTCDate(until14.getUTCDate() + 14)
  const [{ data: planRows }, { data: hc }, { data: planList }, { data: sessions }, { data: weekly }, { data: goalRow }, { data: link }, { data: radar }, { data: agenda }] = await Promise.all([
    user.rpc('my_plan'), user.rpc('my_health_check'), user.rpc('list_routines', { p_student: null }), user.rpc('list_routine_sessions', { p_student: null }),
    user.rpc('my_weekly_routines'), service.from('account_goals').select('goal').eq('user_id', me).maybeSingle(),
    service.from('student_professional_links').select('professional_id').eq('student_id', me).eq('state', 'active').maybeSingle(),
    service.from('radar_items').select('specialty,title_pt,evidence,pub_year,summary_pt,practice_pt').in('specialty', ['educacao_fisica', 'nutricao']).eq('hidden', false).order('created_at', { ascending: false }).limit(8),
    user.rpc('my_planner', { p_from: today, p_to: until14.toISOString().slice(0, 10) }),
  ])
  const plan = Array.isArray(planRows) ? planRows[0] : null
  const features: string[] = Array.isArray(plan?.features) ? plan.features : []
  const admin = plan?.source === 'admin'
  const health = String((Array.isArray(hc) ? hc[0] : null)?.status || 'pendente')
  let linkedName: string | null = null, linkedArea = ''
  if (link?.professional_id) {
    const [{ data: pro }, { data: app }] = await Promise.all([
      service.from('profiles').select('display_name').eq('id', link.professional_id).maybeSingle(),
      service.from('professional_applications').select('specialty').eq('applicant_id', link.professional_id).eq('status', 'approved').maybeSingle(),
    ])
    linkedName = clip(pro?.display_name, 80) || 'seu profissional'; linkedArea = AREA_NAMES[String(app?.specialty)] || ''
  }
  let bookable: BookSvc[] | null = null
  if (link?.professional_id) {
    const { data: svcRows } = await user.rpc('bookable_services', { p_pro: link.professional_id })
    type SvcRow = Omit<BookSvc, 'code' | 'slots'> & { can_book?: boolean; active?: boolean }
    const list = ((svcRows || []) as SvcRow[]).filter((v) => v.can_book !== false && v.active !== false).slice(0, 4)
    bookable = await Promise.all(list.map(async (v, i) => {
      const { data: sl } = await user.rpc('bookable_slots', { p_pro: link.professional_id, p_service: v.service_id, p_from: today })
      return { code: 'S' + (i + 1), service_id: v.service_id, name: v.name, duration_min: v.duration_min, price_cents: v.price_cents, deposit_percent: v.deposit_percent, mode: v.mode,
        cancel_hours: v.cancel_hours ?? 24, payment_info: v.payment_info ?? null, slots: ((sl || []) as { day: string; hours: number[] }[]).map((d) => ({ day: d.day, hours: (d.hours || []).map(Number) })) }
    }))
  }
  // Chegou aqui com uso de IA disponível (plano ou usos extras): o treino está no plano.
  const can: Can = { treino: true, dieta: admin || features.includes('dieta_ia'), rotina: admin || features.includes('rotina_semanal'), health, linked: linkedName ? `${linkedName}${linkedArea ? ` (${linkedArea})` : ''}` : null }
  const plans = ((planList || []) as Plan[])
  const current = (kind: string) => plans.find((p) => p.kind === kind && p.status === 'publicado') || null
  const draftOf = (kind: string) => plans.filter((p) => p.kind === kind && p.mine && p.status === 'rascunho').sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0] || null
  const hist = ((sessions || []) as Session[]).slice(0, 8)
  const week = Array.isArray(weekly) ? weekly[0] : null
  const context = [
    `Hoje: ${today} (${['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][new Date(today + 'T12:00:00Z').getUTCDay()]}). Agora: ${new Date().toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })}. Aluno: ${clip(profile.display_name, 80) || 'aluno'}. Plano: ${clip(plan?.name, 40) || 'Grátis'}.`,
    goalRow?.goal ? `Objetivo informado no cadastro: ${clip(goalRow.goal, 80)}.` : '',
    `Questionário de saúde: ${health === 'liberado' ? 'respondido, sem restrições' : health === 'procure_profissional' ? 'respondeu "sim" em alguma pergunta (começar com profissional)' : 'não respondido'}.`,
    ...['treino', 'dieta'].map((k) => { const p = current(k); return p ? `${k === 'treino' ? 'Treino' : 'Dieta'} atual: "${p.title}"\n${planText(p)}` : `Sem ${k} em uso.` }),
    plans.some((p) => p.status === 'revisao') ? `Aguardando revisão do profissional: ${plans.filter((p) => p.status === 'revisao').map((p) => `"${p.title}"`).join(', ')}.` : '',
    ...['treino', 'dieta'].map((k) => { const d = draftOf(k); return d ? `Rascunho de ${k} (ainda não usado): "${d.title}"\n${planText(d)}` : '' }),
    hist.length ? `Últimos treinos registrados:\n${hist.map(sessionText).join('\n')}` : 'Nenhum treino registrado ainda.',
    week ? `Rotina da semana de ${week.week_start}: ${clip(week.content?.summary, 300)}` : '',
    agendaText((agenda || []) as AgendaRow[]),
    bookingText(linkedName, bookable),
    (radar || []).length ? 'Radar 369 (estudos recentes):\n' + (radar || []).map((r) => `- [${AREA_NAMES[r.specialty] || r.specialty}] ${clip(r.title_pt, 160)} (${r.evidence}${r.pub_year ? ', ' + r.pub_year : ''}): ${clip(r.summary_pt, 300)}${r.practice_pt ? ` Na prática: ${clip(r.practice_pt, 200)}` : ''}`).join('\n') : 'Radar 369: sem estudos ainda.',
  ].filter(Boolean).join('\n\n')

  const client = new Anthropic({ apiKey, timeout: 120_000, maxRetries: 1 })
  let out: { reply?: unknown; actions?: unknown }
  try {
    const fallback = MODEL === 'claude-haiku-5-5' ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
    const convo = messages.map((m, i) => i === messages.length - 1 ? { role: m.role, content: `${context}\n\n---\nMensagem do aluno: ${m.content}` } : m)
    const message = await client.beta.messages.create({
      model: MODEL, max_tokens: 16000, ...fallback, system: systemFor(can),
      output_config: { effort: 'low', format: { type: 'json_schema', schema: outputSchema } },
      messages: convo,
    })
    if (message.stop_reason === 'refusal') return reply(200, { reply: 'Não consigo ajudar com isso. Posso montar seu treino ou tirar uma dúvida da sua rotina?', results: [] })
    if (message.stop_reason === 'max_tokens') { await refund(); return reply(502, { message: 'Ficou grande demais. Peça uma coisa por vez.' }) }
    out = JSON.parse(message.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join(''))
  } catch (err) {
    await refund()
    const code = err instanceof Anthropic.APIError ? String(err.status ?? 'API') : err instanceof SyntaxError ? 'PARSE' : 'REDE'
    console.error('isis-aluno', MODEL, code, err instanceof Error ? err.message : String(err))
    return reply(502, { message: `A ${NAME} está indisponível agora (código ${code}). Tente de novo em alguns minutos.` })
  }

  // Grava com o login do aluno (o banco confere plano, questionário e revisão do profissional).
  const results: { type: string; plan_id: string | null; status: string; kind?: string; title?: string; routine?: unknown; week_start?: string; day?: string; time?: string; reminders?: number[]; error?: string; booking?: unknown }[] = []
  for (const a of (Array.isArray(out.actions) ? out.actions : []).slice(0, 3) as Record<string, unknown>[]) {
    const type = String(a.type)
    if (!(ACTION_TYPES as readonly string[]).includes(type)) continue
    if (type === 'atendimento') {
      // Só proposta: o aluno confirma no cartão (book_appointment com o login dele) e paga o sinal ali.
      const p = link?.professional_id && bookable ? pickBooking(a.booking, bookable) : { error: 'Você ainda não tem profissional vinculado com agenda pelo app.' }
      if (!('svc' in p) || !p.svc) { results.push({ type, plan_id: null, status: 'erro', error: p.error }); continue }
      const v = p.svc
      results.push({ type, plan_id: null, status: 'proposto', title: v.name, day: p.day, time: String(p.hour).padStart(2, '0') + ':00',
        booking: { pro_id: link!.professional_id, pro_name: linkedName, service_id: v.service_id, hour: p.hour, note: p.note, duration_min: v.duration_min, mode: v.mode, price_cents: v.price_cents,
          deposit_cents: Math.round(v.price_cents * v.deposit_percent / 100), cancel_hours: v.cancel_hours, payment_info: v.payment_info ? clip(v.payment_info, 300) : null } })
      continue
    }
    if (type === 'compromisso') {
      const ev = normalizeEvent(a.event, today)
      if (ev.title.length < 2 || !ev.day) { results.push({ type, plan_id: null, status: 'erro', error: 'Faltou o nome ou o dia do compromisso.' }); continue }
      const { data, error } = await user.rpc('save_planner_event', { p_id: null, p_title: ev.title, p_category: ev.category, p_day: ev.day, p_time: ev.time || null, p_duration: ev.duration,
        p_notes: ev.notes || null, p_repeat: ev.repeat, p_repeat_until: ev.until, p_reminders: ev.reminders })
      results.push({ type, plan_id: typeof data === 'string' && uuid.test(data) ? data : null, status: error ? 'erro' : 'agendado', title: ev.title, day: ev.day, time: ev.time, reminders: ev.reminders,
        error: error ? (error.message && error.message.length < 160 ? error.message : 'Não foi possível marcar.') : undefined })
      continue
    }
    if (type === 'rotina') {
      if (!can.rotina) { results.push({ type, plan_id: null, status: 'erro', error: 'A rotina da semana faz parte dos planos Pro e Premium.' }); continue }
      const routine = normalizeRoutine(a.routine), week_start = mondayOf(today)
      if (!routine.days.length) { results.push({ type, plan_id: null, status: 'erro', error: 'Rotina vazia.' }); continue }
      const { error } = await user.rpc('save_weekly_routine', { p_week: week_start, p_content: { ...routine, notes: '' } })
      results.push({ type, plan_id: null, status: error ? 'erro' : 'rotina', routine, week_start, error: error?.message })
      continue
    }
    if (type === 'treino' && health !== 'liberado') { results.push({ type, plan_id: null, status: 'erro', error: health === 'pendente' ? 'Responda o questionário de saúde antes.' : 'Pelo questionário de saúde, comece com um profissional.' }); continue }
    if (type === 'dieta' && !can.dieta) { results.push({ type, plan_id: null, status: 'erro', error: 'A dieta pela Ísis faz parte dos planos Pro e Premium.' }); continue }
    const structure = type === 'dieta' ? { meals: normalizeMeals(a.meals) } : { days: normalizeDays(a.days) }
    if (!(type === 'dieta' ? structure.meals!.length : structure.days!.length)) { results.push({ type, plan_id: null, status: 'erro', error: type === 'dieta' ? 'Dieta vazia.' : 'Treino vazio.' }); continue }
    const draft = draftOf(type)
    const title = clip(a.title, 120) || (type === 'dieta' ? 'Minha dieta' : 'Meu treino da semana')
    const { data, error } = await user.rpc('save_routine', {
      p_id: draft?.plan_id ?? null, p_student: me, p_kind: type, p_source: 'ia_aluno', p_title: title.length >= 3 ? title : 'Meu plano', p_notes: clip(a.notes, 2000) || null, p_structure: structure,
    })
    results.push({ type, plan_id: typeof data === 'string' && uuid.test(data) ? data : null, kind: type, title, status: error ? 'erro' : 'rascunho', error: error?.message })
  }
  return reply(200, { reply: String(out.reply ?? '').trim().slice(0, 4000) || 'Pronto.', results, linked: !!linkedName })
})
