import type {SupabaseClient} from '@supabase/supabase-js'
import type {Database} from './database.types'
import {getSupabaseClient} from './client'
import {verifiedIdentity,assertSessionUnchanged} from './profiles'

// Agenda com serviços (migração 20261208120000).
type Client=SupabaseClient<Database>
export type ServiceMode='presencial'|'online'|'ambos'
export type ProService={service_id:string,name:string,description:string|null,duration_min:number,price_cents:number,deposit_percent:number,mode:ServiceMode,active:boolean}
export type AgendaSettings={public_booking:boolean,min_notice_hours:number,cancel_hours:number,payment_info:string|null}
export type AgendaDay={day:string,available_hours:number[],released:boolean}
export type AppointmentStatus='aguardando_sinal'|'confirmado'|'cancelado'|'concluido'|'faltou'
export type ProAppointment={appointment_id:string,student_id:string,student_name:string,service_name:string,mode:ServiceMode,starts_at:string,ends_at:string,price_cents:number,deposit_cents:number,status:AppointmentStatus,origin:string,note:string|null,cancel_reason:string|null,booking_fee_cents?:number,paid_cents?:number,booking_paid?:boolean}
export type BookableService=ProService&{can_book:boolean,min_notice_hours:number,cancel_hours:number,payment_info:string|null}
export type MyAppointment={appointment_id:string,professional_id:string,professional_name:string,service_name:string,mode:ServiceMode,starts_at:string,ends_at:string,price_cents:number,deposit_cents:number,status:AppointmentStatus,note:string|null,cancel_reason:string|null,cancel_hours:number,payment_info:string|null}
export const statusLabels:Record<AppointmentStatus,string>={aguardando_sinal:'Aguardando sinal',confirmado:'Confirmado',cancelado:'Cancelado',concluido:'Concluído',faltou:'Faltou'}
export const modeLabels:Record<ServiceMode,string>={presencial:'Presencial',online:'Online',ambos:'Presencial ou online'}
export const ALL_HOURS=Array.from({length:24},(_,h)=>h)

const known=['A agenda é para parceiros aprovados.','Serviço inválido: confira nome, duração (15 a 240 min, de 15 em 15), valor e sinal (0 a 100%).','Limite de 20 serviços ativos.','Serviço indisponível.',
 'Regras inválidas: antecedência e prazo de cancelamento de 0 a 168 horas.','Dia inválido.','Período inválido.','Horário inválido.','Este horário não está mais livre. Escolha outro.',
 'Só é possível agendar alunos com vínculo ativo.','Agendamento indisponível.','Mudança não permitida para este agendamento.','Este profissional agenda só os próprios alunos.',
 'Você já tem 10 agendamentos em aberto.','Este agendamento não pode mais ser cancelado.']
const fail=(error:{message?:string}|null,fallback:string)=>Error(error?.message&&known.includes(error.message)?error.message:fallback)
async function call<T>(client:Client,task:()=>PromiseLike<{data:T|null,error:{message?:string}|null}>,fallback:string,allowNull=false):Promise<T>{
 const actor=await verifiedIdentity(client),result=await task();await assertSessionUnchanged(client,actor)
 if(result.error||(!allowNull&&(result.data===null||result.data===undefined)))throw fail(result.error,fallback)
 return result.data as T
}
const arr=<T,>(v:unknown):T[]=>Array.isArray(v)?v as T[]:[]

// Datas em Brasília.
export const spToday=(now=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(now)
export const addDays=(iso:string,n:number)=>{const d=new Date(iso+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
export const spHour=(ts:string)=>Number(new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',hourCycle:'h23'}).format(new Date(ts)))
export const spDay=(ts:string)=>spToday(new Date(ts))
export const dayLabel=(iso:string)=>new Date(iso+'T12:00:00Z').toLocaleDateString('pt-BR',{weekday:'short',day:'2-digit',month:'2-digit',timeZone:'UTC'})
export const timeLabel=(ts:string)=>new Date(ts).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit',timeZone:'America/Sao_Paulo'})
export const hourLabel=(h:number)=>String(h).padStart(2,'0')+':00'
export const money=(cents:number)=>(cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
export const depositOf=(price:number,percent:number)=>Math.round(price*percent/100)
// "150", "150,5", "1.500,00" → centavos.
export function parseMoney(text:string){
 const t=text.replace(/\s|R\$/g,'');if(!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(t))return null
 const [int,dec='']=t.replace(/\./g,'').split(',');return Number(int)*100+Number((dec+'00').slice(0,2))
}
// Horas ocupadas por agendamentos ativos num dia (Brasília).
export function busyHours(list:Pick<ProAppointment,'starts_at'|'ends_at'|'status'>[],day:string){
 const out=new Set<number>()
 for(const a of list){if(a.status==='cancelado')continue;let t=new Date(a.starts_at).getTime();const end=new Date(a.ends_at).getTime()
  while(t<end){if(spDay(new Date(t).toISOString())===day)out.add(spHour(new Date(t).toISOString()));t+=3600000}}
 return out
}
// Cancelamento fora do prazo (sinal pode ficar com o profissional).
export const lateCancel=(startsAt:string,cancelHours:number,now=Date.now())=>new Date(startsAt).getTime()-now<cancelHours*3600000

export async function listMyServices(client:Client=getSupabaseClient()){return arr<ProService>(await call(client,()=>client.rpc('list_my_services'),'Não foi possível carregar os serviços.'))}
export async function saveService(s:{service_id:string|null,name:string,description:string,duration_min:number,price_cents:number,deposit_percent:number,mode:ServiceMode,active:boolean},client:Client=getSupabaseClient()){
 return await call(client,()=>client.rpc('save_service',{p_id:s.service_id,p_name:s.name.trim(),p_description:s.description.trim()||null,p_duration:s.duration_min,p_price_cents:s.price_cents,p_deposit_percent:s.deposit_percent,p_mode:s.mode,p_active:s.active}),'Não foi possível salvar o serviço.')
}
export async function myAgendaSettings(client:Client=getSupabaseClient()):Promise<AgendaSettings>{
 const rows=await call(client,()=>client.rpc('my_agenda_settings'),'Não foi possível carregar as regras.')
 return (Array.isArray(rows)&&rows[0])||{public_booking:true,min_notice_hours:2,cancel_hours:24,payment_info:null}
}
export async function saveAgendaSettings(s:AgendaSettings,client:Client=getSupabaseClient()){
 await call(client,()=>client.rpc('save_agenda_settings',{p_public:s.public_booking,p_min_notice:s.min_notice_hours,p_cancel_hours:s.cancel_hours,p_payment_info:(s.payment_info||'').trim()||null}),'Não foi possível salvar as regras.',true)
}
export async function saveAgendaDay(day:string,hours:number[],released:boolean,client:Client=getSupabaseClient()){
 await call(client,()=>client.rpc('save_agenda_day',{p_day:day,p_hours:hours,p_released:released}),'Não foi possível salvar o dia.',true)
}
export async function proAgendaDays(from:string,to:string,client:Client=getSupabaseClient()){return arr<AgendaDay>(await call(client,()=>client.rpc('pro_agenda_days',{p_from:from,p_to:to}),'Não foi possível carregar a agenda.'))}
export async function proAppointments(from:string,to:string,client:Client=getSupabaseClient()){return arr<ProAppointment>(await call(client,()=>client.rpc('pro_appointments',{p_from:from,p_to:to}),'Não foi possível carregar os agendamentos.'))}
export async function proBook(input:{student:string,service:string,day:string,hour:number,note:string},client:Client=getSupabaseClient()){
 return await call(client,()=>client.rpc('pro_book_appointment',{p_student:input.student,p_service:input.service,p_day:input.day,p_hour:input.hour,p_note:input.note.trim()||null,p_origin:'profissional'}),'Não foi possível agendar.')
}
export async function proSetAppointment(id:string,status:'confirmado'|'cancelado'|'concluido'|'faltou',reason='',client:Client=getSupabaseClient()){
 await call(client,()=>client.rpc('pro_set_appointment',{p_id:id,p_status:status,p_reason:reason.trim()||null}),'Não foi possível alterar.',true)
}
export async function bookableServices(pro:string,client:Client=getSupabaseClient()){return arr<BookableService>(await call(client,()=>client.rpc('bookable_services',{p_pro:pro}),'Não foi possível carregar os serviços.'))}
export async function bookableSlots(pro:string,service:string,from:string,client:Client=getSupabaseClient()){return arr<{day:string,hours:number[]}>(await call(client,()=>client.rpc('bookable_slots',{p_pro:pro,p_service:service,p_from:from}),'Não foi possível carregar os horários.'))}
export async function bookAppointment(input:{pro:string,service:string,day:string,hour:number,note:string},client:Client=getSupabaseClient()){
 const rows=await call(client,()=>client.rpc('book_appointment',{p_pro:input.pro,p_service:input.service,p_day:input.day,p_hour:input.hour,p_note:input.note.trim()||null}),'Não foi possível agendar.')
 return (Array.isArray(rows)?rows[0]:rows) as {appointment_id:string,status:AppointmentStatus,deposit_cents:number}
}
export async function myAppointments(client:Client=getSupabaseClient()){return arr<MyAppointment>(await call(client,()=>client.rpc('my_appointments'),'Não foi possível carregar seus agendamentos.'))}
export async function cancelMyAppointment(id:string,reason:string,client:Client=getSupabaseClient()){await call(client,()=>client.rpc('cancel_my_appointment',{p_id:id,p_reason:reason.trim()||null}),'Não foi possível cancelar.',true)}
