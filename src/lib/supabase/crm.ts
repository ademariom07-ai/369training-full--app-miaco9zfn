import type {SupabaseClient} from '@supabase/supabase-js'
import type {Database,Json} from './database.types'
import {getSupabaseClient} from './client'
import {verifiedIdentity,assertSessionUnchanged} from './profiles'

// CRM do parceiro e da plataforma (migração 20261213120000_crm.sql).
type Client=SupabaseClient<Database>
export type CrmStatus='novo'|'em_contato'|'ativo'|'inativo'
export type SmartList='sumidos'|'retornos'|'aniversariantes'|'vencimentos'|'sem_avaliacao'
export type Contact={id:string,student_id:string|null,name:string,phone:string|null,email:string|null,status:CrmStatus,origin:'vinculo'|'agenda'|'manual',tags:string[],
 fields:Record<string,string>,notes:string,birthday:string|null,due_day:number|null,next_followup_at:string|null,followup_note:string,last_contact_at:string|null,
 last_activity:string|null,last_assessment:string|null,next_appointment:string|null,linked:boolean,lists:SmartList[],created_at:string}
export type ContactInput={id:string|null,name:string,phone:string,email:string,status:CrmStatus,tags:string[],fields:Record<string,string>,notes:string,
 birthday:string|null,due_day:number|null,next_followup_at:string|null,followup_note:string}
export type CrmEvent={id:string,kind:'nota'|'whatsapp'|'ligacao'|'email'|'encontro'|'retorno',note:string,created_at:string}
export type AdminStatus=CrmStatus|'risco'
export type AdminSegment='todos'|'alunos'|'parceiros'|'pendentes'|'teste_acabando'|'sem_plano'|'assinantes'|'sumidos'|'retornos'|'risco'
export type AdminContact={user_id:string,name:string,email:string|null,phone:string|null,role:'aluno'|'profissional',approved:boolean,tier:string,source:string,
 trial_ends_at:string|null,valid_until:string|null,created_at:string,last_sign_in_at:string|null,active_links:number,status:AdminStatus,tags:string[],notes:string,next_followup_at:string|null}

export const statusLabels:Record<AdminStatus,string>={novo:'Novo',em_contato:'Em contato',ativo:'Ativo',inativo:'Inativo',risco:'Em risco'}
export const STATUSES:CrmStatus[]=['novo','em_contato','ativo','inativo']
export const smartLabels:Record<SmartList,string>={sumidos:'Sumidos há 7 dias',retornos:'Retornos de hoje',aniversariantes:'Aniversariantes da semana',vencimentos:'Vencimentos da semana',sem_avaliacao:'Sem avaliação há 30 dias'}
export const SMART:SmartList[]=['retornos','sumidos','vencimentos','aniversariantes','sem_avaliacao']
export const eventLabels:Record<CrmEvent['kind'],string>={nota:'Nota',whatsapp:'WhatsApp',ligacao:'Ligação',email:'E-mail',encontro:'Encontro',retorno:'Retorno feito'}
export const originLabels:Record<Contact['origin'],string>={vinculo:'Aluno vinculado',agenda:'Agendou com você',manual:'Cadastrado por você'}
export const segmentLabels:Record<AdminSegment,string>={todos:'Todos',alunos:'Alunos',parceiros:'Parceiros',pendentes:'Parceiros pendentes',teste_acabando:'Teste acabando (7 dias)',
 sem_plano:'Parceiros sem plano',assinantes:'Assinantes',sumidos:'Sumidos há 14 dias',retornos:'Retornos de hoje',risco:'Em risco'}

// Campos próprios de cada área (guardados em "fields").
export type FieldDef={key:string,label:string,type:'text'|'number'|'date'|'select',options?:string[],max?:number}
const nivel={key:'nivel',label:'Nível',type:'select' as const,options:['Iniciante','Intermediário','Avançado']}
export const areaFields:Record<string,FieldDef[]>={
 educacao_fisica:[{key:'objetivo',label:'Objetivo',type:'text',max:80},{key:'frequencia',label:'Treinos por semana',type:'number',max:14},nivel,{key:'restricoes',label:'Restrições ou lesões',type:'text',max:150}],
 artes_marciais:[{key:'modalidade',label:'Modalidade',type:'text',max:40},{key:'graduacao',label:'Faixa ou graduação',type:'text',max:40},{key:'presenca',label:'Presença no mês (%)',type:'number',max:100},{key:'proximo_exame',label:'Próximo exame',type:'date'}],
 fisioterapia:[{key:'queixa',label:'Queixa principal',type:'text',max:120},{key:'dor',label:'Dor atual (0 a 10)',type:'number',max:10},{key:'sessoes_feitas',label:'Sessões feitas',type:'number',max:500},{key:'sessoes_total',label:'Sessões previstas',type:'number',max:500}],
 nutricao:[{key:'objetivo',label:'Objetivo',type:'text',max:80},{key:'plano_atual',label:'Plano alimentar atual',type:'text',max:80},{key:'adesao',label:'Adesão (1 a 5)',type:'number',max:5},{key:'restricoes',label:'Restrições e alergias',type:'text',max:150}],
 psicologia:[{key:'frequencia',label:'Frequência',type:'select',options:['Semanal','Quinzenal','Mensal']},{key:'formato',label:'Formato',type:'select',options:['Online','Presencial','Misto']}],
}
export const fieldsFor=(specialty?:string|null)=>areaFields[specialty||'']??areaFields.educacao_fisica
// Psicologia: as anotações são clínicas e sigilosas (nunca vão para a IA).
export const notesLabel=(specialty?:string|null)=>specialty==='psicologia'?'Anotações clínicas (sigilosas: só você vê e nunca vão para a IA)':'Observações privadas (só você vê)'

// Link do WhatsApp com mensagem pronta (o envio é sempre da pessoa). Sem DDI, assume Brasil.
export function whatsappUrl(phone:string|null,text=''){
 const digits=(phone||'').replace(/\D/g,'')
 if(digits.length<10)return null
 const full=digits.length<=11?'55'+digits:digits
 return `https://wa.me/${full}${text?`?text=${encodeURIComponent(text)}`:''}`
}
export const firstName=(name:string)=>name.trim().split(/\s+/)[0]||name

const known=['Confira os dados do contato.','Contato não encontrado.','Só contatos cadastrados à mão podem ser apagados. Marque como inativo.','Confira o registro.','Confira os dados.',
 'Este recurso faz parte de outros planos. Veja em "Meu plano".']
const fail=(error:{message?:string}|null,fallback:string)=>Error(error?.message&&known.includes(error.message)?error.message:fallback)
async function call<T>(client:Client,task:()=>PromiseLike<{data:T|null,error:{message?:string}|null}>,fallback:string,allowNull=false):Promise<T>{
 const actor=await verifiedIdentity(client),result=await task();await assertSessionUnchanged(client,actor)
 if(result.error||(!allowNull&&(result.data===null||result.data===undefined)))throw fail(result.error,fallback)
 return result.data as T
}
export async function crmList(client:Client=getSupabaseClient()):Promise<Contact[]>{
 const rows=await call(client,()=>client.rpc('crm_list',{p_list:'todos',p_query:null}),'Não foi possível carregar os contatos.')
 return (rows as unknown as Contact[]).map(c=>({...c,tags:c.tags||[],lists:c.lists||[],fields:(c.fields&&typeof c.fields==='object'?c.fields:{}) as Record<string,string>}))
}
export async function crmSave(c:ContactInput,client:Client=getSupabaseClient()){
 return await call(client,()=>client.rpc('crm_save',{p_id:c.id,p_name:c.name,p_phone:c.phone,p_email:c.email,p_status:c.status,p_tags:c.tags,p_fields:c.fields as Json,p_notes:c.notes,
  p_birthday:c.birthday,p_due_day:c.due_day,p_next_followup_at:c.next_followup_at,p_followup_note:c.followup_note}),'Não foi possível salvar o contato.') as string
}
export async function crmDelete(id:string,client:Client=getSupabaseClient()){await call(client,()=>client.rpc('crm_delete',{p_id:id}),'Não foi possível apagar.',true)}
export async function crmLog(id:string,kind:CrmEvent['kind'],note='',client:Client=getSupabaseClient()){await call(client,()=>client.rpc('crm_log',{p_id:id,p_kind:kind,p_note:note}),'Não foi possível registrar.',true)}
export async function crmEvents(id:string,client:Client=getSupabaseClient()){return await call(client,()=>client.rpc('crm_events',{p_id:id}),'Não foi possível carregar o histórico.') as CrmEvent[]}
export async function adminCrmList(segment:AdminSegment,query:string,client:Client=getSupabaseClient()){
 const rows=await call(client,()=>client.rpc('admin_crm_list',{p_segment:segment,p_query:query||null}),'Não foi possível carregar.')
 return (rows as unknown as AdminContact[]).map(c=>({...c,tags:c.tags||[]}))
}
export async function adminCrmSave(c:Pick<AdminContact,'user_id'|'status'|'tags'|'notes'|'next_followup_at'>,client:Client=getSupabaseClient()){
 await call(client,()=>client.rpc('admin_crm_save',{p_user:c.user_id,p_status:c.status,p_tags:c.tags,p_notes:c.notes,p_next_followup_at:c.next_followup_at}),'Não foi possível salvar.',true)
}

// Conta de cada lista inteligente e situação.
export function countLists(list:Contact[]){
 const out:Record<string,number>={todos:list.length}
 for(const c of list){out[c.status]=(out[c.status]||0)+1;for(const l of c.lists)out[l]=(out[l]||0)+1}
 return out
}
// "2026-12-05T14:30" (horário local do aparelho) ↔ ISO.
export const toLocalInput=(iso:string|null)=>{if(!iso)return '';const d=new Date(iso);if(Number.isNaN(d.getTime()))return '';const p=(n:number)=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`}
export const fromLocalInput=(v:string)=>{if(!v)return null;const d=new Date(v);return Number.isNaN(d.getTime())?null:d.toISOString()}
export const parseTags=(text:string)=>[...new Set(text.split(',').map(t=>t.trim().slice(0,30)).filter(Boolean))].slice(0,10)
