// 369 WELLNESS · Edge Function "pagamentos": sinal dos agendamentos pago online, direto na conta do parceiro.
// Rotas (publique com o nome "pagamentos", minúsculo, e DESLIGUE "Verify JWT": a função confere quem chama):
//   POST /pagamentos            { acao: "conectar" }                  → parceiro logado recebe o link de autorização
//   POST /pagamentos            { acao: "pagar", appointment_id }     → aluno logado recebe o link de pagamento
//   GET  /pagamentos/oauth?code=&state=                               → volta da autorização do provedor
//   POST /pagamentos            { acao: "assinar", tier, period }     → plano da 369 (mensal/anual), pago à 369
//   POST /pagamentos            { acao: "creditos", quantidade }      → usos extras de IA, pagos à 369
//   POST /pagamentos            { acao: "reservar", appointment_id }  → sinal (parceiro sem Mercado Pago) ou reserva de R$ 1, pagos à 369
//   POST /pagamentos            { acao: "mensalidade", charge_id }   → aluno paga a mensalidade da consultoria (direto ao parceiro)
//   POST /pagamentos            { acao: "conferir", payment_id, appointment_id | charge_id | plano: true } → confere na volta do pagamento
//                               (reserva do aviso automático: se o aviso falhar, o pagamento confirma quando a pessoa volta ao app)
//   POST /pagamentos/webhook?pro=<id>                                 → aviso do provedor; a função CONFERE o pagamento
//                                                                       direto na API do provedor antes de confirmar
//   POST /pagamentos/webhook?plat=1                                   → aviso de pagamento de plano ou créditos (conta da 369)
// Provedor atual: Mercado Pago (marketplace com OAuth: o dinheiro cai na conta do parceiro; a comissão da 369, se houver,
// vai como marketplace_fee). Para trocar pelo Asaas, implemente a mesma interface "Provider" abaixo; o resto não muda.
// Segredos (Edge Functions › Secrets): MP_CLIENT_ID, MP_CLIENT_SECRET (da sua aplicação no Mercado Pago Developers).
// Opcionais: MP_WEBHOOK_SECRET (assinatura dos avisos), APP_URL (padrão https://369wellness.app/acesso),
// MP_PLATFORM_ACCESS_TOKEN (Access Token de produção da conta da 369; sem ele, a função usa o token da própria aplicação,
// obtido com MP_CLIENT_ID e MP_CLIENT_SECRET).
import { createClient } from 'npm:@supabase/supabase-js@2.117.2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const APP_URL = Deno.env.get('APP_URL') || 'https://369wellness.app/acesso'
const FN_URL = `${SUPABASE_URL}/functions/v1/pagamentos`
const ORIGINS = (Deno.env.get('ROUTINE_ALLOWED_ORIGINS') || 'https://369wellness.app,https://www.369wellness.app,https://369wellness.ademariom07.workers.dev').split(',').map((v) => v.trim()).filter(Boolean)
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Tokens = { access_token: string; refresh_token: string | null; expires_in: number; account_id: string }
type CheckoutInput = { appointment_id: string; title: string; description: string; amount_cents: number; fee_cents: number; payer_email: string | null; pro_id: string; reference?: string; back?: string }
type PaymentInfo = { id: string; status: 'pago' | 'pendente' | 'recusado' | 'cancelado' | 'estornado'; amount_cents: number; appointment_id: string | null; reference: string }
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
      external_reference: i.reference || i.appointment_id,
      notification_url: `${FN_URL}/webhook?pro=${i.pro_id}`,
      back_urls: { success: `${APP_URL}?pagamento=ok#${i.back || 'agenda'}`, pending: `${APP_URL}?pagamento=pendente#${i.back || 'agenda'}`, failure: `${APP_URL}?pagamento=erro#${i.back || 'agenda'}` },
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
    return { id: String(j.id), status: mpStatus(String(j.status)), amount_cents: Math.round(Number(j.transaction_amount || 0) * 100), appointment_id: uuid.test(String(j.external_reference)) ? String(j.external_reference) : null, reference: String(j.external_reference ?? '') }
  },
}
async function mpToken(extra: Record<string, string>): Promise<Tokens> {
  const r = await fetch(`${MP_API}/oauth/token`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: Deno.env.get('MP_CLIENT_ID'), client_secret: Deno.env.get('MP_CLIENT_SECRET'), ...extra }) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || !j.access_token) throw new Error(`Autorização recusada pelo Mercado Pago (${r.status}).`)
  return { access_token: String(j.access_token), refresh_token: j.refresh_token ? String(j.refresh_token) : null, expires_in: Number(j.expires_in) || 0, account_id: String(j.user_id ?? '') }
}

// Conta da 369 (planos e créditos): token próprio ou o da aplicação (client_credentials), guardado por 1 hora.
let platformCache: { token: string; until: number } | null = null
async function platformToken() {
  const fixed = Deno.env.get('MP_PLATFORM_ACCESS_TOKEN')
  if (fixed) return fixed
  if (platformCache && platformCache.until > Date.now()) return platformCache.token
  const t = await mpToken({ grant_type: 'client_credentials' })
  platformCache = { token: t.access_token, until: Date.now() + 3600000 }
  return t.access_token
}
async function platformCheckout(token: string, i: { order_id: string; title: string; amount_cents: number; payer_email: string | null; back?: 'plano' | 'agenda' }) {
  const back = i.back === 'agenda' ? (k: string) => `${APP_URL}?pagamento=${k}#agenda` : (k: string) => `${APP_URL}?plano=${k}#plano`
  const body = {
    items: [{ id: i.order_id, title: i.title.slice(0, 120), quantity: 1, unit_price: i.amount_cents / 100, currency_id: 'BRL' }],
    payer: i.payer_email ? { email: i.payer_email } : undefined,
    external_reference: `ord:${i.order_id}`,
    notification_url: `${FN_URL}/webhook?plat=1`,
    back_urls: { success: back('ok'), pending: back('pendente'), failure: back('erro') },
    auto_return: 'approved',
    statement_descriptor: '369WELLNESS',
  }
  const r = await fetch(`${MP_API}/checkout/preferences`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-Idempotency-Key': crypto.randomUUID() }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || !j.init_point) throw new Error(`Mercado Pago recusou a cobrança (${r.status}).`)
  return { id: String(j.id), url: String(j.init_point) }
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
    const pro = url.searchParams.get('pro') || '', plat = url.searchParams.get('plat') === '1'
    let body: Record<string, unknown> = {}
    try { body = await req.json() } catch { /* aviso sem corpo */ }
    const type = String(body.type ?? url.searchParams.get('type') ?? url.searchParams.get('topic') ?? '')
    const dataId = String((body.data as { id?: unknown } | undefined)?.id ?? url.searchParams.get('data.id') ?? url.searchParams.get('id') ?? '')
    if ((!plat && !uuid.test(pro)) || !dataId || (type && type !== 'payment')) return new Response('ok')
    // A assinatura só é registrada: o que vale é sempre a consulta ao Mercado Pago logo abaixo (um aviso falso não confirma nada).
    // Assim, um segredo errado ou um aviso sem assinatura não deixa um pagamento real sem confirmação.
    const secret = Deno.env.get('MP_WEBHOOK_SECRET')
    if (secret && !(await validMpSignature(secret, req.headers.get('x-signature'), req.headers.get('x-request-id'), dataId))) console.warn('pagamentos webhook: assinatura não conferiu', plat ? '369' : 'parceiro', dataId)
    if (plat) {
      try {
        const pay = await mercadopago.getPayment(await platformToken(), dataId)
        const ref = pay.reference.startsWith('ord:') ? pay.reference.slice(4) : ''
        if (uuid.test(ref)) await db.rpc('plan_worker_result', { p_order: ref, p_provider: 'mercadopago', p_payment_id: pay.id, p_status: pay.status, p_amount_cents: pay.amount_cents })
      } catch (err) { console.error('pagamentos webhook 369', (err as Error).message) }
      return new Response('ok')
    }
    try {
      const t = await tokenOf(pro)
      if (!t) return new Response('ok')
      const pay = await t.provider.getPayment(t.token, dataId)
      const mens = pay.reference.startsWith('mens:') ? pay.reference.slice(5) : ''
      if (uuid.test(mens)) await db.rpc('fee_worker_result', { p_charge: mens, p_payment_id: pay.id, p_status: pay.status, p_amount_cents: pay.amount_cents, p_pro: pro })
      else if (pay.appointment_id) await db.rpc('pay_worker_result', { p_appointment: pay.appointment_id, p_provider: t.provider.name, p_payment_id: pay.id, p_status: pay.status, p_amount_cents: pay.amount_cents, p_pro: pro })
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
  let body: { acao?: string; appointment_id?: string; charge_id?: string; tipo?: string; tier?: string; period?: string; quantidade?: number; payment_id?: string; plano?: boolean } = {}
  try { body = await req.json() } catch { return json(400, { message: 'Pedido inválido.' }) }

  if (body.acao === 'conectar') {
    if (!Deno.env.get('MP_CLIENT_ID') || !Deno.env.get('MP_CLIENT_SECRET')) return json(503, { message: 'O recebimento online ainda não foi configurado pela 369.' })
    const { data: state } = await db.rpc('pay_worker_new_state', { p_user: auth.user.id, p_provider: DEFAULT_PROVIDER })
    if (!state) return json(403, { message: 'Disponível para parceiros aprovados.' })
    return json(200, { url: PROVIDERS[DEFAULT_PROVIDER].authUrl(String(state)) })
  }

  // Aluno paga o sinal (tipo "sinal", padrão) ou a aula inteira / o que falta (tipo "aula"). A taxa da 369 sai no split.
  if (body.acao === 'pagar') {
    if (!uuid.test(String(body.appointment_id))) return json(400, { message: 'Agendamento inválido.' })
    const full = body.tipo === 'aula'
    const { data } = full
      ? await db.rpc('pay_worker_full_info', { p_appointment: body.appointment_id, p_student: auth.user.id })
      : await db.rpc('pay_worker_checkout_info', { p_appointment: body.appointment_id, p_student: auth.user.id })
    const info = Array.isArray(data) ? data[0] : null
    if (!info) return json(409, { message: full ? 'Esta aula não tem valor a pagar online.' : 'Este agendamento não tem sinal a pagar.' })
    if (!info.provider) return json(409, { message: 'Este profissional ainda não recebe online. Combine o pagamento pelo chat.' })
    const t = await tokenOf(info.professional_id)
    if (!t) return json(409, { message: 'Este profissional ainda não recebe online. Combine o pagamento pelo chat.' })
    const amount = Number(full ? info.amount_cents : info.deposit_cents)
    const fee = Math.max(0, Math.min(Number(info.fee_cents) || 0, amount - 1))
    try {
      const when = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(info.starts_at))
      const c = await t.provider.createCheckout(t.token, { appointment_id: body.appointment_id!, title: `${full ? 'Aula' : 'Sinal'} — ${info.service_name}`,
        description: `${info.service_name} com ${info.professional_name || 'profissional'} em ${when} (369 WELLNESS)`,
        amount_cents: amount, fee_cents: fee, payer_email: info.student_email, pro_id: info.professional_id })
      await db.rpc('pay_worker_save_checkout', { p_appointment: body.appointment_id, p_provider: t.provider.name, p_amount: amount, p_fee: fee, p_checkout_id: c.id, p_url: c.url, p_kind: full ? 'aula' : 'sinal' })
      return json(200, { url: c.url })
    } catch (err) {
      console.error('pagamentos checkout', (err as Error).message)
      return json(502, { message: 'Não foi possível abrir o pagamento agora. Tente de novo em alguns minutos.' })
    }
  }
  // Mensalidade da consultoria (SQL 74): paga direto ao parceiro; a tarifa da 369 sai no split, como no sinal.
  if (body.acao === 'mensalidade') {
    if (!uuid.test(String(body.charge_id))) return json(400, { message: 'Mensalidade inválida.' })
    const { data } = await db.rpc('fee_worker_checkout_info', { p_charge: body.charge_id, p_student: auth.user.id })
    const info = Array.isArray(data) ? data[0] : null
    if (!info) return json(409, { message: 'Esta mensalidade não está em aberto.' })
    const t = info.provider ? await tokenOf(info.professional_id) : null
    if (!t) return json(409, { message: 'Este profissional ainda não recebe pelo app. Combine o pagamento pelo chat.' })
    const amount = Number(info.amount_cents), fee = Math.max(0, Math.min(Number(info.fee_cents) || 0, amount - 1))
    const month = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${info.month}T12:00:00Z`))
    try {
      const c = await t.provider.createCheckout(t.token, { appointment_id: body.charge_id!, reference: `mens:${body.charge_id}`, back: 'inicio',
        title: `Mensalidade — ${info.professional_name || 'consultoria'}`, description: `Consultoria de ${month} com ${info.professional_name || 'profissional'} (369 WELLNESS)`,
        amount_cents: amount, fee_cents: fee, payer_email: info.student_email, pro_id: info.professional_id })
      await db.rpc('fee_worker_save_checkout', { p_charge: body.charge_id, p_fee: fee, p_checkout_id: c.id, p_url: c.url })
      return json(200, { url: c.url })
    } catch (err) {
      console.error('pagamentos mensalidade', (err as Error).message)
      return json(502, { message: 'Não foi possível abrir o pagamento agora. Tente de novo em alguns minutos.' })
    }
  }

  // Volta do pagamento: confere direto no Mercado Pago (o mesmo que o aviso automático faria).
  if (body.acao === 'conferir') {
    const pid = String(body.payment_id ?? '')
    if (!/^\d{1,20}$/.test(pid)) return json(400, { message: 'Pagamento inválido.' })
    try {
      if (body.plano) {
        const pay = await mercadopago.getPayment(await platformToken(), pid)
        const ref = pay.reference.startsWith('ord:') ? pay.reference.slice(4) : ''
        if (!uuid.test(ref)) return json(409, { message: 'Pagamento não reconhecido.' })
        const { data: o } = await db.from('platform_orders').select('user_id').eq('id', ref).maybeSingle()
        if (!o || o.user_id !== auth.user.id) return json(409, { message: 'Pagamento não reconhecido.' })
        await db.rpc('plan_worker_result', { p_order: ref, p_provider: 'mercadopago', p_payment_id: pay.id, p_status: pay.status, p_amount_cents: pay.amount_cents })
        return json(200, { status: pay.status })
      }
      if (uuid.test(String(body.charge_id))) {
        const { data: c } = await db.from('coaching_charges').select('professional_id, student_id').eq('id', body.charge_id!).maybeSingle()
        if (!c || c.student_id !== auth.user.id) return json(409, { message: 'Pagamento não reconhecido.' })
        const t = await tokenOf(c.professional_id)
        if (!t) return json(409, { message: 'Pagamento não reconhecido.' })
        const pay = await t.provider.getPayment(t.token, pid)
        if (pay.reference !== `mens:${body.charge_id}`) return json(409, { message: 'Pagamento não reconhecido.' })
        await db.rpc('fee_worker_result', { p_charge: body.charge_id, p_payment_id: pay.id, p_status: pay.status, p_amount_cents: pay.amount_cents, p_pro: c.professional_id })
        return json(200, { status: pay.status })
      }
      if (!uuid.test(String(body.appointment_id))) return json(400, { message: 'Agendamento inválido.' })
      const { data: a } = await db.from('appointments').select('professional_id, student_id').eq('id', body.appointment_id!).maybeSingle()
      if (!a || a.student_id !== auth.user.id) return json(409, { message: 'Pagamento não reconhecido.' })
      const t = await tokenOf(a.professional_id)
      if (!t) return json(409, { message: 'Pagamento não reconhecido.' })
      const pay = await t.provider.getPayment(t.token, pid)
      if (pay.appointment_id !== body.appointment_id) return json(409, { message: 'Pagamento não reconhecido.' })
      await db.rpc('pay_worker_result', { p_appointment: pay.appointment_id, p_provider: t.provider.name, p_payment_id: pay.id, p_status: pay.status, p_amount_cents: pay.amount_cents, p_pro: a.professional_id })
      return json(200, { status: pay.status })
    } catch (err) {
      console.error('pagamentos conferir', (err as Error).message)
      return json(502, { message: 'Não foi possível conferir agora. O aviso do Mercado Pago ainda pode confirmar sozinho.' })
    }
  }

  // Reserva do agendamento (R$ 1, faz parte do preço da aula): paga à 369, com Pix ou cartão.
  if (body.acao === 'reservar') {
    if (!uuid.test(String(body.appointment_id))) return json(400, { message: 'Agendamento inválido.' })
    if (!Deno.env.get('MP_PLATFORM_ACCESS_TOKEN') && (!Deno.env.get('MP_CLIENT_ID') || !Deno.env.get('MP_CLIENT_SECRET'))) return json(503, { message: 'Os pagamentos da 369 ainda não foram configurados.' })
    const { data } = await db.rpc('booking_worker_order', { p_appointment: body.appointment_id, p_student: auth.user.id })
    const order = Array.isArray(data) ? data[0] : null
    if (!order) return json(409, { message: 'Este agendamento não tem valor a pagar pelo app.' })
    try {
      const c = await platformCheckout(await platformToken(), { order_id: order.order_id, title: `${order.title} — 369 WELLNESS`, amount_cents: order.amount_cents, payer_email: order.payer_email, back: 'agenda' })
      await db.rpc('plan_worker_save_checkout', { p_order: order.order_id, p_checkout_id: c.id, p_url: c.url })
      return json(200, { url: c.url })
    } catch (err) {
      console.error('pagamentos reserva', (err as Error).message)
      return json(502, { message: 'Não foi possível abrir o pagamento agora. Tente de novo em alguns minutos.' })
    }
  }

  // Planos e créditos: pagos à 369.
  if (body.acao === 'assinar' || body.acao === 'creditos') {
    if (!Deno.env.get('MP_PLATFORM_ACCESS_TOKEN') && (!Deno.env.get('MP_CLIENT_ID') || !Deno.env.get('MP_CLIENT_SECRET'))) return json(503, { message: 'Os pagamentos da 369 ainda não foram configurados.' })
    const b = body as { tier?: string; period?: string; quantidade?: number }
    const { data } = await db.rpc('plan_worker_order', body.acao === 'assinar'
      ? { p_user: auth.user.id, p_kind: 'plano', p_tier: String(b.tier ?? ''), p_period: String(b.period ?? ''), p_credits: null }
      : { p_user: auth.user.id, p_kind: 'creditos', p_tier: null, p_period: null, p_credits: Math.round(Number(b.quantidade)) || 0 })
    const order = Array.isArray(data) ? data[0] : null
    if (!order) return json(409, { message: 'Este plano não está disponível para a sua conta.' })
    try {
      const c = await platformCheckout(await platformToken(), { order_id: order.order_id, title: `${order.title} — 369 WELLNESS`, amount_cents: order.amount_cents, payer_email: order.payer_email })
      await db.rpc('plan_worker_save_checkout', { p_order: order.order_id, p_checkout_id: c.id, p_url: c.url })
      return json(200, { url: c.url })
    } catch (err) {
      console.error('pagamentos 369', (err as Error).message)
      return json(502, { message: 'Não foi possível abrir o pagamento agora. Tente de novo em alguns minutos.' })
    }
  }
  return json(400, { message: 'Ação inválida.' })
})
