import type {SupabaseClient} from '@supabase/supabase-js'
import type {Database,Json} from './database.types'
import {getSupabaseClient} from './client'
import type {Answers,Every,Question} from '@/lib/checkin'

// Check-in automático e mensalidade recorrente (SQL 74). O banco confere quem pode ver e salvar.
type Client=SupabaseClient<Database>
export type CheckinForm={id:string,title:string,questions:Question[],every:Every,weekday:number,monthday:number,active:boolean,students:string[],answers_count:number}
export type CheckinOverview={student_id:string,student_name:string,form_id:string,title:string,period_start:string|null,answered:boolean,last_answer_at:string|null,unseen:number}
export type CheckinAnswer={id:string,student_id:string,professional_name:string,title:string,questions:Question[],answers:Answers,period_start:string,created_at:string,seen:boolean}
export type PendingCheckin={form_id:string,title:string,questions:Question[],period_start:string,professional_name:string}
export type CoachingFee={fee_id:string,student_id:string,student_name:string,amount_cents:number,due_day:number,starts_on:string,active:boolean,note:string|null,open_cents:number,late_count:number,paid_month_cents:number,receives_online:boolean}
export type CoachingCharge={id:string,student_id:string,professional_id:string,professional_name:string,month:string,due_on:string,amount_cents:number,status:'aberta'|'pago'|'cancelada',paid_via:'mercadopago'|'manual'|null,paid_at:string|null,late:boolean,can_pay_online:boolean,mine:boolean}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fail=(error:{message?:string}|null,fallback:string)=>Error(error?.message&&/^[A-ZÀ-Ú].{5,160}$/.test(error.message)&&!/function|relation|column|permission|violates|schema/i.test(error.message)?error.message:fallback)
const questions=(q:unknown):Question[]=>Array.isArray(q)?q.filter((x):x is Question=>!!x&&typeof x==='object'&&typeof (x as Question).id==='string'&&typeof (x as Question).label==='string'):[]
const answers=(a:unknown):Answers=>a&&typeof a==='object'&&!Array.isArray(a)?a as Answers:{}
const student=(id:string|null)=>{if(id!==null&&!uuid.test(id))throw Error('Aluno inválido.')}

export async function myCheckinForms(client:Client=getSupabaseClient()):Promise<CheckinForm[]>{
 const {data,error}=await client.rpc('my_checkin_forms')
 if(error)throw fail(error,'Não foi possível carregar os check-ins.')
 return (data||[]).map(r=>({...r,every:r.every as Every,questions:questions(r.questions),students:r.students||[],answers_count:Number(r.answers_count)||0}))
}
export async function saveCheckinForm(f:{id:string|null,title:string,questions:Question[],every:Every,weekday:number,monthday:number,active:boolean,students:string[]},client:Client=getSupabaseClient()){
 const title=f.title.trim()
 if(!title)throw Error('Dê um nome ao check-in.')
 const qs=f.questions.map(q=>({id:q.id,label:q.label.trim(),type:q.type,...(q.type==='numero'&&q.unit?.trim()?{unit:q.unit.trim().slice(0,10)}:{})}))
 if(!qs.length||qs.length>12)throw Error('De 1 a 12 perguntas.')
 if(qs.some(q=>!q.label))throw Error('Escreva o texto de todas as perguntas.')
 const {data,error}=await client.rpc('save_checkin_form',{p_id:f.id,p_title:title.slice(0,80),p_questions:qs as unknown as Json,p_every:f.every,p_weekday:f.weekday,p_monthday:f.monthday,p_active:f.active,p_students:f.students})
 if(error||typeof data!=='string')throw fail(error,'Não foi possível salvar o check-in.')
 return data
}
export async function deleteCheckinForm(id:string,client:Client=getSupabaseClient()){
 if(!uuid.test(id))throw Error('Check-in inválido.')
 const {error}=await client.rpc('delete_checkin_form',{p_id:id})
 if(error)throw fail(error,'Não foi possível apagar.')
}
export async function checkinOverview(client:Client=getSupabaseClient()):Promise<CheckinOverview[]>{
 const {data,error}=await client.rpc('pro_checkin_overview')
 if(error)throw fail(error,'Não foi possível carregar.')
 return (data||[]).map(r=>({...r,unseen:Number(r.unseen)||0}))
}
export async function listCheckinAnswers(studentId:string|null,limit=20,client:Client=getSupabaseClient()):Promise<CheckinAnswer[]>{
 student(studentId)
 const {data,error}=await client.rpc('list_checkin_answers',{p_student:studentId,p_limit:limit})
 if(error)throw fail(error,'Não foi possível carregar as respostas.')
 return (data||[]).map(r=>({...r,questions:questions(r.questions),answers:answers(r.answers)}))
}
export async function myPendingCheckins(client:Client=getSupabaseClient()):Promise<PendingCheckin[]>{
 const {data,error}=await client.rpc('my_pending_checkins')
 if(error)throw fail(error,'Não foi possível carregar.')
 return (data||[]).map(r=>({...r,questions:questions(r.questions)}))
}
export async function answerCheckin(formId:string,a:Answers,client:Client=getSupabaseClient()){
 if(!uuid.test(formId))throw Error('Check-in inválido.')
 const {data,error}=await client.rpc('answer_checkin',{p_form:formId,p_answers:a as Json})
 if(error||typeof data!=='string')throw fail(error,'Não foi possível enviar.')
 return data
}

export async function proCoachingFees(client:Client=getSupabaseClient()):Promise<CoachingFee[]>{
 const {data,error}=await client.rpc('pro_coaching_fees')
 if(error)throw fail(error,'Não foi possível carregar as mensalidades.')
 return (data||[]).map(r=>({...r,amount_cents:Number(r.amount_cents),open_cents:Number(r.open_cents)||0,late_count:Number(r.late_count)||0,paid_month_cents:Number(r.paid_month_cents)||0}))
}
export async function saveCoachingFee(f:{student:string,amountCents:number,dueDay:number,start:string|null,active:boolean,note:string},client:Client=getSupabaseClient()){
 student(f.student)
 if(!Number.isInteger(f.amountCents)||f.amountCents<1000||f.amountCents>1000000)throw Error('Valor entre R$ 10 e R$ 10.000.')
 if(!Number.isInteger(f.dueDay)||f.dueDay<1||f.dueDay>28)throw Error('Dia do vencimento de 1 a 28.')
 const {data,error}=await client.rpc('save_coaching_fee',{p_student:f.student,p_amount_cents:f.amountCents,p_due_day:f.dueDay,p_start:f.start,p_active:f.active,p_note:f.note.trim().slice(0,120)||null})
 if(error||typeof data!=='string')throw fail(error,'Não foi possível salvar a mensalidade.')
 return data
}
export async function listCoachingCharges(studentId:string|null,client:Client=getSupabaseClient()):Promise<CoachingCharge[]>{
 student(studentId)
 const {data,error}=await client.rpc('list_coaching_charges',{p_student:studentId})
 if(error)throw fail(error,'Não foi possível carregar as mensalidades.')
 return (data||[]).map(r=>({...r,amount_cents:Number(r.amount_cents),status:r.status as CoachingCharge['status'],paid_via:r.paid_via as CoachingCharge['paid_via']}))
}
export async function setCoachingCharge(id:string,action:'recebido'|'reabrir'|'cancelar',client:Client=getSupabaseClient()){
 if(!uuid.test(id))throw Error('Cobrança inválida.')
 const {error}=await client.rpc('set_coaching_charge',{p_charge:id,p_action:action})
 if(error)throw fail(error,'Não foi possível atualizar a cobrança.')
}
