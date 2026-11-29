// 369 WELLNESS · Edge Function "juridico": Agente jurídico.
// Pesquisa em fontes oficiais (ANPD, Planalto, Diário Oficial, STF, STJ, conselhos profissionais etc.) o que mudou
// em leis, normas e decisões que afetam a 369 e compara com os Termos/Política atuais. Grava um RELATÓRIO com achados
// (sempre com link) e sugestões de texto. NUNCA publica nada: o admin revisa, cria o rascunho e decide.
// Chamada toda semana pelo agendador do banco (x-cron-token) ou pelo admin logado ("Analisar agora").
// Publique com o nome "juridico" (minúsculo) e DESLIGUE "Verify JWT with legacy secret" (a função confere quem chama).
// Segredos: ANTHROPIC_API_KEY (o mesmo da Ísis). Opcional: LEGAL_MODEL (padrão claude-sonnet-5-5).
import Anthropic from 'npm:@anthropic-ai/sdk@1.10.0'
import { createClient } from 'npm:@supabase/supabase-js@2.117.2'

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined

const MODELS = ['claude-sonnet-5-5', 'claude-opus-5-5'] as const
const envModel = Deno.env.get('LEGAL_MODEL') || ''
const MODEL: (typeof MODELS)[number] = (MODELS as readonly string[]).includes(envModel) ? (envModel as (typeof MODELS)[number]) : 'claude-sonnet-5-5'
const ORIGINS = (Deno.env.get('ROUTINE_ALLOWED_ORIGINS') || 'https://369wellness.app,https://www.369wellness.app,https://369wellness.ademariom07.workers.dev').split(',').map((v) => v.trim()).filter(Boolean)
// Só fontes oficiais e dois portais jurídicos conhecidos (notícias de decisões). Subdomínios incluídos.
const DOMAINS = ['www.gov.br', 'planalto.gov.br', 'in.gov.br', 'stf.jus.br', 'stj.jus.br', 'camara.leg.br', 'senado.leg.br',
  'confef.org.br', 'cfn.org.br', 'coffito.gov.br', 'cfp.org.br', 'conjur.com.br', 'migalhas.com.br']

// O que a 369 faz e quais dados trata (o agente compara isso com a lei e com os textos).
export const INVENTORY = `Plataforma 369 WELLNESS (Brasil, site e aplicativo web 369wellness.app). Conecta alunos a profissionais de educação física, nutrição, fisioterapia, psicologia e artes marciais.
Funções: cadastro (nome, e-mail, celular, senha, login com Google); CPF guardado só como hash com segredo + 2 últimos dígitos (evitar contas duplicadas); verificação de parceiros com número de registro do conselho (CREF/CONFEF, CRN, CREFITO, CRP/CFP, CBJ, CBJJ, CBK) e fotos de documento, selfie com documento e selfie com carteira do conselho (apagadas após análise);
vínculo aluno-profissional; treinos e dietas por dia da semana; registro do treino feito (cargas, esforço, relato de dor); avaliação física (medidas) e fotos de evolução (o aluno decide compartilhar); desafios e hidratação com lembretes;
chat entre aluno e profissional e suporte com o admin; conteúdos e e-books (gratuitos; pagos ainda sem cobrança); avaliações com nota de 1 a 5; notificações push; assistentes de IA (Ísis para o profissional, geração de treino/dieta) usando provedor de IA nos EUA (Anthropic);
Radar com estudos científicos para parceiros; exclusão da conta pelo próprio usuário (ou anonimização quando há registros a guardar); aceite único dos termos com registro de versão.
Prestadores: Supabase (banco, arquivos, autenticação), Cloudflare (site), Brevo (e-mail), Anthropic (IA), serviços de push dos navegadores, YouTube incorporado. Sem pagamentos e sem publicidade por enquanto (planos, cashback e conteúdos pagos estão planejados). Público: maiores de 18 anos (menores só com responsável).`

const RESEARCH_SYSTEM = `Você é o agente jurídico da 369 WELLNESS, uma plataforma brasileira de saúde e bem-estar. Seu trabalho é vigiar mudanças legais e regulatórias que afetam a plataforma e apontar o que precisa mudar nos Termos de Uso, Termos do Parceiro, Política de Privacidade e Consentimento de dados de saúde.
Pesquise na web (só as fontes permitidas) novidades RECENTES e relevantes, por exemplo:
- LGPD e ANPD: resoluções, guias e orientações (dados de saúde, encarregado, incidentes, transferência internacional, crianças e adolescentes, IA, dosimetria de sanções, agenda regulatória);
- Proteção de crianças e adolescentes no ambiente digital (ECA Digital, Lei 15.211/2025) e sua regulamentação;
- Marco Civil da Internet e responsabilidade de plataformas (decisões do STF/STJ);
- Código de Defesa do Consumidor e comércio eletrônico (arrependimento, informação, avaliações), quando a 369 passar a cobrar;
- Regulação de inteligência artificial (projeto de lei no Congresso, normas da ANPD);
- Resoluções dos conselhos CONFEF, CFN, COFFITO e CFP sobre atendimento online, publicidade, uso de IA e prontuário.
Regras: cite SOMENTE o que encontrou nas buscas, com o link; não invente leis, números, datas nem decisões; diga quando algo é projeto ainda não aprovado; se não houver novidade relevante, diga isso claramente.
Responda em português do Brasil, em texto corrido e listas: para cada achado, a data, a fonte (link), o que mudou, por que importa para a 369 e quais documentos afeta. No fim, aponte lacunas que você vê nos textos atuais frente à lei vigente, mesmo sem novidade.`

const DRAFT_SYSTEM = `Você transforma a pesquisa do agente jurídico da 369 WELLNESS em um relatório estruturado para o administrador.
- summary: até 900 caracteres, linguagem simples, dizendo se há algo urgente.
- findings: um item por novidade ou lacuna concreta. url deve ser um dos links da lista de fontes (ou vazio para lacuna sem fonte nova). impact: alto (obrigação legal já em vigor ou risco de sanção), medio (recomendável), baixo (acompanhar).
- proposals: no máximo 6 sugestões de texto, só quando houver motivo concreto. slug do documento afetado. find: trecho EXATO copiado do texto atual que deve ser trocado (até 600 caracteres), ou vazio para acrescentar um trecho novo. replace: texto novo pronto para colar, no mesmo estilo (Markdown simples: "## " para seção, "- " para lista), em português claro. reason: por quê, citando a fonte.
Não invente fontes. Não sugira mudanças cosméticas.`

const schema = {
  type: 'object', additionalProperties: false, required: ['summary', 'findings', 'proposals'],
  properties: {
    summary: { type: 'string' },
    findings: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['title', 'date', 'url', 'impact', 'what', 'why', 'documents'],
      properties: { title: { type: 'string' }, date: { type: 'string' }, url: { type: 'string' }, impact: { type: 'string', enum: ['alto', 'medio', 'baixo'] },
        what: { type: 'string' }, why: { type: 'string' }, documents: { type: 'array', items: { type: 'string' } } } } },
    proposals: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['slug', 'reason', 'find', 'replace'],
      properties: { slug: { type: 'string' }, reason: { type: 'string' }, find: { type: 'string' }, replace: { type: 'string' } } } },
  },
}

type Doc = { slug: string; title: string; audience: string; version: number; status: string; body: string }
type Source = { url: string; title: string; age: string | null }
type Draft = { summary: string; findings: { title: string; date: string; url: string; impact: string; what: string; why: string; documents: string[] }[]; proposals: { slug: string; reason: string; find: string; replace: string }[] }

// Fontes encontradas pela busca (resultados e citações).
export function sourcesFrom(content: Anthropic.Beta.BetaContentBlock[]): Source[] {
  const out = new Map<string, Source>()
  for (const b of content) {
    if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) {
      for (const r of b.content) if (r.type === 'web_search_result' && /^https:\/\//.test(r.url)) out.set(r.url, { url: r.url, title: (r.title || r.url).slice(0, 200), age: r.page_age ?? null })
    }
    if (b.type === 'text') for (const c of b.citations || []) if (c.type === 'web_search_result_location' && /^https:\/\//.test(c.url) && !out.has(c.url)) out.set(c.url, { url: c.url, title: (c.title || c.url).slice(0, 200), age: null })
  }
  return [...out.values()].slice(0, 40)
}

// Confere o que a IA devolveu: só links que vieram da busca, só documentos que existem, trecho "find" que existe no texto.
export function cleanDraft(draft: Draft, sources: Source[], docs: Doc[]) {
  const urls = new Set(sources.map((s) => s.url)), slugs = new Set(docs.map((d) => d.slug))
  const findings = draft.findings.filter((f) => f.title.trim() && (!f.url || urls.has(f.url))).slice(0, 12).map((f) => ({
    title: f.title.slice(0, 200), date: f.date.slice(0, 40), url: f.url, impact: ['alto', 'medio', 'baixo'].includes(f.impact) ? f.impact : 'baixo',
    what: f.what.slice(0, 1200), why: f.why.slice(0, 1200), documents: f.documents.filter((s) => slugs.has(s)).slice(0, 4) }))
  const proposals = draft.proposals.filter((p) => slugs.has(p.slug) && p.replace.trim().length >= 10).slice(0, 6).map((p) => {
    const body = docs.find((d) => d.slug === p.slug)!.body
    const find = p.find && body.includes(p.find) ? p.find.slice(0, 2000) : ''
    return { slug: p.slug, reason: p.reason.slice(0, 1000), find, replace: p.replace.slice(0, 6000), find_missing: !!p.find && !find }
  })
  return { summary: draft.summary.slice(0, 3000), findings, proposals }
}

function cors(origin: string | null) {
  const allowed = origin && ORIGINS.includes(origin) ? origin : ORIGINS[0]
  return { 'Access-Control-Allow-Origin': allowed, 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-token', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin', 'Content-Type': 'application/json' }
}
const textOf = (content: Anthropic.Beta.BetaContentBlock[]) => content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')

async function analyze(ai: Anthropic, docs: Doc[], context: { last_report_at: string | null; recent_findings: string[] }) {
  const since = context.last_report_at ? `desde ${context.last_report_at.slice(0, 10)}` : 'nos últimos 6 meses'
  const today = new Date().toISOString().slice(0, 10)
  const docText = docs.map((d) => `### ${d.title} (${d.slug}, versão ${d.version}, ${d.status})\n${d.body.slice(0, 14000)}`).join('\n\n')
  const userText = `Hoje é ${today}. Procure novidades ${since}.\n\nSobre a plataforma:\n${INVENTORY}\n\n` +
    (context.recent_findings.length ? `Já apontado em relatórios anteriores (não repita, a menos que tenha mudado): ${context.recent_findings.slice(0, 20).join('; ')}\n\n` : '') +
    `Textos atuais:\n\n${docText}`
  const fallback = { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
  // 1) Pesquisa com busca na web (só domínios permitidos). Continua se a busca pausar.
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: userText }]
  const all: Anthropic.Beta.BetaContentBlock[] = []
  let research = ''
  for (let i = 0; i < 3; i++) {
    const msg = await ai.beta.messages.create({ model: MODEL, max_tokens: 8000, ...fallback, system: RESEARCH_SYSTEM, output_config: { effort: 'low' },
      tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: 8, allowed_domains: DOMAINS, user_location: { type: 'approximate', country: 'BR', timezone: 'America/Sao_Paulo' } }],
      messages })
    if (msg.stop_reason === 'refusal') throw new Error('A IA recusou a pesquisa.')
    all.push(...msg.content)
    research += textOf(msg.content)
    if (msg.stop_reason !== 'pause_turn') break
    messages.push({ role: 'assistant', content: msg.content })
  }
  const sources = sourcesFrom(all)
  if (!research.trim()) throw new Error('A pesquisa não trouxe resultado.')
  // 2) Relatório estruturado (sem busca), com sugestões de texto.
  const list = sources.map((s) => `- ${s.title} — ${s.url}${s.age ? ` (${s.age})` : ''}`).join('\n') || '(nenhuma fonte encontrada)'
  const msg = await ai.beta.messages.create({ model: MODEL, max_tokens: 12000, ...fallback, system: DRAFT_SYSTEM,
    output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
    messages: [{ role: 'user', content: `Pesquisa:\n${research.slice(0, 30000)}\n\nFontes encontradas (use só estes links):\n${list}\n\nDocumentos (slug e texto atual):\n\n${docText}` }] })
  if (msg.stop_reason === 'refusal') throw new Error('A IA recusou o relatório.')
  if (msg.stop_reason === 'max_tokens') throw new Error('O relatório ficou longo demais. Tente de novo.')
  const draft = JSON.parse(textOf(msg.content)) as Draft
  return { ...cleanDraft(draft, sources, docs), sources }
}

Deno.serve(async (req) => {
  const headers = cors(req.headers.get('Origin'))
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers })
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (req.method !== 'POST') return json(405, { message: 'Método não permitido.' })
  const url = Deno.env.get('SUPABASE_URL')!
  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })

  // Quem chama: agendador (x-cron-token) ou admin logado.
  const { data: cfg } = await db.rpc('push_worker_config')
  const token = Array.isArray(cfg) ? cfg[0]?.cron_token : null
  let allowed = !!token && req.headers.get('x-cron-token') === token
  let requester: string | null = null
  if (!allowed) {
    const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
    if (jwt) {
      const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
      const { data } = await user.auth.getUser(jwt)
      if (data.user) { const { data: isAdmin } = await db.rpc('radar_worker_is_admin', { p_user: data.user.id }); allowed = isAdmin === true; requester = data.user.id }
    }
  }
  if (!allowed) return json(401, { message: 'Não autorizado.' })
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  if (!apiKey) return json(503, { message: 'A IA ainda não foi configurada.' })

  const { data: ctx, error: ctxError } = await db.rpc('legal_worker_context')
  if (ctxError || !ctx) return json(500, { message: 'Não foi possível ler os documentos.' })
  const docs = ((ctx as { documents?: Doc[] }).documents || [])
  if (!docs.length) return json(409, { message: 'Não há documentos para analisar.' })
  const { data: reportId, error: startError } = await db.rpc('legal_worker_start', { p_user: requester, p_model: MODEL })
  if (startError) return json(500, { message: 'Não foi possível iniciar a análise.' })
  if (!reportId) return json(409, { message: 'Já existe uma análise em andamento. Aguarde alguns minutos.' })

  const ai = new Anthropic({ apiKey, timeout: 170_000, maxRetries: 1 })
  const job = (async () => {
    try {
      const result = await analyze(ai, docs, { last_report_at: (ctx as { last_report_at?: string | null }).last_report_at ?? null, recent_findings: ((ctx as { recent_findings?: string[] }).recent_findings || []) })
      await db.rpc('legal_worker_finish', { p_id: reportId, p_summary: result.summary, p_findings: result.findings, p_proposals: result.proposals, p_sources: result.sources })
    } catch (err) {
      const m = err instanceof Error ? err.message : String(err)
      console.error('juridico', m)
      await db.rpc('legal_worker_fail', { p_id: reportId, p_error: m.length < 200 && !/key|token/i.test(m) ? m : 'Falha na análise. Tente de novo mais tarde.' })
    }
  })()
  // Roda em segundo plano: responde já e o relatório aparece no admin em alguns minutos.
  if (typeof EdgeRuntime !== 'undefined' && EdgeRuntime?.waitUntil) { EdgeRuntime.waitUntil(job); return json(202, { iniciado: true, relatorio: reportId }) }
  await job
  return json(200, { iniciado: true, relatorio: reportId })
})
