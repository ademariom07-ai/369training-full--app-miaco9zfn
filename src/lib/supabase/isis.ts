import type {SupabaseClient} from '@supabase/supabase-js'
import type {Database} from './database.types'
import {getSupabaseClient} from './client'
import {verifiedIdentity} from './profiles'

// Ísis: assistente virtual do profissional (Edge Function "isis").
export const ASSISTANT_NAME='Ísis'
// Nome da Edge Function como foi publicada no painel (o Supabase diferencia maiúsculas).
export const FUNCTION_NAME='Isis'
type Client=SupabaseClient<Database>
export type IsisMessage={role:'user'|'assistant',content:string}
export type IsisResult={type:'criar'|'alterar'|'ajustar_semana'|'enviar'|'agendar'|'liberar_dia'|'cancelar_agendamento'|'crm_retorno'|'crm_situacao'|'crm_registro'|'crm_mensagem'|'aluno_mensagem',student_id:string|null,student_name:string,plan_id:string|null,status:string,kind?:'treino'|'dieta',summary?:string,error?:string,
 contact_id?:string,message?:string,whatsapp?:string|null}
export const AGENDA_ACTIONS=['agendar','liberar_dia','cancelar_agendamento']
// aluno_mensagem: mensagem pronta para um aluno do app (o profissional confere e envia no chat). Usa o mesmo cartão das mensagens do CRM.
export const CRM_ACTIONS=['crm_retorno','crm_situacao','crm_registro','crm_mensagem','aluno_mensagem']
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function parseIsisResponse(data:unknown):{reply:string,results:IsisResult[]}{
 const d=(data&&typeof data==='object'?data:{}) as {reply?:unknown,results?:unknown}
 const reply=typeof d.reply==='string'&&d.reply.trim()?d.reply.trim().slice(0,4000):'Pronto.'
 const results=(Array.isArray(d.results)?d.results:[]).slice(0,8).flatMap((r:Record<string,unknown>):IsisResult[]=>{
  if(!r)return []
  const agenda=AGENDA_ACTIONS.includes(String(r.type))||CRM_ACTIONS.includes(String(r.type))
  if(!agenda&&(!['criar','alterar','ajustar_semana','enviar'].includes(String(r.type))||!uuid.test(String(r.student_id))))return []
  return [{type:r.type as IsisResult['type'],student_id:uuid.test(String(r.student_id))?String(r.student_id):null,student_name:typeof r.student_name==='string'?r.student_name.slice(0,80):'Aluno',
   plan_id:typeof r.plan_id==='string'&&uuid.test(r.plan_id)?r.plan_id:null,status:typeof r.status==='string'?r.status:'erro',kind:(r.kind==='dieta'?'dieta':r.kind==='treino'?'treino':undefined) as IsisResult['kind'],
   summary:typeof r.summary==='string'?r.summary.slice(0,160):undefined,error:typeof r.error==='string'?r.error.slice(0,200):undefined,
   contact_id:typeof r.contact_id==='string'&&uuid.test(r.contact_id)?r.contact_id:undefined,message:typeof r.message==='string'?r.message.slice(0,600):undefined,
   // Só links do WhatsApp (o envio é sempre do profissional).
   whatsapp:typeof r.whatsapp==='string'&&/^https:\/\/wa\.me\/\d{10,15}(\?text=[^\s]*)?$/.test(r.whatsapp)?r.whatsapp:null}]
 })
 return{reply,results}
}

export async function askIsis(messages:IsisMessage[],client:Client=getSupabaseClient()){
 const clean=messages.filter(m=>m.content.trim()).slice(-12).map(m=>({role:m.role,content:m.content.trim().slice(0,2000)}))
 if(!clean.length||clean[clean.length-1].role!=='user')throw Error('Escreva uma mensagem.')
 await verifiedIdentity(client)
 const result=await client.functions.invoke(FUNCTION_NAME,{body:{messages:clean}})
 if(result.error){
  let message=`A ${ASSISTANT_NAME} está indisponível agora. Tente de novo em alguns minutos.`
  const ctx=(result.error as {context?:Response}).context
  if(ctx&&ctx.status===404)message=`A ${ASSISTANT_NAME} ainda não foi publicada no Supabase (função "Isis").`
  try{const body=ctx&&typeof ctx.json==='function'?await ctx.json():null;if(body&&typeof body.message==='string'&&body.message.length<300)message=body.message}catch{/* sem corpo */}
  throw Error(message)
 }
 return parseIsisResponse(result.data)
}
