// 369 WELLNESS · Edge Function "pagamentos": sinal dos agendamentos pago online, direto na conta do parceiro.
// Rotas (publique com o nome "pagamentos", minúsculo, e DESLIGUE "Verify JWT": a função confere quem chama):
//   POST /pagamentos            { acao: "conectar" }                  → parceiro logado recebe o link de autorização
//   POST /pagamentos            { acao: "pagar", appointment_id }     → aluno logado recebe o link de pagamento
//   GET  /pagamentos/oauth?code=&state=                               → volta da autorização do provedor
//   POST /pagamentos/webhook?pro=<id>                                 → aviso do provedor; a função CONFERE o pagamento
//                                                                       direto na API do provedor antes de confirmar
// Provedor atual: Mercado Pago (marketplace com OAuth: o dinheiro cai na conta do parceiro; a comissão da 369, se houver,
// vai como marketplace_fee). Para trocar pelo Asaas, implemente a mesma interface "Provider" abaixo; o resto não muda.
// Segredos (Edge Functions › Secrets): MP_CLIENT_ID, MP_CLIENT_SECRET (da sua aplicação no Mercado Pago Developers).
// Opcionais: MP_WEBHOOK_SECRET (assinatura dos avisos), APP_URL (padrão https://369wellness.app/acesso).
import { createClient } from 'npm:@supabase/supabase-js@2.117.2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const APP_URL = Deno.env.get('APP_URL') || 'https://369wellness.app/acesso'
const FN_URL = `${SUPABASE_URL}/functions/v1/pagamentos`
const ORIGINS = (Deno.env.get('ROUTINE_ALLOWED_ORIGINS') || 'https://369wellness.app,https://www.369wellness.app,https://369wellness.ademariom07.workers.dev').split(',').map((v) => v.trim()).filter(Boolean)
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Tokens = { access_token: string; refresh_token: string | null; expires_in: number; account_id: string }
type CheckoutInput = { appointment_id: string; title: string; description: string; amount_cents: number; fee_cents: number; payer_email: string | null; pro_id: string }
type PaymentInfo = { id: string; status: 'pago' | 'pendente' | 'recusado' | 'cancelado' | 'estornado'; amount_cents: number; appointment_id: string | null }
interface Provider {
  name: 'mercadopago' | 'asaas'
  authUrl(state: string): string
  exchange(code: string): Promise<Tokens>
  refresh(refreshToken: string): Promise<Tokens>
  createCheckout(token: string, input: CheckoutInput): Promise<{ id: string; url: string }>
  getPayment(token: string, id: string): Promise<PaymentInfo>
}

// ---------- Mercado Pago ----------
const MP_API = 'https://api.mercadopago.com'
export function mpStatus(s: string): PaymentInfo['status'] {
  if (s === 'approved' || s === 'authorized') return 'pago'
  if (s === 'rejected') return 'recusado'
  if (s === 'cancelled') return 'cancelado'
  if (s === 'refunded' || s === 'charged_back') return 'estornado'
  return 'pendente' // pending, in_process, in_mediation
}
const mercadopago: Provider = {
  name: 'mercadopago',
  authUrl(state) {
    const q = new URLSearchParams({ client_id: Deno.env.get('MP_CLIENT_ID') || '', response_type: 'code', platform_id: 'mp', state, redirect_uri: `${FN_URL}/oauth` })
    return `https://auth.mercadopago.com.br/authorization?${q}`
  },
  async exchange(code) { return await mpToken({ grant_type: 'authorization_code', code, redirect_uri: `${FN_URL}/oauth` }) },
  async refresh(refreshToken) { return await mpToken({ grant_type: 'refresh_token', refresh_token: refreshToken }) },
  async createCheckout(token, i) {
    const now = new Date(), until = new Date(now.getTime() + 30 * 60000)
    const body = {
      items: [{ id: i.appointment_id, title: i.title.slice(0, 120), description: i.description.slice(0, 250), quantity: 1, unit_price: i.amount_cents / 100, currency_id: 'BRL' }],
      payer: i.payer_email ? { email: i.payer_email } : undefined,
      external_reference: i.appointment_id,
      notification_url: `${FN_URL}/webhook?pro=${i.pro_id}`,
      back_urls: { success: `${APP_URL}?pagamento=ok#agenda`, pending: `${APP_URL}?pagamento=pendente#agenda`, failure: `${APP_URL}?pagamento=erro#agenda` },
      auto_return: 'approved',
      marketplace_fee: i.fee_cents > 0 ? i.fee_cents / 100 : undefined,
      expires: true, expiration_date_from: now.toISOString(), expiration_date_to: until.toISOString(),
      statement_descriptor: '369WELLNESS',
    }
    const r = await fetch(`${MP_API}/checkout/preferences`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-Idempotency-Key': crypto.randomUUID() }, body: JSON.stringify(body) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.init_point) throw new Error(`Mercado Pago recusou a cobrança (${r.status}).`)
    return { id: String(j.id), url: String(j.init_point) }
  },
  async getPayment(token, id) {
    const r = await fetch(`${MP_API}/v1/payments/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${token}` } })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(`Pagamento não encontrado (${r.status}).`)
    return { id: String(j.id), status: mpStatus(String(j.status)), amount_cents: Math.round(Number(j.transaction_amount || 0) * 100), appointment_id: uuid.test(String(j.external_reference)) ? String(j.external_reference) : null }
  },
}
async function mpToken(extra: Record<string, string>): Promise<Tokens> {
  const r = await fetch(`${MP_API}/oauth/token`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: Deno.env.get('MP_CLIENT_ID'), client_secret: Deno.env.get('MP_CLIENT_SECRET'), ...extra }) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || !j.access_token) throw new Error(`Autorização recusada pelo Mercado Pago (${r.status}).`)
  return { access_token: String(j.access_token), refresh_token: j.refresh_token ? String(j.refresh_token) : null, expires_in: Number(j.expires_in) || 0, account_id: String(j.user_id ?? '') }
}

// ---------- Asaas (próxima etapa: mesma interface) ----------
const asaas: Provider = {
  name: 'asaas',
  authUrl() { throw new Error('Asaas ainda não está disponível.') },
  exchange() { throw new Error('Asaas ainda não está disponível.') },
  refresh() { throw new Error('Asaas ainda não está disponível.') },
  createCheckout() { throw new Error('Asaas ainda não está disponível.') },
  getPayment() { throw new Error('Asaas ainda não está disponível.') },
}
const PROVIDERS: Record<string, Provider> = { mercadopago, asaas }
const DEFAULT_PROVIDER = 'mercadopago'

// Assinatura do aviso do Mercado Pago (x-signature: "ts=...,v1=..."; HMAC-SHA256 de "id:<data.id>;request-id:<x-request-id>;ts:<ts>;").
export async function validMpSignature(secret: string, header: string | null, requestId: string | null, dataId: string) {
  if (!header) return false
  const parts = Object.fromEntries(header.split(',').map((p) => p.trim().split('=').map((x) => x.trim())))
  if (!parts.ts || !parts.v1) return false
  const manifest = `id:${dataId.toLowerCase()};request-id:${requestId ?? ''};ts:${parts.ts};`
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(manifest)))
  return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('') === parts.v1
}

function cors(origin: string | null) {
  const allowed = origin && ORIGINS.includes(origin) ? origin : ORIGINS[0]
  return { 'Access-Control-Allow-Origin': allowed, 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin', 'Content-Type': 'application/json' }
}

Deno.serve(async (req) => {
  const url = new URL(req.url)
  const db = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
  const redirect = (status: 'ok' | 'erro') => new Response(null, { status: 302, headers: { Location: `${APP_URL}?mp=${status}#agenda` } })

  // Token válido do parceiro (renova quando falta menos de 7 dias).
  async function tokenOf(pro: string) {
    const { data } = await db.rpc('pay_worker_secret', { p_pro: pro })
    const s = Array.isArray(data) ? data[0] : null
    if (!s) return null
    const p = PROVIDERS[s.provider]
    if (s.refresh_token && s.expires_at && Date.parse(s.expires_at) - Date.now() < 7 * 86400000) {
      try { const t = await p.refresh(s.refresh_token); await db.rpc('pay_worker_save_account', { p_pro: pro, p_provider: p.name, p_account: t.account_id || 'conta', p_access: t.access_token, p_refresh: t.refresh_token, p_expires_in: t.expires_in }); return { provider: p, token: t.access_token } }
      catch (err) { console.error('pagamentos refresh', (err as Error).message) }
    }
    return { provider: p, token: s.access_token as string }
  }

  // Volta da autorização do provedor (o navegador do parceiro chega aqui).
  if (req.method === 'GET' && url.pathname.endsWith('/oauth')) {
    const code = url.searchParams.get('code'), state = url.searchParams.get('state')
    if (!code || !state) return redirect('erro')
    const { data } = await db.rpc('pay_worker_take_state', { p_state: state })
    const row = Array.isArray(data) ? data[0] : null
    if (!row) return redirect('erro')
    try {
      const p = PROVIDERS[row.provider], t = await p.exchange(code)
      await db.rpc('pay_worker_save_account', { p_pro: row.professional_id, p_provider: p.name, p_account: t.account_id || 'conta', p_access: t.access_token, p_refresh: t.refresh_token, p_expires_in: t.expires_in })
      return redirect('ok')
    } catch (err) { console.error('pagamentos oauth', (err as Error).message); return redirect('erro') }
  }

  // Aviso do provedor: sempre responde 200 (para não repetir à toa) e confirma só o que conferir na API.
  if (req.method === 'POST' && url.pathname.endsWith('/webhook')) {
    const pro = url.searchParams.get('pro') || ''
    let body: Record<string, unknown> = {}
    try { body = await req.json() } catch { /* aviso sem corpo */ }
    const type = String(body.type ?? url.searchParams.get('type') ?? url.searchParams.get('topic') ?? '')
    const dataId = String((body.data as { id?: unknown } | undefined)?.id ?? url.searchParams.get('data.id') ?? url.searchParams.get('id') ?? '')
    if (!uuid.test(pro) || !dataId || (type && type !== 'payment')) return new Response('ok')
    const secret = Deno.env.get('MP_WEBHOOK_SECRET')
    if (secret && !(await validMpSignature(secret, req.headers.get('x-signature'), req.headers.get('x-request-id'), dataId))) return new Response('assinatura inválida', { status: 401 })
    try {
      const t = await tokenOf(pro)
      if (!t) return new Response('ok')
      const pay = await t.provider.getPayment(t.token, dataId)
      if (pay.appointment_id) await db.rpc('pay_worker_result', { p_appointment: pay.appointment_id, p_provider: t.provider.name, p_payment_id: pay.id, p_status: pay.status, p_amount_cents: pay.amount_cents })
    } catch (err) { console.error('pagamentos webhook', (err as Error).message) }
    return new Response('ok')
  }

  // Chamadas do app (pessoa logada).
  const headers = cors(req.headers.get('Origin'))
  const json = (status: number, b: unknown) => new Response(JSON.stringify(b), { status, headers })
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (req.method !== 'POST') return json(405, { message: 'Método não permitido.' })
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
  const user = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: auth } = jwt ? await user.auth.getUser(jwt) : { data: { user: null } }
  if (!auth.user || auth.user.is_anonymous) return json(401, { message: 'Entre na sua conta.' })
  let body: { acao?: string; appointment_id?: string } = {}
  try { body = await req.json() } catch { return json(400, { message: 'Pedido inválido.' }) }

  if (body.acao === 'conectar') {
    if (!Deno.env.get('MP_CLIENT_ID') || !Deno.env.get('MP_CLIENT_SECRET')) return json(503, { message: 'O recebimento online ainda não foi configurado pela 369.' })
    const { data: state } = await db.rpc('pay_worker_new_state', { p_user: auth.user.id, p_provider: DEFAULT_PROVIDER })
    if (!state) return json(403, { message: 'Disponível para parceiros aprovados.' })
    return json(200, { url: PROVIDERS[DEFAULT_PROVIDER].authUrl(String(state)) })
  }

  if (body.acao === 'pagar') {
    if (!uuid.test(String(body.appointment_id))) return json(400, { message: 'Agendamento inválido.' })
    const { data } = await db.rpc('pay_worker_checkout_info', { p_appointment: body.appointment_id, p_student: auth.user.id })
    const info = Array.isArray(data) ? data[0] : null
    if (!info) return json(409, { message: 'Este agendamento não tem sinal a pagar.' })
    if (!info.provider) return json(409, { message: 'Este profissional ainda não recebe online. Combine o sinal pelo chat.' })
    const t = await tokenOf(info.professional_id)
    if (!t) return json(409, { message: 'Este profissional ainda não recebe online. Combine o sinal pelo chat.' })
    try {
      const when = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(info.starts_at))
      const c = await t.provider.createCheckout(t.token, { appointment_id: body.appointment_id!, title: `Sinal — ${info.service_name}`, description: `${info.service_name} com ${info.professional_name || 'profissional'} em ${when} (369 WELLNESS)`,
        amount_cents: info.deposit_cents, fee_cents: Math.min(info.fee_cents, info.deposit_cents - 1), payer_email: info.student_email, pro_id: info.professional_id })
      await db.rpc('pay_worker_save_checkout', { p_appointment: body.appointment_id, p_provider: t.provider.name, p_amount: info.deposit_cents, p_fee: info.fee_cents, p_checkout_id: c.id, p_url: c.url })
      return json(200, { url: c.url })
    } catch (err) {
      console.error('pagamentos checkout', (err as Error).message)
      return json(502, { message: 'Não foi possível abrir o pagamento agora. Tente de novo em alguns minutos.' })
    }
  }
  return json(400, { message: 'Ação inválida.' })
})
