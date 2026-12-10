import type {SupabaseClient} from '@supabase/supabase-js'
import type {Database} from './database.types'
import {getSupabaseClient} from './client'
import {verifiedIdentity,assertSessionUnchanged} from './profiles'

// Chat (migração 20261119120000): aluno <-> profissional do vínculo e qualquer pessoa <-> equipe 369.
type Client=SupabaseClient<Database>
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export type ChatThread={thread_id:string,kind:'vinculo'|'suporte',title:string,last_body:string|null,last_message_at:string|null,unread:number,can_send:boolean,counterpart_id:string|null}
export type ChatAttachment={kind:'audio'|'imagem',path:string,seconds:number|null}
export type ChatMessage={message_id:number,mine:boolean,sender_label:string,body:string,created_at:string,attachment:ChatAttachment|null}
const known=['Converse com o profissional depois de enviar o pedido de acompanhamento.','Conversa disponível só com seus alunos.','Esta conversa foi encerrada.','Muitas mensagens seguidas. Aguarde um minuto.','Mensagem vazia ou longa demais.','Arquivo inválido.']
const safe=(error:{message?:string}|null,fallback:string)=>Error(error?.message&&known.includes(error.message)?error.message:fallback)

async function call<T>(client:Client,task:()=>PromiseLike<{data:T|null,error:{message?:string}|null}>,fallback:string):Promise<T>{
 const actor=await verifiedIdentity(client),result=await task()
 await assertSessionUnchanged(client,actor)
 if(result.error||result.data===null||result.data===undefined)throw safe(result.error,fallback)
 return result.data
}

export async function openChat(withId:string|null,client:Client=getSupabaseClient()):Promise<string>{
 if(withId!==null&&!uuid.test(withId))throw Error('Conversa inválida.')
 const id=await call(client,()=>client.rpc('open_chat',{p_with:withId}),'Não foi possível abrir a conversa.')
 if(typeof id!=='string'||!uuid.test(id))throw Error('Conversa indisponível.')
 return id
}
export async function listChats(client:Client=getSupabaseClient()):Promise<ChatThread[]>{
 const rows=await call(client,()=>client.rpc('list_chats'),'Não foi possível carregar as conversas.')
 if(!Array.isArray(rows)||rows.length>100)throw Error('Conversas indisponíveis.')
 return rows.map(row=>{
  if(!row||!uuid.test(row.thread_id)||!['vinculo','suporte'].includes(row.kind)||typeof row.title!=='string')throw Error('Conversas indisponíveis.')
  return{thread_id:row.thread_id,kind:row.kind as ChatThread['kind'],title:row.title,last_body:row.last_body,last_message_at:row.last_message_at,unread:Number(row.unread)||0,can_send:!!row.can_send,counterpart_id:row.counterpart_id}
 })
}
export async function readChat(threadId:string,after=0,client:Client=getSupabaseClient()):Promise<ChatMessage[]>{
 if(!uuid.test(threadId)||!Number.isSafeInteger(after)||after<0)throw Error('Conversa inválida.')
 const rows=await call(client,()=>client.rpc('read_chat',{p_thread:threadId,p_after:after}),'Não foi possível carregar as mensagens.')
 if(!Array.isArray(rows)||rows.length>50)throw Error('Mensagens indisponíveis.')
 return rows.map(row=>{
  if(!row||!Number.isSafeInteger(Number(row.message_id))||typeof row.body!=='string'||row.body.length>2000||typeof row.sender_label!=='string')throw Error('Mensagens indisponíveis.')
  const kind=row.attachment_kind,path=row.attachment_path
  const attachment:ChatAttachment|null=(kind==='audio'||kind==='imagem')&&typeof path==='string'&&mediaPattern.test(path)?{kind,path,seconds:typeof row.attachment_seconds==='number'?row.attachment_seconds:null}:null
  return{message_id:Number(row.message_id),mine:!!row.mine,sender_label:row.sender_label,body:row.body,created_at:row.created_at,attachment}
 })
}
export async function sendChat(threadId:string,body:string,client:Client=getSupabaseClient()){
 const text=(body||'').trim()
 if(!uuid.test(threadId))throw Error('Conversa inválida.')
 if(!text)throw Error('Escreva uma mensagem.')
 if(text.length>2000)throw Error('Mensagem vazia ou longa demais.')
 await call(client,()=>client.rpc('send_chat_message',{p_thread:threadId,p_body:text}),'Não foi possível enviar a mensagem.')
}
export async function unreadTotal(client:Client=getSupabaseClient()):Promise<number>{
 const n=await call(client,()=>client.rpc('chat_unread_total'),'Indisponível.')
 return Number(n)||0
}

// ----- Áudio e imagem (SQL 70): espaço privado "chat-media", <conversa>/<quem envia>/<aleatório>.<ext> -----
export const CHAT_MEDIA_BUCKET='chat-media'
export const CHAT_AUDIO_MAX_SECONDS=180,CHAT_MEDIA_MAX_MB=10
const mediaPattern=/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[a-f0-9]{24}\.(webm|ogg|m4a|mp4|mp3|png|jpg|webp)$/
const audioExt:Record<string,string>={'audio/webm':'webm','audio/ogg':'ogg','audio/mp4':'m4a','audio/x-m4a':'m4a','audio/mpeg':'mp3'}
const imageExt:Record<string,string>={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}
const extType:Record<string,string>={webm:'audio/webm',ogg:'audio/ogg',m4a:'audio/mp4',mp4:'audio/mp4',mp3:'audio/mpeg',png:'image/png',jpg:'image/jpeg',webp:'image/webp'}
// Envia o arquivo e cria a mensagem. Se a mensagem falhar, o arquivo é apagado.
export async function sendChatMedia(threadId:string,kind:'audio'|'imagem',file:Blob,opts:{seconds?:number,caption?:string}={},client:Client=getSupabaseClient()){
 if(!uuid.test(threadId))throw Error('Conversa inválida.')
 const base=(file.type||'').split(';')[0].trim().toLowerCase(),ext=kind==='audio'?audioExt[base]:imageExt[base]
 if(!ext)throw Error(kind==='audio'?'Formato de áudio não suportado neste aparelho.':'Use uma imagem PNG, JPG ou WEBP.')
 if(!file.size||file.size>CHAT_MEDIA_MAX_MB*1024*1024)throw Error(`Arquivo grande demais (até ${CHAT_MEDIA_MAX_MB} MB).`)
 const seconds=kind==='audio'?Math.round(opts.seconds??0):null
 if(kind==='audio'&&(!seconds||seconds<1||seconds>CHAT_AUDIO_MAX_SECONDS+5))throw Error('Áudio muito curto ou longo demais.')
 const caption=(opts.caption??'').trim();if(caption.length>500)throw Error('Legenda longa demais.')
 const actor=await verifiedIdentity(client)
 const rand=Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(16).padStart(2,'0')).join('')
 const path=`${threadId}/${actor.id}/${rand}.${ext}`
 const up=await client.storage.from(CHAT_MEDIA_BUCKET).upload(path,file,{contentType:extType[ext],upsert:false})
 if(up.error)throw Error('Não foi possível enviar o arquivo. Confira a conexão e tente de novo.')
 try{await call(client,()=>client.rpc('send_chat_attachment',{p_thread:threadId,p_path:path,p_kind:kind,p_seconds:seconds,p_caption:caption||null}),'Não foi possível enviar o arquivo.')}
 catch(err){try{await client.storage.from(CHAT_MEDIA_BUCKET).remove([path])}catch{/* sem efeito */};throw err}
}
// Baixa o arquivo (só participantes conseguem) e devolve um endereço local para tocar ou mostrar.
const mediaCache=new Map<string,Promise<string>>()
export function chatMediaUrl(path:string,client:Client=getSupabaseClient()):Promise<string>{
 if(!mediaPattern.test(path))return Promise.reject(Error('Arquivo indisponível.'))
 let p=mediaCache.get(path)
 if(!p){p=(async()=>{const {data,error}=await client.storage.from(CHAT_MEDIA_BUCKET).download(path);if(error||!data)throw Error('Não foi possível abrir o arquivo.');return URL.createObjectURL(data)})()
  p.catch(()=>mediaCache.delete(path));mediaCache.set(path,p)}
 return p
}
// Profissional manda uma imagem (ex.: gráfico de evolução) direto na conversa com o aluno.
export async function sendImageToStudent(studentId:string,image:Blob,caption:string,client:Client=getSupabaseClient()){
 const thread=await openChat(studentId,client)
 await sendChatMedia(thread,'imagem',image,{caption},client)
 return thread
}
