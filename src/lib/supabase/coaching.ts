import type {SupabaseClient} from '@supabase/supabase-js'
import type {Database} from './database.types'
import {getSupabaseClient} from './client'

// Pacote do aluno e avaliação por aula / do mês (SQL 80). O banco confere quem pode ver e avaliar.
type Client=SupabaseClient<Database>
export type Modality='presencial'|'semipresencial'|'online'|'offline'
// O tipo só orienta a avaliação; nome, preço e conteúdo do pacote são do profissional.
export const MODALITIES:Record<Modality,{label:string,emoji:string,hint:string}>={
 presencial:{label:'Presencial',emoji:'🏋️',hint:'O aluno avalia cada aula.'},
 semipresencial:{label:'Semipresencial',emoji:'🔁',hint:'O aluno avalia cada aula e o acompanhamento do mês.'},
 online:{label:'Online',emoji:'💻',hint:'O aluno avalia cada aula marcada e o acompanhamento do mês.'},
 offline:{label:'Offline',emoji:'📋',hint:'Sem aula: o aluno avalia o acompanhamento do mês.'},
}
export type ProPackage={package_id:string,name:string,modality:Modality,price_cents:number|null,sessions_month:number|null,description:string|null,active:boolean,students:number}
export type CoachingPackage={professional_id:string,professional_name:string,student_id:string,modality:Modality|null,sessions_month:number|null,note:string|null,
 sessions_done:number,sessions_reviewed:number,month_rating:number|null,month_review_open:boolean,package_id:string|null,package_name:string|null,price_cents:number|null}
export type PendingReview={kind:'aula'|'mes',ref:string,professional_id:string,professional_name:string,title:string,starts_at:string|null,month:string|null}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fail=(error:{message?:string}|null,fallback:string)=>Error(error?.message&&/^[A-ZÀ-Ú].{5,160}$/.test(error.message)&&!/function|relation|column|permission|violates|schema/i.test(error.message)?error.message:fallback)
const isModality=(v:unknown):v is Modality=>typeof v==='string'&&v in MODALITIES
const num=(v:unknown)=>Number(v)||0

// Aluno: studentId null (pacote com o profissional do vínculo ativo). Profissional: o id do aluno.
export async function coachingPackage(studentId:string|null,client:Client=getSupabaseClient()):Promise<CoachingPackage|null>{
 if(studentId!==null&&!uuid.test(studentId))throw Error('Aluno inválido.')
 const {data,error}=await client.rpc('coaching_package',{p_student:studentId})
 if(error)throw fail(error,'Não foi possível carregar o pacote.')
 const r=Array.isArray(data)?data[0]:null
 if(!r)return null
 return {professional_id:r.professional_id,professional_name:r.professional_name||'Seu profissional',student_id:r.student_id,modality:isModality(r.modality)?r.modality:null,
  sessions_month:r.sessions_month===null?null:num(r.sessions_month),note:r.note??null,sessions_done:num(r.sessions_done),sessions_reviewed:num(r.sessions_reviewed),
  month_rating:r.month_rating===null?null:num(r.month_rating),month_review_open:!!r.month_review_open,
  package_id:r.package_id??null,package_name:r.package_name??null,price_cents:r.price_cents===null||r.price_cents===undefined?null:num(r.price_cents)}
}
const pkgRow=(r:{package_id:string,name:string,modality:string,price_cents:number|null,sessions_month:number|null,description:string|null,active?:boolean,students?:number}):ProPackage[]=>
 isModality(r.modality)&&uuid.test(r.package_id)?[{package_id:r.package_id,name:r.name,modality:r.modality,price_cents:r.price_cents===null?null:num(r.price_cents),
  sessions_month:r.sessions_month===null?null:num(r.sessions_month),description:r.description??null,active:r.active??true,students:num(r.students)}]:[]
export async function listMyPackages(client:Client=getSupabaseClient()):Promise<ProPackage[]>{
 const {data,error}=await client.rpc('list_my_packages')
 if(error)throw fail(error,'Não foi possível carregar os pacotes.')
 return (Array.isArray(data)?data:[]).flatMap(pkgRow)
}
export async function packagesOf(pro:string,client:Client=getSupabaseClient()):Promise<ProPackage[]>{
 if(!uuid.test(pro))return []
 const {data,error}=await client.rpc('pro_packages_of',{p_pro:pro})
 if(error)throw fail(error,'Não foi possível carregar os pacotes.')
 return (Array.isArray(data)?data:[]).flatMap(pkgRow)
}
export async function saveProPackage(p:{id:string|null,name:string,modality:Modality,price_cents:number|null,sessions:number|null,description:string,active:boolean},client:Client=getSupabaseClient()){
 const name=p.name.trim().replace(/\s+/g,' ')
 if(name.length<3||name.length>60)throw Error('Dê um nome ao pacote (3 a 60 letras).')
 if(p.price_cents!==null&&(!Number.isInteger(p.price_cents)||p.price_cents<0||p.price_cents>1000000))throw Error('Preço até R$ 10.000 (ou deixe "a combinar").')
 if(p.modality!=='offline'&&p.sessions!==null&&(!Number.isInteger(p.sessions)||p.sessions<1||p.sessions>60))throw Error('Aulas por mês: de 1 a 60 (ou deixe em branco).')
 const description=p.description.trim();if(description.length>300)throw Error('Descrição até 300 letras.')
 const {data,error}=await client.rpc('save_pro_package',{p_id:p.id,p_name:name,p_modality:p.modality,p_price_cents:p.price_cents,p_sessions:p.modality==='offline'?null:p.sessions,p_description:description||null,p_active:p.active})
 if(error)throw fail(error,'Não foi possível salvar o pacote.')
 return data as string
}
export async function assignCoachingPackage(p:{student:string,package:string|null,note:string,feeDueDay:number|null},client:Client=getSupabaseClient()){
 if(!uuid.test(p.student)||(p.package!==null&&!uuid.test(p.package)))throw Error('Escolha o pacote.')
 if(p.feeDueDay!==null&&(!Number.isInteger(p.feeDueDay)||p.feeDueDay<1||p.feeDueDay>28))throw Error('Dia do vencimento de 1 a 28.')
 const note=p.note.trim().replace(/\s+/g,' ');if(note.length>300)throw Error('Observação: até 300 letras.')
 const {error}=await client.rpc('assign_coaching_package',{p_student:p.student,p_package:p.package,p_note:note||null,p_fee_due_day:p.package?p.feeDueDay:null})
 if(error)throw fail(error,'Não foi possível salvar o pacote.')
}
export async function myPendingReviews(client:Client=getSupabaseClient()):Promise<PendingReview[]>{
 const {data,error}=await client.rpc('my_pending_reviews')
 if(error)throw fail(error,'Não foi possível carregar as avaliações.')
 return (Array.isArray(data)?data:[]).flatMap(r=>(r.kind==='aula'||r.kind==='mes')&&uuid.test(r.ref)?[{kind:r.kind as PendingReview['kind'],ref:r.ref,professional_id:r.professional_id,
  professional_name:r.professional_name||'Seu profissional',title:r.title||'',starts_at:r.starts_at??null,month:r.month??null}]:[])
}
function checkRating(rating:number,comment:string){
 if(!Number.isInteger(rating)||rating<1||rating>5)throw Error('Escolha de 1 a 5 estrelas.')
 const c=comment.trim();if(c.length>500)throw Error('Comentário: até 500 letras.')
 return c||null
}
export async function reviewSession(appointment:string,happened:boolean,rating:number|null,comment:string,client:Client=getSupabaseClient()){
 if(!uuid.test(appointment))throw Error('Aula inválida.')
 const c=happened?checkRating(rating??0,comment):(comment.trim().slice(0,500)||null)
 const {error}=await client.rpc('review_session',{p_appointment:appointment,p_happened:happened,p_rating:happened?rating:null,p_comment:c})
 if(error)throw fail(error,'Não foi possível enviar a avaliação.')
}
export async function reviewCoachingMonth(pro:string,rating:number,comment:string,client:Client=getSupabaseClient()){
 if(!uuid.test(pro))throw Error('Profissional inválido.')
 const c=checkRating(rating,comment)
 const {error}=await client.rpc('review_coaching_month',{p_pro:pro,p_rating:rating,p_comment:c})
 if(error)throw fail(error,'Não foi possível enviar a avaliação.')
}

// Painel do profissional (SQL 82).
export type StudentOverview={student_id:string,student_name:string,package_id:string|null,package_name:string|null,modality:Modality|null,sessions_month:number|null,
 sessions_done:number,sessions_reviewed:number,to_close:number,awaiting_review:number,missed_reported:number,month_rating:number|null,month_review_due:boolean,late_charges:number,last_rating:number|null}
export type SessionToClose={appointment_id:string,student_id:string,student_name:string,service_name:string,starts_at:string,status:'confirmado'|'concluido',
 review_happened:boolean|null,review_rating:number|null,review_comment:string|null}
const nn=(v:unknown)=>v===null||v===undefined?null:num(v)
export async function proCoachingOverview(client:Client=getSupabaseClient()):Promise<StudentOverview[]>{
 const {data,error}=await client.rpc('pro_coaching_overview')
 if(error)throw fail(error,'Não foi possível carregar o painel.')
 return (Array.isArray(data)?data:[]).map(r=>({student_id:r.student_id,student_name:r.student_name||'Aluno',package_id:r.package_id??null,package_name:r.package_name??null,
  modality:isModality(r.modality)?r.modality:null,sessions_month:nn(r.sessions_month),sessions_done:num(r.sessions_done),sessions_reviewed:num(r.sessions_reviewed),to_close:num(r.to_close),
  awaiting_review:num(r.awaiting_review),missed_reported:num(r.missed_reported),month_rating:nn(r.month_rating),month_review_due:!!r.month_review_due,late_charges:num(r.late_charges),last_rating:nn(r.last_rating)}))
}
export async function proSessionsToClose(client:Client=getSupabaseClient()):Promise<SessionToClose[]>{
 const {data,error}=await client.rpc('pro_sessions_to_close')
 if(error)throw fail(error,'Não foi possível carregar as aulas.')
 return (Array.isArray(data)?data:[]).flatMap(r=>r.status==='confirmado'||r.status==='concluido'?[{appointment_id:r.appointment_id,student_id:r.student_id,student_name:r.student_name||'Aluno',
  service_name:r.service_name,starts_at:r.starts_at,status:r.status as SessionToClose['status'],review_happened:r.review_happened??null,review_rating:nn(r.review_rating),review_comment:r.review_comment??null}]:[])
}
