import type { SupabaseClient } from '@supabase/supabase-js'
import { needsApproval, sendForApproval } from './dataChanges'
import type { Database } from './database.types'
import { getSupabaseClient } from './client.ts'

export type OwnProfile = Database['public']['Tables']['profiles']['Row']
const fields = 'id,display_name,role,approved,created_at'
type Client = SupabaseClient<Database>

// A conferência do token no servidor (getUser) era feita antes de CADA leitura/gravação, dobrando as idas à internet.
// Agora o resultado vale para o mesmo token por até 5 minutos (e chamadas simultâneas compartilham a mesma conferência).
// O banco continua validando o token em toda chamada; token novo (renovado ou outra conta) é conferido de novo.
const IDENTITY_TTL_MS = 5 * 60 * 1000
const identityCache = new WeakMap<object, Map<string, { at: number; check: Promise<string> }>>()
function checkToken(client: Client, token: string, sessionUser: string) {
  let perClient = identityCache.get(client)
  if (!perClient) { perClient = new Map(); identityCache.set(client, perClient) }
  const key = token + '|' + sessionUser
  const hit = perClient.get(key)
  if (hit && Date.now() - hit.at < IDENTITY_TTL_MS) return hit.check
  const check = client.auth.getUser(token).then(verified => {
    if (verified.error || !verified.data.user || verified.data.user.is_anonymous || verified.data.user.id !== sessionUser) throw new Error('Sessão indisponível.')
    return verified.data.user.id
  })
  perClient.clear()
  perClient.set(key, { at: Date.now(), check })
  check.catch(() => { if (perClient!.get(key)?.check === check) perClient!.delete(key) })
  return check
}
export async function verifiedIdentity(client: Client) {
  const { data, error } = await client.auth.getSession()
  if (error || !data.session) throw new Error('Entre na sua conta Supabase.')
  const token = data.session.access_token
  if ((data.session.user as { is_anonymous?: boolean }).is_anonymous) throw new Error('Sessão indisponível.')
  const id = await checkToken(client, token, data.session.user.id)
  return { id, token }
}
export async function assertSessionUnchanged(client: Client, actor: { id: string; token: string }) {
  const { data, error } = await client.auth.getSession()
  if (error || data.session?.access_token !== actor.token || data.session?.user.id !== actor.id) {
    throw new Error('Sessão alterada. Atualize a tela.')
  }
}
function name(value: string) {
  if (typeof value !== 'string' || value.trim().length > 160) throw new Error('Nome inválido.')
  return value.trim()
}
export async function readOwnProfile(client: Client = getSupabaseClient()): Promise<OwnProfile | null> {
  const actor = await verifiedIdentity(client)
  const result = await client.from('profiles').select(fields).eq('id', actor.id).maybeSingle()
  await assertSessionUnchanged(client, actor)
  if (result.error) throw new Error('Não foi possível carregar o perfil.')
  if (result.data && result.data.id !== actor.id) throw new Error('Perfil indisponível.')
  return result.data
}
export async function createOwnProfile(displayName: string, client: Client = getSupabaseClient()): Promise<OwnProfile> {
  const display_name = name(displayName), actor = await verifiedIdentity(client)
  const result = await client.from('profiles').insert({ id: actor.id, display_name }).select(fields).single()
  await assertSessionUnchanged(client, actor)
  if (result.error || !result.data || result.data.id !== actor.id) throw new Error('Não foi possível criar o perfil.')
  return result.data
}
export async function renameOwnProfile(displayName: string, client: Client = getSupabaseClient()): Promise<OwnProfile> {
  const display_name = name(displayName), actor = await verifiedIdentity(client)
  const result = await client.from('profiles').update({ display_name }).eq('id', actor.id).select(fields).single()
  await assertSessionUnchanged(client, actor)
  if (needsApproval(result.error)) await sendForApproval('nome', { name: display_name }, client)
  if (result.error || !result.data || result.data.id !== actor.id) throw new Error('Não foi possível atualizar o perfil.')
  return result.data
}
