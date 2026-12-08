import type {SupabaseClient} from '@supabase/supabase-js'
import type {Database} from './database.types'
import {getSupabaseClient} from './client'
import {verifiedIdentity,assertSessionUnchanged} from './profiles'

// Alterações de dados com aprovação do admin (SQL 68). Parceiro: nome, celular, CPF, região e vitrine.
// Todos: excluir a conta. O pedido é conferido na hora; até a aprovação, vale o dado atual.
type Client=SupabaseClient<Database>
export type DataField='nome'|'celular'|'cpf'|'regiao'|'vitrine'|'excluir_conta'
export const NEEDS_APPROVAL='ALTERACAO_PRECISA_APROVACAO'
export const PENDING_MESSAGE='Pedido enviado para a aprovação da equipe 369. Até lá, continua valendo o dado atual. Acompanhe em Meu perfil.'
export const fieldLabels:Record<DataField,string>={nome:'Nome',celular:'Celular',cpf:'CPF',regiao:'Região',vitrine:'Vitrine',excluir_conta:'Excluir a conta'}
export class PendingApproval extends Error{constructor(){super(PENDING_MESSAGE);this.name='PendingApproval'}}
export const needsApproval=(error:{message?:string}|null|undefined)=>!!error?.message&&error.message.includes(NEEDS_APPROVAL)
// Mensagens do servidor (em português, para a pessoa) passam; erros técnicos viram a mensagem padrão.
const readable=(m:string|undefined,fallback:string)=>m&&m.length<200&&!/[A-Z_]{8,}|function|relation|column|syntax/.test(m)?m:fallback

async function call<T>(client:Client,task:()=>PromiseLike<{data:T|null,error:{message?:string}|null}>,fallback:string,allowNull=false):Promise<T>{
 const actor=await verifiedIdentity(client),result=await task();await assertSessionUnchanged(client,actor)
 if(result.error||(!allowNull&&(result.data===null||result.data===undefined)))throw Error(readable(result.error?.message,fallback))
 return result.data as T
}
export async function requestDataChange(field:DataField,payload:Record<string,unknown>,client:Client=getSupabaseClient()){
 return await call(client,()=>client.rpc('request_data_change',{p_field:field,p_payload:payload as never}),'Não foi possível enviar o pedido.') as string
}
// Usado pelas funções de salvar: se o servidor pedir aprovação, cria o pedido e avisa a pessoa.
export async function sendForApproval(field:DataField,payload:Record<string,unknown>,client:Client=getSupabaseClient()):Promise<never>{
 await requestDataChange(field,payload,client);throw new PendingApproval()
}
export type MyDataRequest={id:string,field:DataField,summary:string|null,status:'pendente'|'aprovado'|'recusado',review_reason:string|null,created_at:string,reviewed_at:string|null}
export async function myDataRequests(client:Client=getSupabaseClient()):Promise<MyDataRequest[]>{
 const rows=await call(client,()=>client.rpc('my_data_requests'),'Não foi possível carregar os pedidos.');return (Array.isArray(rows)?rows:[]) as MyDataRequest[]
}
export async function cancelDataRequest(id:string,client:Client=getSupabaseClient()){await call(client,()=>client.rpc('cancel_my_data_request',{p_id:id}),'Não foi possível cancelar.',true)}
export type AdminDataRequest={id:string,user_id:string,display_name:string,email:string|null,role:string,field:DataField,previous:string|null,summary:string,details:Record<string,unknown>|null,created_at:string}
export async function adminListDataRequests(client:Client=getSupabaseClient()):Promise<AdminDataRequest[]>{
 const rows=await call(client,()=>client.rpc('admin_list_data_requests'),'Não foi possível carregar.');return (Array.isArray(rows)?rows:[]) as AdminDataRequest[]
}
export async function adminDecideDataRequest(id:string,approve:boolean,reason:string,client:Client=getSupabaseClient()){
 if(reason.trim().length<3)throw Error('Informe o motivo (3 a 300 caracteres).')
 return await call(client,()=>client.rpc('admin_decide_data_request',{p_id:id,p_approve:approve,p_reason:reason.trim()}),'Não foi possível registrar.') as string
}
