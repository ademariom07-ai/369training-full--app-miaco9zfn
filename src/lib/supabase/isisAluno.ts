import type {SupabaseClient} from '@supabase/supabase-js'
import type {Database} from './database.types'
import {getSupabaseClient} from './client'
import {verifiedIdentity,assertSessionUnchanged} from './profiles'
import {modalities,type Modality} from './showcase'
import type {IsisMessage} from './isis'

// Ísis do aluno (migração 20261214120000_isis_aluno.sql + Edge Function "isis-aluno").
type Client=SupabaseClient<Database>
export const STUDENT_FUNCTION='isis-aluno'
export type Shift='manha'|'tarde'|'noite'
export type MatchMode='online'|'presencial'|'misto'
export const shiftLabels:Record<Shift,string>={manha:'Manhã',tarde:'Tarde',noite:'Noite'}
export const matchModeLabels:Record<MatchMode,string>={online:'Online',presencial:'Presencial',misto:'Misto (os dois)'}
export type MatchAnswers={city:string,modality:Modality|null,goal:string,shift:Shift|null,mode:MatchMode|null}
export type Match={professional_id:string,display_name:string,headline:string|null,modalities:Modality[],modes:string[],city:string|null,uf:string|null,
 score:number,reasons:string[],rating:number|null,reviews:number,link_state:'pending'|'active'|null}
export type HealthStatus='pendente'|'liberado'|'procure_profissional'
export type WeeklyDay={key:string,focus:string,training:string,meals:string,habits:string}
export type WeeklyRoutine={summary:string,days:WeeklyDay[],radar:{title:string,tip:string}[]}
export type BookingProposal={pro_id:string,pro_name:string,service_id:string,hour:number,note:string,duration_min:number,mode:string,price_cents:number,deposit_cents:number,cancel_hours:number,payment_info:string|null}
export type StudentResult={type:'treino'|'dieta'|'rotina'|'compromisso'|'atendimento',plan_id:string|null,status:string,kind?:'treino'|'dieta',title?:string,routine?:WeeklyRoutine,week_start?:string,
 day?:string,time?:string,reminders?:number[],booking?:BookingProposal,error?:string}

const known=['Confira as respostas.','Responda as 7 perguntas.','Rotina inválida.','A rotina da semana faz parte dos planos Pro e Premium. Veja em "Meu plano".']
const fail=(error:{message?:string}|null,fallback:string)=>Error(error?.message&&known.includes(error.message)?error.message:fallback)
async function call<T>(client:Client,task:()=>PromiseLike<{data:T|null,error:{message?:string}|null}>,fallback:string,allowNull=false):Promise<T>{
 const actor=await verifiedIdentity(client),result=await task();await assertSessionUnchanged(client,actor)
 if(result.error||(!allowNull&&(result.data===null||result.data===undefined)))throw fail(result.error,fallback)
 return result.data as T
}
const isModality=(v:unknown):v is Modality=>typeof v==='string'&&v in modalities
const pick=<T extends string,>(v:unknown,list:readonly T[]):T|null=>list.includes(v as T)?v as T:null

export async function myMatchPreferences(client:Client=getSupabaseClient()):Promise<MatchAnswers>{
 const rows=await call(client,()=>client.rpc('my_match_preferences'),'Não foi possível carregar.')
 const r=(Array.isArray(rows)?rows[0]:null)||{city:null,modality:null,goal:null,shift:null,mode:null}
 return {city:r.city||'',modality:isModality(r.modality)?r.modality:null,goal:r.goal||'',shift:pick<Shift>(r.shift,['manha','tarde','noite']),mode:pick<MatchMode>(r.mode,['online','presencial','misto'])}
}
export async function matchProfessionals(a:MatchAnswers,client:Client=getSupabaseClient()):Promise<Match[]>{
 const city=a.city.trim().replace(/\s+/g,' '),goal=a.goal.trim().replace(/\s+/g,' ')
 if(city.length===1||city.length>80||goal.length>200)throw Error('Confira as respostas.')
 const rows=await call(client,()=>client.rpc('match_professionals',{p_city:city||null,p_modality:a.modality,p_goal:goal||null,p_shift:a.shift,p_mode:a.mode}),'Não foi possível buscar.')
 return (rows as Match[]).slice(0,10).map(m=>({...m,modalities:(m.modalities||[]).filter(isModality),reasons:m.reasons||[],score:Math.max(0,Math.min(100,Number(m.score)||0)),rating:m.rating===null?null:Number(m.rating)}))
}
export async function myHealthCheck(client:Client=getSupabaseClient()):Promise<HealthStatus>{
 const rows=await call(client,()=>client.rpc('my_health_check'),'Não foi possível carregar.')
 return pick<HealthStatus>((Array.isArray(rows)?rows[0]:null)?.status,['pendente','liberado','procure_profissional'])||'pendente'
}
export async function saveHealthCheck(answers:boolean[],client:Client=getSupabaseClient()){
 if(answers.length!==7)throw Error('Responda as 7 perguntas.')
 await call(client,()=>client.rpc('save_health_check',{p_answers:answers}),'Não foi possível salvar.',true)
}
export function parseWeekly(raw:unknown):WeeklyRoutine|null{
 const r=(raw&&typeof raw==='object'?raw:null) as Record<string,unknown>|null
 if(!r||typeof r.summary!=='string'||!Array.isArray(r.days))return null
 const s=(v:unknown,max:number)=>typeof v==='string'?v.slice(0,max):''
 return {summary:s(r.summary,1000),
  days:r.days.flatMap((d:Record<string,unknown>)=>d&&['seg','ter','qua','qui','sex','sab','dom'].includes(String(d.key))?[{key:String(d.key),focus:s(d.focus,120),training:s(d.training,600),meals:s(d.meals,600),habits:s(d.habits,400)}]:[]),
  radar:(Array.isArray(r.radar)?r.radar:[]).flatMap((x:Record<string,unknown>)=>x&&typeof x.title==='string'?[{title:s(x.title,300),tip:s(x.tip,500)}]:[]).slice(0,5)}
}
export async function myWeeklyRoutines(client:Client=getSupabaseClient()){
 const rows=await call(client,()=>client.rpc('my_weekly_routines'),'Não foi possível carregar a rotina.')
 return (rows as {id:string,week_start:string,content:unknown,updated_at:string}[]).flatMap(r=>{const c=parseWeekly(r.content);return c?[{id:r.id,week_start:r.week_start,routine:c}]:[]})
}

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function parseBooking(raw:unknown):BookingProposal|undefined{
 const b=(raw&&typeof raw==='object'?raw:null) as Record<string,unknown>|null
 if(!b||typeof b.pro_id!=='string'||!uuid.test(b.pro_id)||typeof b.service_id!=='string'||!uuid.test(b.service_id))return undefined
 const n=(v:unknown,max:number)=>Number.isFinite(Number(v))?Math.max(0,Math.min(max,Math.round(Number(v)))):0
 const hour=Number(b.hour);if(!Number.isInteger(hour)||hour<0||hour>23)return undefined
 return {pro_id:b.pro_id,pro_name:typeof b.pro_name==='string'?b.pro_name.slice(0,80):'Seu profissional',service_id:b.service_id,hour,note:typeof b.note==='string'?b.note.slice(0,300):'',
  duration_min:n(b.duration_min,720),mode:typeof b.mode==='string'?b.mode:'',price_cents:n(b.price_cents,10_000_000),deposit_cents:n(b.deposit_cents,10_000_000),cancel_hours:n(b.cancel_hours,720),
  payment_info:typeof b.payment_info==='string'?b.payment_info.slice(0,300):null}
}
export function parseStudentResponse(data:unknown):{reply:string,results:StudentResult[]}{
 const d=(data&&typeof data==='object'?data:{}) as {reply?:unknown,results?:unknown}
 const reply=typeof d.reply==='string'&&d.reply.trim()?d.reply.trim().slice(0,4000):'Pronto.'
 const results=(Array.isArray(d.results)?d.results:[]).slice(0,3).flatMap((r:Record<string,unknown>):StudentResult[]=>{
  if(!r||!['treino','dieta','rotina','compromisso','atendimento'].includes(String(r.type)))return []
  const type=r.type as StudentResult['type']
  if(type==='atendimento')return [{type,plan_id:null,status:r.status==='proposto'?'proposto':'erro',title:typeof r.title==='string'?r.title.slice(0,80):undefined,
   day:typeof r.day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(r.day)?r.day:undefined,time:typeof r.time==='string'&&/^\d{2}:\d{2}$/.test(r.time)?r.time:undefined,
   booking:parseBooking(r.booking),error:typeof r.error==='string'?r.error.slice(0,200):undefined}]
  if(type==='compromisso')return [{type,plan_id:typeof r.plan_id==='string'&&uuid.test(r.plan_id)?r.plan_id:null,status:r.status==='agendado'?'agendado':'erro',
   title:typeof r.title==='string'?r.title.slice(0,80):undefined,day:typeof r.day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(r.day)?r.day:undefined,
   time:typeof r.time==='string'&&/^\d{2}:\d{2}$/.test(r.time)?r.time:undefined,
   reminders:Array.isArray(r.reminders)?r.reminders.filter((m:unknown)=>[120,60,30,15,0].includes(m as number)) as number[]:[],
   error:typeof r.error==='string'?r.error.slice(0,200):undefined}]
  return [{type,plan_id:typeof r.plan_id==='string'&&uuid.test(r.plan_id)?r.plan_id:null,status:typeof r.status==='string'?r.status:'erro',
   kind:type==='rotina'?undefined:type,title:typeof r.title==='string'?r.title.slice(0,120):undefined,
   routine:type==='rotina'?parseWeekly(r.routine)??undefined:undefined,week_start:typeof r.week_start==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(r.week_start)?r.week_start:undefined,
   error:typeof r.error==='string'?r.error.slice(0,200):undefined}]
 })
 return {reply,results}
}
export async function askStudentIsis(messages:IsisMessage[],client:Client=getSupabaseClient()){
 const clean=messages.filter(m=>m.content.trim()).slice(-12).map(m=>({role:m.role,content:m.content.trim().slice(0,2000)}))
 if(!clean.length||clean[clean.length-1].role!=='user')throw Error('Escreva uma mensagem.')
 await verifiedIdentity(client)
 const result=await client.functions.invoke(STUDENT_FUNCTION,{body:{messages:clean}})
 if(result.error){
  let message='A Ísis está indisponível agora. Tente de novo em alguns minutos.'
  const ctx=(result.error as {context?:Response}).context
  if(ctx&&ctx.status===404)message='A Ísis do aluno ainda não foi publicada no Supabase (função "isis-aluno").'
  try{const body=ctx&&typeof ctx.json==='function'?await ctx.json():null;if(body&&typeof body.message==='string'&&body.message.length<300)message=body.message}catch{/* sem corpo */}
  throw Error(message)
 }
 return parseStudentResponse(result.data)
}
