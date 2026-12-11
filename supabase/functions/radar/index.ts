// 369 WELLNESS · Edge Function "radar": Radar 369 — estudos científicos recentes do PubMed, resumidos em português.
// Chamada toda semana pelo agendador do banco (x-cron-token) ou pelo admin logado ("Atualizar agora").
// Modo ranking ({"modo":"ranking"}, SQL 76): todo dia pesquisa na web 1 músculo do Ranking 369 (estudos científicos e
// recomendações de profissionais reconhecidos) e grava as notas com os links. O admin pode pedir um músculo agora.
// Publique com o nome "radar" (minúsculo) e DESLIGUE "Verify JWT with legacy secret" (a função confere quem chama).
// Segredos: os mesmos da Ísis (ANTHROPIC_API_KEY, ROUTINE_MODEL). Fonte: PubMed E-utilities (gratuito, oficial).
import Anthropic from 'npm:@anthropic-ai/sdk@1.10.0'
import { createClient } from 'npm:@supabase/supabase-js@2.117.2'

const MODELS = ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5'] as const
const envModel = Deno.env.get('ROUTINE_MODEL') || ''
const MODEL: (typeof MODELS)[number] = (MODELS as readonly string[]).includes(envModel) ? (envModel as (typeof MODELS)[number]) : 'claude-haiku-5-5'
const EUTILS = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils'
const ORIGINS = (Deno.env.get('ROUTINE_ALLOWED_ORIGINS') || 'https://369wellness.app,https://www.369wellness.app,https://369wellness.ademariom07.workers.dev').split(',').map((v) => v.trim()).filter(Boolean)
const QUALITY = '(meta-analysis[pt] OR systematic review[pt] OR randomized controlled trial[pt] OR practice guideline[pt])'
// Buscas por especialidade (em inglês, como o PubMed indexa). Artes marciais têm poucos ensaios: aceita outros tipos.
export const SEARCHES: Record<string, { term: string; strict: boolean; days: number }> = {
  educacao_fisica: { term: '(resistance training[tiab] OR strength training[tiab] OR high-intensity interval training[tiab] OR aerobic exercise[tiab]) AND humans[mh]', strict: true, days: 45 },
  nutricao: { term: '(dietary protein[tiab] OR diet quality[tiab] OR weight loss diet[tiab] OR sports nutrition[tiab] OR intermittent fasting[tiab]) AND humans[mh]', strict: true, days: 45 },
  fisioterapia: { term: '(low back pain[tiab] OR exercise therapy[tiab] OR physiotherapy[tiab] OR knee osteoarthritis[tiab] OR rehabilitation exercise[tiab]) AND humans[mh]', strict: true, days: 45 },
  psicologia: { term: '(exercise adherence[tiab] OR physical activity motivation[tiab] OR sport psychology[tiab] OR exercise depression[tiab] OR exercise anxiety[tiab]) AND humans[mh]', strict: true, days: 60 },
  artes_marciais: { term: '(martial arts[tiab] OR judo[tiab] OR karate[tiab] OR jiu-jitsu[tiab] OR taekwondo[tiab] OR combat sports[tiab])', strict: false, days: 120 },
}
const PER_SPECIALTY = 3

// Nível de evidência pelo tipo de publicação do PubMed (não pela IA).
export function evidenceFrom(types: string[]) {
  const t = types.map((x) => x.toLowerCase())
  if (t.some((x) => x.includes('meta-analysis'))) return 'metanalise'
  if (t.some((x) => x.includes('systematic review'))) return 'revisao_sistematica'
  if (t.some((x) => x.includes('randomized controlled trial') || x.includes('clinical trial'))) return 'ensaio_clinico'
  if (t.some((x) => x.includes('guideline'))) return 'diretriz'
  if (t.some((x) => x === 'review')) return 'revisao'
  return 'estudo'
}
// Texto do resumo (abstract) a partir do XML do efetch, por PMID.
export function abstractsFromXml(xml: string) {
  const out: Record<string, string> = {}
  for (const art of xml.split('<PubmedArticle>').slice(1)) {
    const pmid = art.match(/<PMID[^>]*>(\d+)<\/PMID>/)?.[1]
    if (!pmid) continue
    const parts = [...art.matchAll(/<AbstractText([^>]*)>([\s\S]*?)<\/AbstractText>/g)].map((m) => {
      const label = m[1].match(/Label="([^"]+)"/)?.[1]
      const text = m[2].replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x?[0-9a-f]+;/gi, ' ').replace(/\s+/g, ' ').trim()
      return label ? `${label}: ${text}` : text
    })
    out[pmid] = parts.join(' ').slice(0, 3500)
  }
  return out
}
type Summary = { uid: string; title: string; fulljournalname?: string; source?: string; pubdate?: string; pubtype?: string[] }
export function summariesFromJson(json: { result?: Record<string, unknown> }) {
  const r = json?.result || {}
  const uids = (r.uids as string[]) || []
  return uids.map((u) => r[u] as Summary).filter((s) => s && s.uid && s.title)
}

// ---------- Ranking 369 (SQL 76): pesquisa na web ----------
export const RANKING_MUSCLES: Record<string, string> = { peitoral: 'peitoral', dorsal: 'costas (grande dorsal)', trapezio: 'trapézio', deltoide_anterior: 'ombro, parte da frente (deltoide anterior)',
  deltoide_lateral: 'ombro, parte lateral (deltoide lateral)', deltoide_posterior: 'ombro, parte de trás (deltoide posterior)', biceps: 'bíceps', triceps: 'tríceps', antebraco: 'antebraço',
  abdomen: 'abdômen (reto abdominal)', obliquos: 'oblíquos', lombar: 'lombar (eretores da coluna)', gluteo_maximo: 'glúteo máximo', gluteo_medio: 'glúteo médio', quadriceps: 'quadríceps',
  posteriores: 'posteriores de coxa', panturrilha: 'panturrilha' }
type RankSource = { title: string; ref: string; url: string }
export type RankingOut = { name: string; aliases: string[]; science_score: number | null; sources: RankSource[]; web_score: number | null; web_sources: RankSource[];
  evidence: string; why: string; tip: string; mistake: string; from_platform: boolean }
const RANKING_SYSTEM = `Você pesquisa para o "Ranking 369 de exercícios", usado por profissionais de educação física no Brasil e pela assistente Ísis.
Para o músculo pedido, use a busca na web e avalie os exercícios por DUAS fontes separadas:
1. Pesquisa científica: estudos (PubMed, revistas científicas, revisões sistemáticas) sobre ativação, hipertrofia ou força desse músculo. Dê "science_score" de 0 a 100 e "sources" (até 3) com título do estudo, referência curta (autor, revista, ano) e link. Sem estudo encontrado: science_score null e sources [].
2. Profissionais da web: o quanto profissionais reconhecidos (treinadores com formação, fisioterapeutas, divulgadores de ciência do esporte, entidades como ACSM, NSCA, CONFEF) recomendam o exercício para esse músculo. Dê "web_score" de 0 a 100 e "web_sources" (até 3) com título da página, nome do site ou autor e link.
Avalie os exercícios que já estão no ranking (use o nome EXATAMENTE como veio). Avalie também as sugestões dos profissionais da plataforma que trabalham bem esse músculo ("from_platform": true) e, se valer, inclua até 2 exercícios novos muito recomendados. Para cada um, dê "aliases": até 4 outros nomes comuns no Brasil (ex.: "Supino reto", "Supino com barra").
Para exercícios que NÃO estão no ranking, escreva em português do Brasil, simples: "why" (por que essa nota, até 300 letras), "tip" (o ajuste que faz diferença, até 200), "mistake" (o erro a evitar, até 200) e "evidence" ("forte", "moderada", "limitada" ou "pratica"). Para os que já estão, deixe esses textos vazios.
Regras: use SOMENTE links que apareceram na sua busca; nunca invente estudo, autor ou link. Seja criterioso: nota alta só com boa evidência ou recomendação ampla. Não cite marcas nem nomes de pessoas físicas fora das referências.
Responda no final APENAS com um JSON: {"items":[{"name":"","aliases":[],"science_score":null,"sources":[],"web_score":null,"web_sources":[],"evidence":"","why":"","tip":"","mistake":"","from_platform":false}]}`

export function rankingPrompt(muscle: string, items: { name: string; hidden?: boolean }[], suggestions: { name: string; pros: number }[]) {
  const listed = items.filter((i) => !i.hidden).map((i) => `- ${i.name}`).join('\n') || '(nenhum ainda)'
  const sug = suggestions.slice(0, 15).map((s) => `- ${s.name} (${s.pros} profissionais)`).join('\n') || '(nenhuma)'
  return `Músculo: ${RANKING_MUSCLES[muscle] || muscle}\n\nJá no ranking:\n${listed}\n\nMais prescritos pelos profissionais da plataforma e ainda fora do ranking (avalie só os que trabalham bem este músculo):\n${sug}`
}
// Pega o último objeto JSON do texto (a busca pode deixar texto antes).
export function parseRankingJson(text: string): unknown[] {
  const end = text.lastIndexOf('}')
  for (let start = text.lastIndexOf('{"items"', end); start >= 0; start = text.lastIndexOf('{"items"', start - 1)) {
    try { const v = JSON.parse(text.slice(start, end + 1)); if (Array.isArray(v?.items)) return v.items } catch { /* tenta o anterior */ }
  }
  try { const v = JSON.parse(text.slice(text.indexOf('{'), end + 1)); return Array.isArray(v?.items) ? v.items : [] } catch { return [] }
}
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const score = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100 ? Math.round(v) : null)
function cleanSources(v: unknown): RankSource[] {
  if (!Array.isArray(v)) return []
  return v.flatMap((s) => {
    const o = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>
    const url = str(o.url, 500), title = str(o.title, 250)
    return /^https:\/\/[^\s]+$/.test(url) && title.length >= 3 ? [{ title, ref: str(o.ref, 150), url }] : []
  }).slice(0, 3)
}
export function cleanRankingItems(raw: unknown[]): RankingOut[] {
  return raw.flatMap((x) => {
    const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
    const name = str(o.name, 80)
    if (name.length < 3) return []
    const sources = cleanSources(o.sources), web_sources = cleanSources(o.web_sources)
    const science_score = sources.length ? score(o.science_score) : null, web_score = score(o.web_score)
    if (science_score === null && web_score === null) return []
    return [{ name, aliases: (Array.isArray(o.aliases) ? o.aliases : []).map((a) => str(a, 80)).filter((a) => a.length >= 3).slice(0, 4), science_score, sources, web_score, web_sources,
      evidence: ['forte', 'moderada', 'limitada', 'pratica'].includes(String(o.evidence)) ? String(o.evidence) : '', why: str(o.why, 500), tip: str(o.tip, 300), mistake: str(o.mistake, 300),
      from_platform: o.from_platform === true }]
  }).slice(0, 20)
}

const SYSTEM = `Você escreve o "Radar 369" para profissionais de saúde e bem-estar (educação física, nutrição, fisioterapia, psicologia, artes marciais) no Brasil.
Para cada estudo recebido (título e resumo originais do PubMed), escreva em português do Brasil, claro e sem exagero:
- title_pt: título traduzido e curto (até 140 caracteres).
- summary_pt: o que o estudo fez e encontrou, em 2 a 4 frases (até 600 caracteres), com números quando o resumo trouxer. Diga o tipo de participante.
- practice_pt: como isso pode ajudar o profissional na prática, com cautela (até 300 caracteres). Se o estudo for pequeno, preliminar ou em população muito específica, diga isso.
- content_idea_pt: uma ideia curta de post ou vídeo educativo para os alunos (até 200 caracteres).
- relevant: false se o estudo não tem utilidade prática para esses profissionais (ex.: só laboratório/animais, tema muito distante).
Regras: use SOMENTE o que está no título e no resumo; não invente números, autores, links nem conclusões; não prometa resultados; não recomende remédios.`
const schema = {
  type: 'object', additionalProperties: false, required: ['items'],
  properties: { items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['pmid', 'relevant', 'title_pt', 'summary_pt', 'practice_pt', 'content_idea_pt'],
    properties: { pmid: { type: 'string' }, relevant: { type: 'boolean' }, title_pt: { type: 'string' }, summary_pt: { type: 'string' }, practice_pt: { type: 'string' }, content_idea_pt: { type: 'string' } } } } },
}

async function getJson(url: string) { const r = await fetch(url); if (!r.ok) throw new Error(`PubMed ${r.status}`); return await r.json() }
async function getText(url: string) { const r = await fetch(url); if (!r.ok) throw new Error(`PubMed ${r.status}`); return await r.text() }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function cors(origin: string | null) {
  const allowed = origin && ORIGINS.includes(origin) ? origin : ORIGINS[0]
  return { 'Access-Control-Allow-Origin': allowed, 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-token', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin', 'Content-Type': 'application/json' }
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
  if (!allowed) {
    const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
    if (jwt) {
      const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
      const { data } = await user.auth.getUser(jwt)
      if (data.user) { const { data: isAdmin } = await db.rpc('radar_worker_is_admin', { p_user: data.user.id }); allowed = isAdmin === true }
    }
  }
  if (!allowed) return json(401, { message: 'Não autorizado.' })
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  if (!apiKey) return json(503, { message: 'A IA ainda não foi configurada.' })
  const body = (await req.json().catch(() => ({}))) as { modo?: string; musculo?: string }
  const ai = new Anthropic({ apiKey, timeout: body.modo === 'ranking' ? 140_000 : 90_000, maxRetries: body.modo === 'ranking' ? 0 : 1 })

  // Modo ranking: 1 músculo por chamada (a busca na web demora).
  if (body.modo === 'ranking') {
    const muscle = typeof body.musculo === 'string' && body.musculo in RANKING_MUSCLES ? body.musculo : null
    const { data: next, error: nextErr } = await db.rpc('ranking_worker_next', { p_muscle: muscle, p_limit: 1 })
    if (nextErr) return json(503, { message: 'Aplique o SQL 76 no Supabase antes de pesquisar o ranking.' })
    const plan = (next || {}) as { muscles?: { muscle: string; items: { name: string; hidden?: boolean }[] }[]; suggestions?: { name: string; pros: number }[] }
    const ranking: Record<string, number | string> = {}
    // Busca com filtro dinâmico nos modelos que têm; no Haiku, a busca simples.
    const search = MODEL === 'claude-haiku-5-5' ? { type: 'web_search_20250305' as const, name: 'web_search' as const, max_uses: 6 } : { type: 'web_search_20260209' as const, name: 'web_search' as const, max_uses: 6 }
    for (const m of plan.muscles || []) {
      try {
        const messages: { role: 'user' | 'assistant'; content: unknown }[] = [{ role: 'user', content: rankingPrompt(m.muscle, m.items || [], plan.suggestions || []) }]
        let text = ''
        const t0 = Date.now()
        for (let turn = 0; turn < 3; turn++) {
          // deno-lint-ignore no-explicit-any
          const msg: any = await ai.beta.messages.create({ model: MODEL, max_tokens: 12000, system: RANKING_SYSTEM, tools: [search], messages } as any)
          text = (msg.content as { type: string; text?: string }[]).flatMap((b) => (b.type === 'text' && b.text ? [b.text] : [])).join('')
          // Pausa da busca: continua, mas sem passar do tempo da função.
          if (msg.stop_reason !== 'pause_turn' || Date.now() - t0 > 80_000) break
          messages.push({ role: 'assistant', content: msg.content })
        }
        const items = cleanRankingItems(parseRankingJson(text))
        const { data: saved, error } = await db.rpc('ranking_worker_save', { p_muscle: m.muscle, p_items: items })
        if (error) throw new Error(error.message)
        ranking[m.muscle] = typeof saved === 'number' ? saved : 0
      } catch (err) {
        console.error('ranking', m.muscle, err instanceof Error ? err.message : String(err))
        ranking[m.muscle] = 'erro'
      }
    }
    return json(200, { ranking })
  }

  const report: Record<string, number | string> = {}
  for (const [specialty, s] of Object.entries(SEARCHES)) {
    try {
      const { data: knownRows } = await db.rpc('radar_worker_known', { p_specialty: specialty })
      const known = new Set(((knownRows || []) as { pmid: string }[]).map((k) => k.pmid))
      const term = s.strict ? `${s.term} AND ${QUALITY} AND hasabstract` : `${s.term} AND hasabstract`
      const search = await getJson(`${EUTILS}/esearch.fcgi?db=pubmed&retmode=json&sort=relevance&retmax=15&datetype=pdat&reldate=${s.days}&tool=369wellness&term=${encodeURIComponent(term)}`)
      const ids = ((search?.esearchresult?.idlist || []) as string[]).filter((id) => !known.has(id)).slice(0, 6)
      if (!ids.length) { report[specialty] = 0; continue }
      await sleep(400)
      const summaries = summariesFromJson(await getJson(`${EUTILS}/esummary.fcgi?db=pubmed&retmode=json&tool=369wellness&id=${ids.join(',')}`))
      await sleep(400)
      const abstracts = abstractsFromXml(await getText(`${EUTILS}/efetch.fcgi?db=pubmed&rettype=abstract&retmode=xml&tool=369wellness&id=${ids.join(',')}`))
      const candidates = summaries.filter((x) => (abstracts[x.uid] || '').length > 200)
      if (!candidates.length) { report[specialty] = 0; continue }
      const prompt = candidates.map((x) => `PMID: ${x.uid}\nTítulo: ${x.title}\nResumo: ${abstracts[x.uid]}`).join('\n\n---\n\n')
      const fallback = MODEL === 'claude-haiku-5-5' ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
      const msg = await ai.beta.messages.create({ model: MODEL, max_tokens: 8000, ...fallback, system: SYSTEM,
        output_config: { effort: 'low', format: { type: 'json_schema', schema } },
        messages: [{ role: 'user', content: `Especialidade: ${specialty}\n\n${prompt}` }] })
      const out = JSON.parse(msg.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')) as { items: { pmid: string; relevant: boolean; title_pt: string; summary_pt: string; practice_pt: string; content_idea_pt: string }[] }
      const rows = out.items.filter((i) => i.relevant && candidates.some((c) => c.uid === i.pmid)).slice(0, PER_SPECIALTY).map((i) => {
        const c = candidates.find((x) => x.uid === i.pmid)!
        const year = Number((c.pubdate || '').slice(0, 4))
        return { specialty, pmid: c.uid, title_original: c.title.slice(0, 600), title_pt: i.title_pt.slice(0, 300), journal: (c.fulljournalname || c.source || '').slice(0, 300),
          pub_year: Number.isFinite(year) && year > 1990 ? String(year) : '', evidence: evidenceFrom(c.pubtype || []), summary_pt: i.summary_pt.slice(0, 900),
          practice_pt: i.practice_pt.slice(0, 500), content_idea_pt: i.content_idea_pt.slice(0, 300) }
      })
      const { data: saved } = await db.rpc('radar_worker_save', { p_items: rows })
      report[specialty] = typeof saved === 'number' ? saved : 0
      await sleep(400)
    } catch (err) {
      console.error('radar', specialty, err instanceof Error ? err.message : String(err))
      report[specialty] = 'erro'
    }
  }
  return json(200, { novos: report })
})
