import type {SupabaseClient} from '@supabase/supabase-js'
import type {Database} from './database.types'
import {getSupabaseClient} from './client'
import {calcTest,type RunKind} from '@/lib/running'

// Testes de corrida (SQL 73). O banco calcula VO2 e VAM de novo e confere quem pode registrar.
type Client=SupabaseClient<Database>
export type RunTest={id:string,student_id:string,author_name:string,kind:RunKind,distance_m:number|null,seconds:number|null,speed:number|null,done_on:string,vo2:number,vam:number,note:string|null,mine:boolean}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const kinds=['distancia','cooper','tempo','esteira','prova']
const fail=(error:{message?:string}|null,fallback:string)=>Error(error?.message&&/^[A-ZÀ-Ú].{5,160}$/.test(error.message)&&!/function|relation|column|permission|violates/i.test(error.message)?error.message:fallback)

export async function listRunTests(student:string|null,client:Client=getSupabaseClient()):Promise<RunTest[]>{
 if(student!==null&&!uuid.test(student))throw Error('Aluno inválido.')
 const {data,error}=await client.rpc('list_run_tests',{p_student:student})
 if(error)throw fail(error,'Não foi possível carregar os testes.')
 return (data||[]).filter(r=>kinds.includes(r.kind)).map(r=>({...r,kind:r.kind as RunKind,vo2:Number(r.vo2),vam:Number(r.vam),speed:r.speed===null?null:Number(r.speed)}))
}
export async function saveRunTest(input:{student:string|null,kind:RunKind,distance:number|null,seconds:number|null,speed:number|null,date:string,note:string},client:Client=getSupabaseClient()){
 if(input.student!==null&&!uuid.test(input.student))throw Error('Aluno inválido.')
 if(!/^\d{4}-\d{2}-\d{2}$/.test(input.date))throw Error('Escolha a data do teste.')
 const check=calcTest(input.kind,input.distance,input.kind==='cooper'?720:input.seconds,input.speed)
 if('error' in check)throw Error(check.error)
 const {data,error}=await client.rpc('save_run_test',{p_student:input.student,p_kind:input.kind,p_distance:input.distance,p_seconds:input.seconds,p_speed:input.speed,p_date:input.date,p_note:input.note.trim().slice(0,200)||null})
 if(error||typeof data!=='string')throw fail(error,'Não foi possível salvar o teste.')
 return data
}
export async function deleteRunTest(id:string,client:Client=getSupabaseClient()){
 if(!uuid.test(id))throw Error('Teste inválido.')
 const {error}=await client.rpc('delete_run_test',{p_id:id})
 if(error)throw fail(error,'Não foi possível apagar.')
}
