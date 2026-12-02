import type {SupabaseClient} from '@supabase/supabase-js'
import type {Database} from './database.types'
import {getSupabaseClient} from './client'
import {verifiedIdentity,assertSessionUnchanged} from './profiles'

// Planos e cotas (migração 20261212120000 + Edge Function "pagamentos": ações "assinar" e "creditos").
type Client=SupabaseClient<Database>
export type Tier='gratis'|'basico'|'pro'|'premium'|'pro_parceiro'
export type Audience='aluno'|'parceiro'
export type Feature='agenda'|'carteira'|'medidas'|'medidas_livre'|'dieta_ia'|'rotina_semanal'|'conteudos_compra'|'crm'|'crm_ia'
export type MyPlan={audience:Audience,tier:Tier,name:string,source:'teste'|'assinatura'|'vinculo'|'escolhido'|'gratis'|'admin',valid_until:string|null,trial_ends_at:string|null,
 coefficient:number,ai_quota:number|null,ai_used:number,ai_credits:number,features:Feature[],fee_per_service_cents:number,chosen_tier:Tier|null,can_change:boolean,credit_cents:number}
export type Plan={audience:Audience,tier:Tier,name:string,description:string,coefficient:number,price_month_cents:number,price_year_cents:number,
 fee_per_service_cents:number,fixed_services:number|null,ai_quota:number,features:Feature[],active:boolean,sort:number}
export type Order={id:string,kind:'plano'|'creditos',tier:Tier|null,period:'mensal'|'anual'|'cortesia'|null,credits:number|null,amount_cents:number,status:string,created_at:string,starts_at:string|null,ends_at:string|null}
export type AdminOrder=Omit<Order,'starts_at'>&{user_name:string,provider:string}
export type PlanSettings={trial_days:number,trial_tier_aluno:Tier,trial_tier_parceiro:Tier,credit_cents:number,subscribers:number,revenue_30d_cents:number,partners_chosen:number}

export const featureLabels:Record<Feature,string>={agenda:'Agenda',carteira:'Carteira',medidas:'Fotos e medidas',medidas_livre:'Fotos e medidas sem limite',
 dieta_ia:'Dieta por IA',rotina_semanal:'Rotina semanal com o Radar',conteudos_compra:'Compra de conteúdos',crm:'CRM com listas inteligentes',crm_ia:'Ísis no CRM'}
export const FEATURES=Object.keys(featureLabels) as Feature[]
export const sourceLabels:Record<MyPlan['source'],string>={teste:'Período de teste',assinatura:'Assinatura',vinculo:'Pelo vínculo com o seu profissional',escolhido:'Plano escolhido',gratis:'Grátis',admin:'Administrador'}
export const money=(cents:number)=>(cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
// Item de menu que depende de recurso do plano (o resto do menu fica liberado).
export const viewFeature:Record<string,Feature>={agenda:'agenda',carteira:'carteira',medidas:'medidas'}

const known=['Plano indisponível.','A troca de plano é feita do dia 1 ao dia 3 de cada mês.','Conta não encontrada.','De 1 a 1000 créditos.',
 'Escolha um plano deste tipo de conta e de 1 a 3660 dias.','Confira os valores do plano.','Confira os valores.','Recurso desconhecido.','Plano não encontrado.']
const fail=(error:{message?:string}|null,fallback:string)=>Error(error?.message&&known.includes(error.message)?error.message:fallback)
async function call<T>(client:Client,task:()=>PromiseLike<{data:T|null,error:{message?:string}|null}>,fallback:string,allowNull=false):Promise<T>{
 const actor=await verifiedIdentity(client),result=await task();await assertSessionUnchanged(client,actor)
 if(result.error||(!allowNull&&(result.data===null||result.data===undefined)))throw fail(result.error,fallback)
 return result.data as T
}
const one=<T,>(rows:unknown)=>(Array.isArray(rows)?rows[0]:rows) as T

let cache:{at:number,plan:Promise<MyPlan>}|null=null
export function myPlan(client:Client=getSupabaseClient(),fresh=false):Promise<MyPlan>{
 if(!fresh&&cache&&Date.now()-cache.at<60000)return cache.plan
 const plan=call(client,()=>client.rpc('my_plan'),'Não foi possível carregar o seu plano.').then(rows=>{const p=one<MyPlan>(rows);return {...p,coefficient:Number(p.coefficient),features:p.features||[]}})
 cache={at:Date.now(),plan};plan.catch(()=>{cache=null})
 return plan
}
export function forgetPlan(){cache=null}
export async function listPlans(client:Client=getSupabaseClient()):Promise<Plan[]>{
 const rows=await call(client,()=>client.rpc('list_plans'),'Não foi possível carregar os planos.')
 return (rows as Plan[]).map(p=>({...p,coefficient:Number(p.coefficient),features:p.features||[]}))
}
export async function choosePartnerPlan(tier:Tier,client:Client=getSupabaseClient()){await call(client,()=>client.rpc('choose_partner_plan',{p_tier:tier}),'Não foi possível escolher o plano.',true);forgetPlan()}
export async function myOrders(client:Client=getSupabaseClient()){return await call(client,()=>client.rpc('my_orders'),'Não foi possível carregar.') as Order[]}

async function checkout(body:Record<string,unknown>,client:Client){
 await verifiedIdentity(client)
 const r=await client.functions.invoke('pagamentos',{body})
 const fallback='Não foi possível abrir o pagamento.'
 if(r.error){let m=fallback;const ctx=(r.error as {context?:Response}).context;if(ctx?.status===404)m='O pagamento online ainda não foi ativado pela 369.';try{const b=ctx?await ctx.json():null;if(b?.message&&String(b.message).length<200)m=b.message}catch{/* sem corpo */}throw Error(m)}
 const url=(r.data as {url?:unknown})?.url
 if(typeof url!=='string'||!/^https:\/\/[^\s]+$/.test(url))throw Error(fallback)
 window.location.assign(url)
}
export async function subscribe(tier:Tier,period:'mensal'|'anual',client:Client=getSupabaseClient()){await checkout({acao:'assinar',tier,period},client)}
export async function buyCredits(quantidade:number,client:Client=getSupabaseClient()){await checkout({acao:'creditos',quantidade},client)}

// Admin
export async function adminPlanSettings(client:Client=getSupabaseClient()){return one<PlanSettings>(await call(client,()=>client.rpc('admin_plan_settings'),'Não foi possível carregar.'))}
export async function adminSetPlanSettings(s:Pick<PlanSettings,'trial_days'|'trial_tier_aluno'|'trial_tier_parceiro'|'credit_cents'>,client:Client=getSupabaseClient()){
 await call(client,()=>client.rpc('admin_set_plan_settings',{p_trial_days:s.trial_days,p_trial_tier_aluno:s.trial_tier_aluno,p_trial_tier_parceiro:s.trial_tier_parceiro,p_credit_cents:s.credit_cents}),'Não foi possível salvar.',true)
}
export async function adminSavePlan(p:Plan,client:Client=getSupabaseClient()){
 await call(client,()=>client.rpc('admin_save_plan',{p_audience:p.audience,p_tier:p.tier,p_name:p.name,p_description:p.description,p_coefficient:p.coefficient,
  p_price_month_cents:p.price_month_cents,p_price_year_cents:p.price_year_cents,p_fee_per_service_cents:p.fee_per_service_cents,p_fixed_services:p.fixed_services,
  p_ai_quota:p.ai_quota,p_features:p.features,p_active:p.active}),'Não foi possível salvar o plano.',true)
}
export async function adminGrant(email:string,grant:{tier:Tier,days:number}|{credits:number},client:Client=getSupabaseClient()){
 const args='credits' in grant?{p_email:email,p_tier:null,p_days:null,p_credits:grant.credits}:{p_email:email,p_tier:grant.tier,p_days:grant.days,p_credits:null}
 return await call(client,()=>client.rpc('admin_grant',args),'Não foi possível conceder.') as string
}
export async function adminListOrders(client:Client=getSupabaseClient()){return await call(client,()=>client.rpc('admin_list_orders'),'Não foi possível carregar.') as AdminOrder[]}

// Converte "10,00" ou "10" em centavos (null se inválido).
export function parseCents(text:string){const t=text.trim().replace(/\./g,'').replace(',','.');if(!/^\d+(\.\d{1,2})?$/.test(t))return null;return Math.round(Number(t)*100)}
export const centsText=(c:number)=>(c/100).toFixed(2).replace('.',',')
// Dias que faltam até uma data (mínimo 0).
export const daysLeft=(iso:string|null,now=Date.now())=>iso?Math.max(0,Math.ceil((Date.parse(iso)-now)/86400000)):null
