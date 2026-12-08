import type {SupabaseClient} from '@supabase/supabase-js'
import type {Database} from './database.types'
import {getSupabaseClient} from './client'
import {verifiedIdentity} from './profiles'

// Excluir a conta (SQL 68): vira pedido; a equipe 369 confirma em até 15 dias (LGPD). Retorna 'pedido'.
type Client=SupabaseClient<Database>
const known=['Para confirmar, digite exatamente o e-mail da sua conta.','Contas de administrador não podem ser excluídas por aqui.','Dados inválidos.']
export async function myEmail(client:Client=getSupabaseClient()){const {data}=await client.auth.getUser();return data.user?.email??''}
export async function deleteMyAccount(confirm:string,reason:string,client:Client=getSupabaseClient()){
 if(!confirm.trim())throw Error('Para confirmar, digite exatamente o e-mail da sua conta.')
 await verifiedIdentity(client)
 const {data,error}=await client.rpc('delete_my_account',{p_confirm:confirm.trim(),p_reason:reason.trim().slice(0,500)||null})
 if(error||typeof data!=='string')throw Error(error?.message&&known.includes(error.message)?error.message:'Não foi possível excluir a conta. Tente de novo ou fale com a equipe 369.')
 if(data!=='pedido')try{await client.auth.signOut({scope:'local'})}catch{/* a conta já não existe */}
 return data
}
