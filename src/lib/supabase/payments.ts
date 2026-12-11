import type {SupabaseClient} from '@supabase/supabase-js'
import type {Database} from './database.types'
import {getSupabaseClient} from './client'
import {verifiedIdentity,assertSessionUnchanged} from './profiles'

// Sinal pago online direto na conta do parceiro (migração 20261211120000 + Edge Function "pagamentos").
type Client=SupabaseClient<Database>
export type PaymentAccount={provider:string|null,account_id:string|null,status:'conectado'|'desconectado'|'erro'|'nao_conectado',connected_at:string|null,fee_percent:number}
export type PaymentOption={appointment_id:string,can_pay_online:boolean,paid:boolean,pending_url:string|null,can_pay_full:boolean,full_cents:number,paid_cents:number,booking_fee_cents:number,booking_due:boolean,partner_online:boolean,advance_cents?:number}
export type StatementRow={payment_id:string,paid_at:string,student_name:string,service_name:string,starts_at:string,kind:'sinal'|'aula',status:string,amount_cents:number,fee_cents:number,net_cents:number}
export const providerLabels:Record<string,string>={mercadopago:'Mercado Pago',asaas:'Asaas'}
const known=['Comissão de 0 a 30%.','A agenda é para parceiros aprovados.']
const fail=(error:{message?:string}|null,fallback:string)=>Error(error?.message&&known.includes(error.message)?error.message:fallback)
async function call<T>(client:Client,task:()=>PromiseLike<{data:T|null,error:{message?:string}|null}>,fallback:string,allowNull=false):Promise<T>{
 const actor=await verifiedIdentity(client),result=await task();await assertSessionUnchanged(client,actor)
 if(result.error||(!allowNull&&(result.data===null||result.data===undefined)))throw fail(result.error,fallback)
 return result.data as T
}
async function invoke(body:Record<string,unknown>,fallback:string,client:Client){
 await verifiedIdentity(client)
 const r=await client.functions.invoke('pagamentos',{body})
 if(r.error){let m=fallback;const ctx=(r.error as {context?:Response}).context;if(ctx?.status===404)m='O pagamento online ainda não foi ativado pela 369.';try{const b=ctx?await ctx.json():null;if(b?.message&&String(b.message).length<200)m=b.message}catch{/* sem corpo */}throw Error(m)}
 const url=(r.data as {url?:unknown})?.url
 if(typeof url!=='string'||!/^https:\/\/[^\s]+$/.test(url))throw Error(fallback)
 return url
}
export async function myPaymentAccount(client:Client=getSupabaseClient()):Promise<PaymentAccount>{
 const rows=await call(client,()=>client.rpc('my_payment_account'),'Não foi possível carregar.')
 return (Array.isArray(rows)?rows[0]:rows) as PaymentAccount
}
export async function disconnectPayments(client:Client=getSupabaseClient()){await call(client,()=>client.rpc('disconnect_payment_account'),'Não foi possível desconectar.',true)}
// Parceiro: vai para a página do provedor autorizar (volta para a agenda).
export async function connectPayments(client:Client=getSupabaseClient()){window.location.assign(await invoke({acao:'conectar'},'Não foi possível iniciar a conexão.',client))}
// Aluno: vai para a página de pagamento do sinal (Pix ou cartão).
export async function payDeposit(appointmentId:string,client:Client=getSupabaseClient()){window.location.assign(await invoke({acao:'pagar',appointment_id:appointmentId},'Não foi possível abrir o pagamento.',client))}
// Aluno: paga a aula inteira (ou o que falta depois do sinal). A taxa da 369 sai no split; o resto vai para o profissional.
export async function payClass(appointmentId:string,client:Client=getSupabaseClient()){window.location.assign(await invoke({acao:'pagar',tipo:'aula',appointment_id:appointmentId},'Não foi possível abrir o pagamento.',client))}
// Aluno: paga à 369 o sinal (parceiro sem Mercado Pago: a parte dele vai para a carteira) ou só a reserva de R$ 1.
export async function payBooking(appointmentId:string,client:Client=getSupabaseClient()){window.location.assign(await invoke({acao:'reservar',appointment_id:appointmentId},'Não foi possível abrir o pagamento.',client))}
// Parceiro: extrato do mês (pago, taxa da 369 e líquido).
export async function myPaymentStatement(month:string|null,client:Client=getSupabaseClient()):Promise<StatementRow[]>{
 const rows=await call(client,()=>client.rpc('my_payment_statement',{p_month:month}),'Não foi possível carregar o extrato.')
 return (rows as StatementRow[]).map(r=>({...r,amount_cents:Number(r.amount_cents)||0,fee_cents:Number(r.fee_cents)||0,net_cents:Number(r.net_cents)||0}))
}
export async function myPaymentOptions(client:Client=getSupabaseClient()):Promise<Record<string,PaymentOption>>{
 const {data,error}=await client.rpc('my_payment_options')
 if(error||!Array.isArray(data))return {}
 return Object.fromEntries((data as PaymentOption[]).map(o=>[o.appointment_id,{...o,can_pay_full:!!o.can_pay_full,full_cents:Number(o.full_cents)||0,paid_cents:Number(o.paid_cents)||0,booking_fee_cents:Number(o.booking_fee_cents)||0,booking_due:!!o.booking_due,partner_online:!!o.partner_online,advance_cents:Number(o.advance_cents)||0}]))
}
export async function adminPaymentSettings(client:Client=getSupabaseClient()){
 const rows=await call(client,()=>client.rpc('admin_payment_settings'),'Não foi possível carregar.')
 return (Array.isArray(rows)?rows[0]:rows) as {fee_percent:number,connected_partners:number,paid_last_30d:number}
}
export async function adminSetPaymentFee(percent:number,client:Client=getSupabaseClient()){await call(client,()=>client.rpc('admin_set_payment_fee',{p_percent:percent}),'Não foi possível salvar.',true)}
// Volta do Mercado Pago: ele acrescenta payment_id (ou collection_id) e external_reference ao endereço.
// Lê, limpa do endereço e pede à função para conferir direto no Mercado Pago — reserva caso o aviso automático falhe.
const MP_PARAMS=['payment_id','collection_id','collection_status','status','external_reference','merchant_order_id','preference_id','site_id','processing_mode','merchant_account_id','payment_type']
export function takeMpReturn(){
 try{const u=new URL(window.location.href)
  // Alguns retornos põem os parâmetros depois do "#agenda" (ex.: #agenda?payment_id=…): traz para a busca e limpa o "#".
  const cut=u.hash.search(/[?&]/);if(cut>0){new URLSearchParams(u.hash.slice(cut+1)).forEach((v,k)=>u.searchParams.set(k,v));u.hash=u.hash.slice(0,cut)}
  const id=u.searchParams.get('payment_id')||u.searchParams.get('collection_id'),ref=u.searchParams.get('external_reference')
  if(!MP_PARAMS.some(k=>u.searchParams.has(k))){if(cut>0)window.history.replaceState(null,'',u.pathname+u.search+u.hash);return null}
  MP_PARAMS.forEach(k=>u.searchParams.delete(k));window.history.replaceState(null,'',u.pathname+u.search+u.hash)
  return id&&/^\d{1,20}$/.test(id)?{payment_id:id,reference:ref}:null}catch{return null}
}
export async function confirmMpReturn(ret:{payment_id:string,reference:string|null},plano:boolean,client:Client=getSupabaseClient()){
 // Mensalidade da consultoria (SQL 74) vem com "mens:<id>".
 if(ret.reference?.startsWith('mens:')){const id=ret.reference.slice(5);if(!/^[0-9a-f-]{36}$/i.test(id))return
  try{await verifiedIdentity(client);await client.functions.invoke('pagamentos',{body:{acao:'conferir',payment_id:ret.payment_id,charge_id:id}})}catch{/* o aviso automático ainda confirma */}
  return}
 // Pedido pago à 369 (plano, créditos ou reserva do agendamento) vem com "ord:<id>".
 if(ret.reference?.startsWith('ord:'))plano=true
 if(!plano&&!(ret.reference&&/^[0-9a-f-]{36}$/i.test(ret.reference)))return
 try{await verifiedIdentity(client);await client.functions.invoke('pagamentos',{body:plano?{acao:'conferir',payment_id:ret.payment_id,plano:true}:{acao:'conferir',payment_id:ret.payment_id,appointment_id:ret.reference}})}catch{/* o aviso automático ainda confirma */}
}
// Aluno paga a mensalidade da consultoria pelo app (Mercado Pago do profissional).
export async function payCoachingFee(chargeId:string,client:Client=getSupabaseClient()){
 if(!/^[0-9a-f-]{36}$/i.test(chargeId))throw Error('Mensalidade inválida.')
 return invoke({acao:'mensalidade',charge_id:chargeId},'Não foi possível abrir o pagamento.',client)
}
// Lê e limpa o aviso de volta do provedor (?mp=ok, ?pagamento=ok) do endereço.
export function takeReturnFlag(name:'mp'|'pagamento'|'plano'){
 try{const u=new URL(window.location.href),v=u.searchParams.get(name);if(!v)return null;u.searchParams.delete(name);window.history.replaceState(null,'',u.pathname+u.search+u.hash);return v}catch{return null}
}
