import type {SupabaseClient} from '@supabase/supabase-js'
import type {Database} from './database.types'
import {getSupabaseClient} from './client'
import {verifiedIdentity,assertSessionUnchanged} from './profiles'

// Pontos mensais, ranking e indicações (migração 20261215120000_points_ranking.sql).
type Client=SupabaseClient<Database>
export type Audience='aluno'|'parceiro'
export type PointsRow={month:string,closed:boolean,audience:Audience,tier:string,coefficient:number,services:number,referrals:number,rating:number,months:number,points:number,place:number|null,participants:number}
export type RankRow={place:number,name:string,points:number,me:boolean}
export type AdminRankRow={place:number,user_id:string,name:string,tier:string,coefficient:number,services:number,referrals:number,rating:number,months:number,points:number}
export type Referral={code:string,month_count:number,total:number}

const known=['Só meses que já terminaram.','Tente de novo.']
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
  place:r.place===null?null:num(r.place),participants:num(r.participants)}))
}
export async function pointsRanking(audience:Audience,month:string|null,client:Client=getSupabaseClient()):Promise<RankRow[]>{
 const rows=await call(client,()=>client.rpc('points_ranking',{p_audience:audience,p_month:month}),'Não foi possível carregar o ranking.')
 return (rows as RankRow[]).map(r=>({...r,place:num(r.place),points:num(r.points)}))
}
export async function adminPoints(audience:Audience,month:string|null,client:Client=getSupabaseClient()):Promise<AdminRankRow[]>{
 const rows=await call(client,()=>client.rpc('admin_points',{p_audience:audience,p_month:month}),'Não foi possível carregar.')
 return (rows as AdminRankRow[]).map(r=>({...r,place:num(r.place),coefficient:num(r.coefficient),services:num(r.services),referrals:num(r.referrals),rating:num(r.rating),months:num(r.months),points:num(r.points)}))
}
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
export const pts=(n:number)=>n.toLocaleString('pt-BR',{minimumFractionDigits:0,maximumFractionDigits:2})
