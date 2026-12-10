// 369 WELLNESS · Edge Function "routine-ai": gera treino (aluno ou profissional) ou dieta (profissional) com o Claude.
// O plano volta como RASCUNHO pela função do banco save_routine, que confere de novo quem pode criar o quê.
// Arquivo único para colar no painel do Supabase (Edge Functions › Deploy a new function › Via editor).
// Segredo necessário: ANTHROPIC_API_KEY. Opcionais: ROUTINE_ALLOWED_ORIGINS (lista separada por vírgula) e
// ROUTINE_MODEL: claude-sonnet-5-5 (padrão, ~US$ 0,02-0,04 por plano), claude-haiku-5-5 (~US$ 0,002-0,005,
// o mais barato) ou claude-opus-5-5 (~US$ 0,05-0,15, o mais caprichado).
import Anthropic from 'npm:@anthropic-ai/sdk@1.10.0'
import { createClient } from 'npm:@supabase/supabase-js@2.117.2'

const MODELS = ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5'] as const
const envModel = Deno.env.get('ROUTINE_MODEL') || ''
const MODEL: (typeof MODELS)[number] = (MODELS as readonly string[]).includes(envModel) ? (envModel as (typeof MODELS)[number]) : 'claude-sonnet-5-5'
const DAYS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'] as const
// Exercícios com animação no app (mesmos nomes de src/lib/exerciseAnimations.ts). A IA escolhe desta lista em "library".
const LIBRARY = ["Remada curvada com barra", "Agachamento livre", "Flexão de braço", "Elevação de quadril (ponte)", "Agachamento com barra", "Agachamento goblet com halter", "Afundo (avanço)", "Levantamento terra", "Stiff com barra", "Panturrilha em pé", "Cadeira extensora", "Mesa flexora", "Leg press 45°", "Elevação pélvica com barra", "Supino reto com barra", "Supino reto com halteres", "Supino inclinado com halteres", "Flexão inclinada (mãos no banco)", "Remada curvada com halteres", "Puxada frontal no pulley", "Remada baixa no cabo", "Superman (extensão lombar no solo)", "Desenvolvimento com halteres (sentado)", "Elevação frontal com halteres", "Rosca direta com halteres", "Tríceps francês com halter", "Tríceps testa com barra", "Prancha", "Abdominal (crunch)", "Elevação de pernas"]
// Cota mensal de IA do plano (treinos, dietas e Ísis somados), contada no banco: ai_worker_take / ai_worker_refund.
const ORIGINS = (Deno.env.get('ROUTINE_ALLOWED_ORIGINS') || 'https://369wellness.app,https://www.369wellness.app,https://369wellness.ademariom07.workers.dev')
  .split(',').map((v) => v.trim()).filter(Boolean)

type Answers = {
  goal: string; level: string; days: string[]; minutes: number; place: string; equipment: string; limitations: string
  meals_per_day?: number; avoid_foods?: string; restrictions?: string; parq?: boolean[]
  split?: string; emphasis?: string[]; use_style?: boolean
}
// Divisão (SQL 71): fichas A a F em rodízio pelos dias; FB = corpo todo. "auto": a IA escolhe.
const SPLITS = ['auto', 'FB', 'A', 'AB', 'ABC', 'ABCD', 'ABCDE', 'ABCDEF']
const MUSCLES = ['Peito', 'Costas', 'Ombros', 'Bíceps', 'Tríceps', 'Quadríceps', 'Posteriores de coxa', 'Glúteos', 'Panturrilhas', 'Abdômen e core']
type Style = { rules: string; favorites: string[]; avoid: string[]; models: { name: string; text: string }[] }
const norm = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
type Body = { kind: 'treino' | 'dieta'; student_id: string; answers: Answers }

const clip = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function cors(origin: string | null) {
  const allowed = origin && ORIGINS.includes(origin) ? origin : ORIGINS[0]
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

// Esquemas de saída (structured outputs): o Claude devolve exatamente este JSON.
const trainingSchema = {
  type: 'object', additionalProperties: false, required: ['title', 'notes', 'fichas'],
  properties: {
    title: { type: 'string' }, notes: { type: 'string' },
    fichas: { type: 'array', items: {
      type: 'object', additionalProperties: false, required: ['name', 'items'],
      properties: {
        name: { type: 'string' },
        items: { type: 'array', items: {
          type: 'object', additionalProperties: false, required: ['library', 'name', 'sets', 'reps', 'rest', 'load', 'notes'],
          properties: { library: { type: 'string', enum: [...LIBRARY, ''] }, name: { type: 'string' }, sets: { type: 'integer' }, reps: { type: 'string' }, rest: { type: 'string' }, load: { type: 'string' }, notes: { type: 'string' } },
        } },
      },
    } },
  },
}
const dietSchema = {
  type: 'object', additionalProperties: false, required: ['title', 'notes', 'meals'],
  properties: {
    title: { type: 'string' }, notes: { type: 'string' },
    meals: { type: 'array', items: {
      type: 'object', additionalProperties: false, required: ['name', 'time', 'items'],
      properties: {
        name: { type: 'string' }, time: { type: 'string' },
        items: { type: 'array', items: {
          type: 'object', additionalProperties: false, required: ['food', 'qty', 'notes', 'subs'],
          properties: { food: { type: 'string' }, qty: { type: 'string' }, notes: { type: 'string' }, subs: { type: 'string' } },
        } },
      },
    } },
  },
}

const SYSTEM_TRAINING = `Você monta treinos para a plataforma brasileira 369 WELLNESS. Escreva tudo em português do Brasil, simples e direto.
Regras:
- Monte FICHAS (Treino A, Treino B…), cada uma com nome curto (ex.: "Treino A — pernas e glúteos"). As fichas são repetidas em rodízio nos dias informados, na ordem (ex.: 3 fichas em 5 dias = A, B, C, A, B). Quando a divisão for informada, monte exatamente aquele número de fichas; "Full body" = 1 ficha com o corpo todo. Sem divisão informada, escolha de 1 até o número de dias, pensando na recuperação.
- Ênfase muscular: quando informada, dê mais volume (mais exercícios ou séries) a esses grupos, sem abandonar o resto do corpo.
- Objetivo técnico: ajuste séries, repetições, descanso e intensidade ao objetivo (ex.: força = poucas repetições e descanso longo; hipertrofia = 6 a 12 repetições; emagrecimento/HIIT = circuitos e descanso curto; dor/mobilidade/60+ = cargas leves, controle e amplitude segura).
- Respeite o tempo por sessão: em geral 4 a 8 exercícios por dia; nunca mais de 10.
- Respeite o local e os equipamentos disponíveis; não use aparelhos que a pessoa não tem.
- Para iniciantes, comece leve: menos séries, cargas leves e foco em técnica. Distribua os grupos musculares para permitir recuperação.
- Respeite as limitações e lesões informadas: evite exercícios que forcem a região e prefira alternativas seguras.
- Em "notes" de cada exercício, dê uma dica curta de execução. Em "load", descreva a intensidade (ex.: "leve", "moderada", "peso que permita 12 repetições").
- Em "notes" do plano, inclua aquecimento, progressão nas próximas semanas e o aviso de parar e procurar um profissional se sentir dor, tontura ou falta de ar.
- Nunca faça diagnóstico, não prescreva remédios nem suplementos e não prometa resultados.
- Se vierem as REGRAS DO PROFISSIONAL, siga todas (elas valem mais que as dicas gerais acima), exceto se alguma for insegura para esta pessoa. Use os exercícios preferidos sempre que fizer sentido, NUNCA use os exercícios marcados como "não uso" e copie o formato dos modelos dele (organização, séries, repetições, descanso, observações).
- Para cada exercício, preencha "library" com o exercício da lista quando for o mesmo movimento (ele tem animação no app); prefira montar o treino com exercícios da lista. Só deixe "library" vazio quando nenhum da lista servir (ex.: falta de equipamento ou limitação).`
const SYSTEM_DIET = `Você ajuda nutricionistas da plataforma brasileira 369 WELLNESS a montar um RASCUNHO de plano alimentar, que será revisado e ajustado pelo nutricionista antes de chegar ao paciente. Escreva em português do Brasil.
Regras:
- Use alimentos comuns no Brasil, acessíveis, com quantidades em medidas caseiras (colheres, unidades, xícaras) e gramas quando útil.
- Respeite o número de refeições, os alimentos a evitar e as restrições informadas (alergias, intolerâncias, vegetarianismo etc.).
- Em "subs", dê 1 a 3 substituições equivalentes. Em "time", use o formato HH:MM.
- Planos equilibrados: nada de dietas extremas, jejuns prolongados, suplementos ou remédios.
- Em "notes" do plano, inclua hidratação e lembretes gerais; deixe claro que o nutricionista deve ajustar às necessidades do paciente.`

function describe(kind: string, a: Answers, style: Style | null) {
  const split = SPLITS.includes(String(a.split)) ? String(a.split) : 'auto'
  const emphasis = Array.isArray(a.emphasis) ? a.emphasis.filter((m) => MUSCLES.includes(m)) : []
  const lines = [
    `Objetivo: ${clip(a.goal, 80)}`, `Nível: ${clip(a.level, 40)}`,
    kind === 'treino' ? `Dias disponíveis: ${a.days.join(', ')}` : '', kind === 'treino' ? `Minutos por sessão: ${a.minutes}` : '',
    kind === 'treino' ? `Local: ${clip(a.place, 40)}` : '', kind === 'treino' ? `Equipamentos: ${clip(a.equipment, 300) || 'nenhum informado'}` : '',
    `Limitações, lesões ou condições: ${clip(a.limitations, 400) || 'nenhuma informada'}`,
    kind === 'dieta' ? `Refeições por dia: ${a.meals_per_day ?? 5}` : '',
    kind === 'dieta' ? `Alimentos a evitar: ${clip(a.avoid_foods, 300) || 'nenhum'}` : '',
    kind === 'dieta' ? `Restrições: ${clip(a.restrictions, 300) || 'nenhuma'}` : '',
  ]
  if (kind === 'treino' && style) lines.push(styleText(style))
  return lines.filter(Boolean).join('\n')
}
function styleText(s: Style) {
  const parts = [
    s.rules ? `Regras: ${clip(s.rules, 2000)}` : '',
    s.favorites.length ? `Exercícios preferidos: ${s.favorites.slice(0, 40).map((x) => clip(x, 80)).join('; ')}` : '',
    s.avoid.length ? `Exercícios que NÃO usa (nunca use): ${s.avoid.slice(0, 40).map((x) => clip(x, 80)).join('; ')}` : '',
    ...s.models.slice(0, 6).map((m, i) => `Modelo ${i + 1} — ${clip(m.name, 60)}:\n${String(m.text || '').slice(0, 1500)}`),
  ].filter(Boolean)
  return parts.length ? `\nREGRAS DO PROFISSIONAL (o jeito dele de prescrever):\n${parts.join('\n')}` : ''
}

// Ajusta o que voltou da IA aos limites do banco (o banco valida de novo).
function normalize(kind: string, raw: Record<string, unknown>, days: string[], opts: { split: string; avoid?: string[] } = { split: 'auto' }) {
  const title = clip(raw.title, 120) || (kind === 'treino' ? 'Treino sugerido' : 'Plano alimentar sugerido')
  const notes = clip(raw.notes, 2000)
  if (kind === 'treino') {
    const avoid = new Set((opts.avoid || []).map(norm))
    const n = opts.split === 'auto' ? 0 : opts.split === 'FB' ? 1 : opts.split.length
    const fichas = (Array.isArray(raw.fichas) ? raw.fichas : []).slice(0, 7).map((f: Record<string, unknown>, fi: number) => {
      const all = (Array.isArray(f.items) ? f.items : []).slice(0, 12).map((i: Record<string, unknown>) => ({
        name: LIBRARY.includes(String(i.library)) ? String(i.library) : clip(i.name, 80), sets: Number.isInteger(i.sets) && (i.sets as number) >= 1 && (i.sets as number) <= 10 ? i.sets : 3,
        reps: clip(i.reps, 20), rest: clip(i.rest, 20), load: clip(i.load, 40), video: null, notes: clip(i.notes, 300),
      })).filter((i) => i.name)
      // Exercício que o profissional não usa sai (se sobrar algum na ficha).
      const kept = all.filter((i) => !avoid.has(norm(i.name)))
      const letter = String.fromCharCode(65 + fi)
      const name = clip(f.name, 60) || 'Treino ' + letter
      return { name: /^treino [a-g]\b/i.test(name) || opts.split === 'FB' ? name : clip(`Treino ${letter} — ${name}`, 60), items: kept.length ? kept : all }
    }).filter((f) => f.items.length)
    const used = fichas.slice(0, n || Math.min(fichas.length, days.length))
    const list = used.length ? days.map((key, i) => ({ key, ...used[i % used.length] })) : []
    return { title, notes, structure: { days: list } }
  }
  const meals = (Array.isArray(raw.meals) ? raw.meals : []).slice(0, 8).map((m: Record<string, unknown>) => ({
    name: clip(m.name, 60) || 'Refeição',
    time: /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(String(m.time)) ? String(m.time) : null,
    items: (Array.isArray(m.items) ? m.items : []).slice(0, 15).map((i: Record<string, unknown>) => ({
      food: clip(i.food, 80), qty: clip(i.qty, 40), notes: clip(i.notes, 200), subs: clip(i.subs, 200),
    })).filter((i) => i.food),
  })).filter((m) => m.items.length)
  return { title, notes, structure: { meals } }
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
  const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: auth, error: authError } = await user.auth.getUser(token)
  if (authError || !auth.user || auth.user.is_anonymous) return reply(401, { message: 'Entre na sua conta.' })
  const { data: profile } = await user.from('profiles').select('role,approved').eq('id', auth.user.id).maybeSingle()
  const role = profile?.role === 'aluno' ? 'aluno' : profile?.role === 'profissional' && profile.approved ? 'profissional' : null
  if (!role) return reply(403, { message: 'Disponível para alunos e profissionais aprovados.' })

  let body: Body
  try { body = await req.json() } catch { return reply(400, { message: 'Pedido inválido.' }) }
  const a = body?.answers
  if (!body || !['treino', 'dieta'].includes(body.kind) || !uuid.test(String(body.student_id)) || !a || typeof a !== 'object') {
    return reply(400, { message: 'Pedido inválido.' })
  }
  const days = Array.isArray(a.days) ? [...new Set(a.days.filter((d) => (DAYS as readonly string[]).includes(d)))] : []
  const minutes = Math.round(Number(a.minutes))
  if (body.kind === 'treino' && (!days.length || !(minutes >= 15 && minutes <= 120))) {
    return reply(400, { message: 'Escolha os dias e um tempo entre 15 e 120 minutos.' })
  }
  if (role === 'aluno') {
    if (body.kind !== 'treino' || body.student_id !== auth.user.id) return reply(403, { message: 'O aluno pode gerar só o próprio treino.' })
    if (!Array.isArray(a.parq) || a.parq.length !== 7) return reply(400, { message: 'Responda o questionário de saúde.' })
    if (a.parq.some(Boolean)) {
      return reply(422, { message: 'Pelas suas respostas, o mais seguro é começar com um profissional e liberação médica. Procure um em "Encontrar profissionais".' })
    }
  }

  // Cota mensal do plano (contada no banco, com a chave de serviço). Se a IA falhar, o uso volta como crédito.
  const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: take } = await service.rpc('ai_worker_take', { p_user: auth.user.id })
  const quota = Array.isArray(take) ? take[0] : null
  if (!quota?.ok) {
    return reply(402, { code: 'COTA', message: quota && quota.quota > 0
      ? `Você usou os ${quota.quota} usos de IA do seu plano neste mês. Compre usos extras ou mude de plano em "Meu plano".`
      : 'O treino por IA faz parte dos planos pagos. Veja as opções em "Meu plano".' })
  }
  const refund = () => service.rpc('ai_worker_refund', { p_user: auth.user.id })

  // "Meu jeito de prescrever" (SQL 71): só do profissional, só para treino. Sem a tabela ainda, segue sem as regras.
  let style: Style | null = null
  if (role === 'profissional' && body.kind === 'treino' && a.use_style !== false) {
    const { data: rows } = await user.rpc('my_prescription_style')
    const r = Array.isArray(rows) ? rows[0] : null
    if (r) {
      const names = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
      style = { rules: clip(r.rules, 2000), favorites: names(r.favorites), avoid: names(r.avoid),
        models: (Array.isArray(r.models) ? r.models : []).filter((m: { name?: unknown; text?: unknown }) => typeof m?.name === 'string' && typeof m?.text === 'string') }
    }
  }
  const split = SPLITS.includes(String(a.split)) ? String(a.split) : 'auto'

  const client = new Anthropic({ apiKey, timeout: 120_000, maxRetries: 1 })
  let raw: Record<string, unknown>
  try {
    // Esforço baixo: o plano é um formato simples e o banco valida tudo depois; mantém o custo menor.
    // Sonnet e Opus têm troca automática de modelo em caso de recusa; o Haiku não tem esse recurso.
    const fallback = MODEL === 'claude-haiku-5-5' ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
    const message = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      ...fallback,
      system: body.kind === 'treino' ? SYSTEM_TRAINING : SYSTEM_DIET,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: body.kind === 'treino' ? trainingSchema : dietSchema } },
      messages: [{ role: 'user', content: `Monte ${body.kind === 'treino' ? 'o treino semanal' : 'o plano alimentar'} para esta pessoa:\n${describe(body.kind, { ...a, days, minutes }, style)}` }],
    })
    if (message.stop_reason === 'refusal') { await refund(); return reply(422, { message: 'A IA não conseguiu montar este plano. Ajuste as informações ou fale com um profissional.' }) }
    if (message.stop_reason === 'max_tokens') { await refund(); return reply(502, { message: 'O plano ficou grande demais. Tente com menos dias.' }) }
    const text = message.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')
    raw = JSON.parse(text)
  } catch (err) {
    // O código ajuda a achar a causa (ex.: 401 chave inválida, 400 pedido recusado, 429 limite, PARSE resposta fora do formato).
    const code = err instanceof Anthropic.APIError ? String(err.status ?? 'API') : err instanceof SyntaxError ? 'PARSE' : 'REDE'
    await refund()
    console.error('routine-ai', MODEL, code, err instanceof Error ? err.message : String(err))
    const hint = code === '401' || code === '403' ? ' Verifique a chave ANTHROPIC_API_KEY no Supabase.'
      : code === '400' ? ' Verifique o segredo ROUTINE_MODEL e o escopo da chave (espaço de trabalho).'
      : code === '429' || code === '529' ? ' Limite ou sobrecarga da IA; tente em alguns minutos.' : ''
    return reply(502, { message: `A IA está indisponível agora (código ${code}).${hint}` })
  }

  const plan = normalize(body.kind, raw, days, { split, avoid: style?.avoid })
  const { data: planId, error } = await user.rpc('save_routine', {
    p_id: null, p_student: body.student_id, p_kind: body.kind, p_source: role === 'aluno' ? 'ia_aluno' : 'ia_profissional',
    p_title: plan.title, p_notes: plan.notes || null, p_structure: plan.structure,
  })
  if (error || typeof planId !== 'string') { await refund(); return reply(422, { message: error?.message || 'Não foi possível salvar o plano.' }) }
  return reply(200, { plan_id: planId })
})
