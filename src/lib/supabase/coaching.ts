import type {SupabaseClient} from '@supabase/supabase-js'
import type {Database} from './database.types'
import {getSupabaseClient} from './client'

// Pacote do aluno e avaliação por aula / do mês (SQL 80). O banco confere quem pode ver e avaliar.
type Client=SupabaseClient<Database>
export type Modality='presencial'|'semipresencial'|'online'|'offline'
export const MODALITIES:Record<Modality,{label:string,emoji:string,hint:string}>={
 presencial:{label:'Presencial',emoji:'🏋️',hint:'Aulas presenciais marcadas na agenda. Cada aula é avaliada pelo aluno.'},
 semipresencial:{label:'Semipresencial',emoji:'🔁',hint:'Algumas aulas presenciais e o resto do treino pelo app. Aulas avaliadas uma a uma e o acompanhamento uma vez por mês.'},
 online:{label:'Online',emoji:'💻',hint:'Aulas ao vivo por vídeo e/ou acompanhamento pelo app. O acompanhamento é avaliado uma vez por mês.'},
 offline:{label:'Offline',emoji:'📋',hint:'Só o treino (planilha) pelo app, sem aula. O acompanhamento é avaliado uma vez por mês.'},
}
export type CoachingPackage={professional_id:string,professional_name:string,student_id:string,modality:Modality|null,sessions_month:number|null,note:string|null,
 sessions_done:number,sessions_reviewed:number,month_rating:number|null,month_review_open:boolean}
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
  month_rating:r.month_rating===null?null:num(r.month_rating),month_review_open:!!r.month_review_open}
}
export async function saveCoachingPackage(p:{student:string,modality:Modality|null,sessions:number|null,note:string},client:Client=getSupabaseClient()){
 if(!uuid.test(p.student))throw Error('Aluno inválido.')
 if(p.sessions!==null&&(!Number.isInteger(p.sessions)||p.sessions<1||p.sessions>60))throw Error('Aulas por mês: de 1 a 60 (ou deixe em branco).')
 const note=p.note.trim().replace(/\s+/g,' ')
 if(note.length>300)throw Error('Observação: até 300 letras.')
 const {error}=await client.rpc('save_coaching_package',{p_student:p.student,p_modality:p.modality,p_sessions:p.modality==='offline'?null:p.sessions,p_note:note||null})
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
