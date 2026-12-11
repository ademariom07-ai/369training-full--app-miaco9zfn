import type {SupabaseClient} from '@supabase/supabase-js'
import type {Database} from './database.types'
import {getSupabaseClient} from './client'
import type {PlannerCategory,PlannerItem,PlannerRepeat,PlannerSound} from '../planner'

// Planner do aluno (SQL 77).
type Client=SupabaseClient<Database>
const fail=(error:{message?:string}|null,fallback:string)=>Error(error?.message&&/^[A-ZÀ-Ú].{5,160}$/.test(error.message)&&!/function|relation|column|permission|violates|schema/i.test(error.message)?error.message:fallback)
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function myPlanner(from:string,to:string,client:Client=getSupabaseClient()):Promise<PlannerItem[]>{
 const {data,error}=await client.rpc('my_planner',{p_from:from,p_to:to})
 if(error)throw fail(error,'Não foi possível carregar o calendário.')
 return (data||[]).map(r=>({...r,source:r.source as PlannerItem['source'],category:r.category as PlannerCategory,repeat:r.repeat as PlannerRepeat,reminders:(r.reminders||[]).map(Number),
  duration_min:r.duration_min===null?null:Number(r.duration_min)}))
}
export type PlannerForm={id:string|null,title:string,category:PlannerCategory,day:string,time:string,duration:string,notes:string,repeat:PlannerRepeat,until:string,reminders:number[]}
export async function savePlannerEvent(f:PlannerForm,client:Client=getSupabaseClient()){
 if(f.title.trim().length<2)throw Error('Dê um nome ao compromisso.')
 if(f.time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(f.time))throw Error('Horário inválido.')
 if(f.reminders.length&&!f.time)throw Error('Para ter lembrete, escolha o horário.')
 const duration=f.duration.trim()?Number(f.duration):null
 if(duration!==null&&(!Number.isInteger(duration)||duration<5||duration>720))throw Error('Duração de 5 a 720 minutos.')
 const {data,error}=await client.rpc('save_planner_event',{p_id:f.id,p_title:f.title.trim(),p_category:f.category,p_day:f.day,p_time:f.time||null,p_duration:duration,p_notes:f.notes.trim()||null,
  p_repeat:f.repeat,p_repeat_until:f.repeat!=='nao'&&f.until?f.until:null,p_reminders:f.reminders})
 if(error||typeof data!=='string')throw fail(error,'Não foi possível salvar.')
 return data
}
export async function deletePlannerEvent(id:string,client:Client=getSupabaseClient()){
 if(!uuid.test(id))throw Error('Compromisso inválido.')
 const {error}=await client.rpc('delete_planner_event',{p_id:id})
 if(error)throw fail(error,'Não foi possível apagar.')
}
export async function setPlannerDone(ref:string,day:string,done:boolean,client:Client=getSupabaseClient()){
 if(!uuid.test(ref))throw Error('Compromisso inválido.')
 const {error}=await client.rpc('set_planner_done',{p_ref:ref,p_day:day,p_done:done})
 if(error)throw fail(error,'Não foi possível marcar.')
}
export async function plannerSettings(client:Client=getSupabaseClient()):Promise<{appt_reminders:number[],sound:PlannerSound}>{
 const {data,error}=await client.rpc('my_planner_settings')
 if(error)throw fail(error,'Não foi possível carregar.')
 const r=data?.[0];return {appt_reminders:(r?.appt_reminders||[]).map(Number),sound:(r?.sound||'sino') as PlannerSound}
}
export async function savePlannerSettings(s:{appt_reminders:number[],sound:PlannerSound},client:Client=getSupabaseClient()){
 const {error}=await client.rpc('save_planner_settings',{p_appt:s.appt_reminders,p_sound:s.sound})
 if(error)throw fail(error,'Não foi possível salvar.')
}
