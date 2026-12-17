import type {SupabaseClient} from '@supabase/supabase-js'
import type {Database} from './database.types'
import {getSupabaseClient} from './client'
import {verifiedIdentity,assertSessionUnchanged} from './profiles'

// Pontos mensais, ranking único, cashback por posição e indicações (migrações 20261215120000 e 20261217120000).
type Client=SupabaseClient<Database>
export type Audience='aluno'|'parceiro'
export type CashbackStatus='estimado'|'previa'|'confirmado'
export type PointsRow={month:string,closed:boolean,audience:Audience,tier:string,coefficient:number,services:number,referrals:number,rating:number,months:number,points:number,place:number|null,participants:number,
 grp:'topo'|'rede'|null,cashback_cents:number,cashback_status:CashbackStatus,bonus:number}
export type RankRow={place:number,name:string|null,initials:string,member_no:number,points:number,cashback_cents:number,me:boolean,my_pro:boolean,my_student:boolean}
// Nº de inscrição com 4 dígitos no mínimo (ordem de cadastro na plataforma).
export const memberNo=(n:number)=>'Nº '+String(Math.max(0,Math.trunc(n)||0)).padStart(4,'0')
export type AdminRankRow={place:number,user_id:string,name:string,audience:Audience,tier:string,coefficient:number,services:number,referrals:number,rating:number,months:number,points:number,grp:'topo'|'rede'|null,cashback_cents:number,bonus:number}
export type CashbackSettings={percent:number,top_network:number,top_share:number,ratio_top:number,ratio_rest:number,referral_cap:number,month_revenue_cents:number,month_pool_cents:number}
export type CashbackMonth={month:string,revenue_cents:number,percent:number,total_cents:number,status:'previa'|'confirmado',people:number,paid_people:number,confirmed_at:string|null}
export type Referral={code:string,month_count:number,total:number}

const known=['Só meses que já terminaram.','Tente de novo.','Valor inválido.','Feche ou recalcule o mês primeiro.','Este mês já foi confirmado.','Não há prévia para confirmar neste mês.','Confira os valores: percentuais de 0 a 100, razões de 1 a 100 e teto de 0 a 1000.']
const fail=(error:{message?:string}|null,fallback:string)=>Error(error?.message&&known.includes(error.message)?error.message:fallback)
async function call<T>(client:Client,task:()=>PromiseLike<{data:T|null,error:{message?:string}|null}>,fallback:string):Promise<T>{
 const actor=await verifiedIdentity(client),result=await task();await assertSessionUnchanged(client,actor)
 if(result.error||result.data===null||result.data===undefined)throw fail(result.error,fallback)
 return result.data as T
}
const num=(v:unknown)=>Number(v)||0

export async function myPoints(client:Client=getSupabaseClient()):Promise<PointsRow[]>{
 const rows=await call(client,()=>client.rpc('my_points'),'Não foi possível carregar seus pontos.')
 return (rows as PointsRow[]).map(r=>({...r,coefficient:num(r.coefficient),services:num(r.services),referrals:num(r.referrals),rating:num(r.rating),months:num(r.months),points:num(r.points),
  place:r.place===null?null:num(r.place),participants:num(r.participants),cashback_cents:num(r.cashback_cents),bonus:num(r.bonus)}))
}
export async function pointsRanking(month:string|null,client:Client=getSupabaseClient()):Promise<RankRow[]>{
 const rows=await call(client,()=>client.rpc('points_ranking',{p_month:month}),'Não foi possível carregar o ranking.')
 return (rows as RankRow[]).map(r=>({...r,name:r.name||null,initials:r.initials||'—',member_no:num(r.member_no),my_pro:!!r.my_pro,my_student:!!r.my_student,place:num(r.place),points:num(r.points),cashback_cents:num(r.cashback_cents)}))
}
export async function myMemberNo(client:Client=getSupabaseClient()):Promise<number|null>{
 const n=await call(client,()=>client.rpc('my_member_no'),'Não foi possível carregar.')
 return num(n)||null
}
export async function adminPoints(month:string|null,client:Client=getSupabaseClient()):Promise<AdminRankRow[]>{
 const rows=await call(client,()=>client.rpc('admin_points',{p_month:month}),'Não foi possível carregar.')
 return (rows as AdminRankRow[]).map(r=>({...r,place:num(r.place),coefficient:num(r.coefficient),services:num(r.services),referrals:num(r.referrals),rating:num(r.rating),months:num(r.months),points:num(r.points),cashback_cents:num(r.cashback_cents),bonus:num(r.bonus)}))
}
export async function cashbackSettings(client:Client=getSupabaseClient()):Promise<CashbackSettings>{
 const rows=await call(client,()=>client.rpc('admin_cashback_settings'),'Não foi possível carregar.')
 const r=(rows as CashbackSettings[])[0]
 return {percent:num(r?.percent),top_network:num(r?.top_network),top_share:num(r?.top_share),ratio_top:num(r?.ratio_top),ratio_rest:num(r?.ratio_rest),referral_cap:num(r?.referral_cap),month_revenue_cents:num(r?.month_revenue_cents),month_pool_cents:num(r?.month_pool_cents)}
}
export async function saveCashbackSettings(v:Omit<CashbackSettings,'month_revenue_cents'|'month_pool_cents'>,client:Client=getSupabaseClient()){
 await call(client,()=>client.rpc('admin_set_cashback_settings',{p_percent:v.percent,p_top_network:v.top_network,p_top_share:v.top_share,p_ratio_top:v.ratio_top,p_ratio_rest:v.ratio_rest,p_referral_cap:v.referral_cap}).then(r=>({...r,data:r.error?null:true})),'Não foi possível salvar.')
}
export async function cashbackMonths(client:Client=getSupabaseClient()):Promise<CashbackMonth[]>{
 const rows=await call(client,()=>client.rpc('admin_cashback_months'),'Não foi possível carregar.')
 return (rows as CashbackMonth[]).map(r=>({...r,revenue_cents:num(r.revenue_cents),percent:num(r.percent),total_cents:num(r.total_cents),people:num(r.people),paid_people:num(r.paid_people)}))
}
export async function setCashbackTotal(month:string,cents:number,client:Client=getSupabaseClient()){
 await call(client,()=>client.rpc('admin_set_cashback_total',{p_month:month,p_total_cents:cents}).then(r=>({...r,data:r.error?null:true})),'Não foi possível salvar.')
}
export async function confirmCashback(month:string,client:Client=getSupabaseClient()){return num(await call(client,()=>client.rpc('admin_confirm_cashback',{p_month:month}),'Não foi possível confirmar.'))}
export async function recalculatePoints(month:string,client:Client=getSupabaseClient()){return num(await call(client,()=>client.rpc('admin_recalculate_points',{p_month:month}),'Não foi possível recalcular.'))}
export async function adminClosePoints(month:string,client:Client=getSupabaseClient()){return num(await call(client,()=>client.rpc('admin_close_points',{p_month:month}),'Não foi possível fechar o mês.'))}
export async function pointsMonths(client:Client=getSupabaseClient()){return (await call(client,()=>client.rpc('points_months'),'Não foi possível carregar.') as {month:string}[]).map(r=>r.month)}
export async function myReferral(client:Client=getSupabaseClient()):Promise<Referral>{
 const rows=await call(client,()=>client.rpc('my_referral'),'Não foi possível criar seu link.')
 const r=(rows as Referral[])[0];if(!r||!/^[A-Z0-9]{7}$/.test(r.code))throw Error('Não foi possível criar seu link.')
 return {code:r.code,month_count:num(r.month_count),total:num(r.total)}
}

// Link de indicação: /acesso?indicacao=CODIGO. O código fica guardado até a conta nova entrar.
const KEY='369:indicacao'
export const referralLink=(code:string,origin=typeof window==='undefined'?'https://369wellness.app':window.location.origin)=>`${origin}/acesso?indicacao=${code}`
export function rememberReferral(search:string){
 try{const code=new URLSearchParams(search).get('indicacao')?.trim().toUpperCase();if(code&&/^[A-Z0-9]{7}$/.test(code))localStorage.setItem(KEY,code)}catch{/* sem armazenamento */}
}
export async function claimStoredReferral(client:Client=getSupabaseClient()){
 let code:string|null=null
 try{code=localStorage.getItem(KEY)}catch{return false}
 if(!code)return false
 try{const r=await client.rpc('claim_referral',{p_code:code});try{localStorage.removeItem(KEY)}catch{/* sem armazenamento */}return r.data===true}catch{return false}
}

export const monthLabel=(iso:string)=>{const [y,m]=iso.split('-');return `${['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'][Number(m)-1]||m}/${y}`}
export const brl=(cents:number)=>(cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
export const pts=(n:number)=>n.toLocaleString('pt-BR',{minimumFractionDigits:0,maximumFractionDigits:2})
