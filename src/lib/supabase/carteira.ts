import type {SupabaseClient} from '@supabase/supabase-js'
import type {Database} from './database.types'
import {getSupabaseClient} from './client'
import {verifiedIdentity,assertSessionUnchanged} from './profiles'

// Carteira (SQL 61): cashback do ranking entra, tarifa da 369 sai, reserva devolvida entra; saque por Pix.
type Client=SupabaseClient<Database>
export type WalletSummary={balance_cents:number,pending_payout_cents:number,min_payout_cents:number,pix_hint:string|null}
export type WalletEntry={entry_id:string,created_at:string,kind:string,amount_cents:number,description:string}
export type Payout={payout_id:string,created_at:string,amount_cents:number,pix_key:string,status:'pendente'|'pago'|'recusado',note:string|null,decided_at:string|null}
export type AdminPayout=Payout&{user_id:string,name:string,role:string,balance_cents:number}
export const entryLabels:Record<string,string>={cashback:'Cashback',tarifa:'Tarifa 369',credito:'Crédito',saque:'Saque',saque_devolvido:'Saque devolvido',ajuste:'Ajuste'}
const known=['Informe a chave Pix.','Você já tem um saque em análise.','Saldo insuficiente.','Este saque já foi decidido.','Observação muito longa.','Informe o valor e o motivo.','Conta não encontrada.','Disponível para alunos e parceiros.']
const fail=(error:{message?:string}|null,fallback:string)=>Error(error?.message&&(known.includes(error.message)||error.message.startsWith('O saque mínimo'))?error.message:fallback)
async function call<T>(client:Client,task:()=>PromiseLike<{data:T|null,error:{message?:string}|null}>,fallback:string,allowNull=false):Promise<T>{
 const actor=await verifiedIdentity(client),result=await task();await assertSessionUnchanged(client,actor)
 if(result.error||(!allowNull&&(result.data===null||result.data===undefined)))throw fail(result.error,fallback)
 return result.data as T
}
const num=(v:unknown)=>Number(v)||0
export async function myWallet(client:Client=getSupabaseClient()):Promise<WalletSummary>{
 const rows=await call(client,()=>client.rpc('my_wallet'),'Não foi possível carregar a carteira.')
 const r=(Array.isArray(rows)?rows[0]:rows) as WalletSummary
 return {...r,balance_cents:num(r?.balance_cents),pending_payout_cents:num(r?.pending_payout_cents),min_payout_cents:num(r?.min_payout_cents),pix_hint:r?.pix_hint??null}
}
export async function myWalletEntries(client:Client=getSupabaseClient()):Promise<WalletEntry[]>{
 return (await call(client,()=>client.rpc('my_wallet_entries'),'Não foi possível carregar o extrato.') as WalletEntry[]).map(r=>({...r,amount_cents:num(r.amount_cents)}))
}
export async function myPayouts(client:Client=getSupabaseClient()):Promise<Payout[]>{
 return (await call(client,()=>client.rpc('my_payouts'),'Não foi possível carregar os saques.') as Payout[]).map(r=>({...r,amount_cents:num(r.amount_cents)}))
}
export async function requestPayout(amountCents:number,pixKey:string,client:Client=getSupabaseClient()){
 await call(client,()=>client.rpc('request_payout',{p_amount_cents:amountCents,p_pix_key:pixKey}),'Não foi possível pedir o saque.')
}
export async function adminPayouts(status:string|null,client:Client=getSupabaseClient()):Promise<AdminPayout[]>{
 return (await call(client,()=>client.rpc('admin_payouts',{p_status:status}),'Não foi possível carregar os saques.') as AdminPayout[]).map(r=>({...r,amount_cents:num(r.amount_cents),balance_cents:num(r.balance_cents)}))
}
export async function adminDecidePayout(id:string,paid:boolean,note:string,client:Client=getSupabaseClient()){
 await call(client,()=>client.rpc('admin_decide_payout',{p_id:id,p_paid:paid,p_note:note||null}),'Não foi possível salvar.',true)
}
// "12,50" → 1250 (centavos); inválido → NaN.
export function parseReais(text:string){const t=text.trim().replace(/^R\$\s*/i,'').replace(/\./g,'').replace(',','.');return /^\d+(\.\d{1,2})?$/.test(t)?Math.round(Number(t)*100):NaN}
