import React,{useCallback,useEffect,useRef,useState} from 'react'
import {ArrowLeft,Headset,ImagePlus,Mic,Play,Search,Send,Square,X} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {CHAT_AUDIO_MAX_SECONDS,chatMediaUrl,listChats,openChat,readChat,sendChat,sendChatMedia,type ChatAttachment,type ChatMessage,type ChatThread} from '@/lib/supabase/chat'
import {readAdminParticipantOverview} from '@/lib/supabase/adminOverview'

const errorText=(err:unknown,fallback:string)=>err instanceof Error&&err.message?err.message:fallback
const when=(iso:string|null)=>{if(!iso)return '';const d=new Date(iso),today=new Date().toDateString()===d.toDateString();return today?d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}):d.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'})}

// Mensagens: lista de conversas + conversa aberta. Atualiza sozinho a cada poucos segundos enquanto aberto.
export default function Chat({owner,role,startWith,onUnreadChange}:{owner:string,role:'aluno'|'profissional'|'admin',startWith?:string|null,onUnreadChange?:()=>void}){
 const [threads,setThreads]=useState<ChatThread[]>([]),[current,setCurrent]=useState<string|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true)
 const refresh=useCallback(async()=>{try{setThreads(await listChats());setError('')}catch(err){setError(errorText(err,'Não foi possível carregar as conversas.'))}finally{setLoading(false)}},[])
 useEffect(()=>{void refresh();const id=setInterval(()=>{if(document.visibilityState==='visible')void refresh()},15000);return()=>clearInterval(id)},[refresh,owner])
 const start=useCallback(async(withId:string|null)=>{setError('');try{const id=await openChat(withId);setCurrent(id);void refresh()}catch(err){setError(errorText(err,'Não foi possível abrir a conversa.'))}},[refresh])
 useEffect(()=>{if(startWith)void start(startWith)},[startWith,start])
 const thread=threads.find(t=>t.thread_id===current)
 if(current)return <Conversation threadId={current} title={thread?.title||'Conversa'} canSend={thread?.can_send??true} onBack={()=>{setCurrent(null);void refresh();onUnreadChange?.()}}/>
 return <section aria-label="Mensagens" className="space-y-4">
  <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-xl font-extrabold">Mensagens</h2>
   <p className="text-sm text-[#626274]">{role==='aluno'?'Converse com o seu profissional e com a equipe 369.':role==='profissional'?'Converse com seus alunos e com a equipe 369.':'Conversas de suporte com alunos e profissionais.'}</p></div>
   {role!=='admin'&&<Button type="button" variant="outline" onClick={()=>void start(null)}><Headset aria-hidden="true" className="mr-2 h-4 w-4"/>Falar com a equipe 369</Button>}
  </div>
  {role==='admin'&&<AdminNewChat owner={owner} onPick={id=>void start(id)}/>}
  {error&&<p role="alert">{error}</p>}
  {loading?<p role="status">Carregando…</p>:!threads.length?<p className="rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4">{role==='aluno'?'Nenhuma conversa ainda. Envie um pedido a um profissional em "Encontrar profissionais" para conversar com ele, ou fale com a equipe.':role==='profissional'?'Nenhuma conversa ainda. Quando um aluno pedir acompanhamento, vocês podem conversar por aqui.':'Nenhuma conversa ainda.'}</p>
  :<ul className="divide-y rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white">{threads.map(t=><li key={t.thread_id}><button type="button" onClick={()=>setCurrent(t.thread_id)} className="flex w-full items-center gap-3 p-4 text-left hover:bg-[#f7f6f2]">
   <span className="min-w-0 flex-1"><span className="flex items-center gap-2 font-bold">{t.title}{t.kind==='suporte'&&role!=='admin'&&<span className="rounded-full bg-[#eeedf4] px-2 text-xs">Suporte</span>}</span>
    <span className="block truncate text-sm text-[#626274]">{t.last_body||'Sem mensagens ainda'}</span></span>
   <span className="flex flex-col items-end gap-1 text-xs text-[#626274]">{when(t.last_message_at)}{t.unread>0&&<span className="rounded-full bg-[#a5ce41] px-2 py-0.5 text-sm font-bold text-[#33325a]">{t.unread}</span>}</span>
  </button></li>)}</ul>}
 </section>
}

const mmss=(s:number)=>`${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`
const defaultBody=/^(🎤 Mensagem de voz \(\d+:\d{2}\)|📷 Imagem)$/
// Áudio: só baixa quando a pessoa toca em ouvir (economiza dados).
function ChatAudio({att}:{att:ChatAttachment}){
 const [url,setUrl]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('')
 if(url)return <audio controls autoPlay src={url} className="w-60 max-w-full"/>
 return <span className="flex items-center gap-2"><Button type="button" variant="outline" disabled={busy} onClick={()=>{setBusy(true);chatMediaUrl(att.path).then(setUrl).catch(e=>setError(errorText(e,'Áudio indisponível.'))).finally(()=>setBusy(false))}}>
  <Play aria-hidden="true" className="mr-1 h-4 w-4"/>{busy?'Carregando…':`Ouvir${att.seconds?` (${mmss(att.seconds)})`:''}`}</Button>{error&&<span className="text-xs">{error}</span>}</span>
}
function ChatImage({att,alt}:{att:ChatAttachment,alt:string}){
 const [url,setUrl]=useState(''),[error,setError]=useState('')
 useEffect(()=>{let live=true;chatMediaUrl(att.path).then(u=>{if(live)setUrl(u)}).catch(e=>{if(live)setError(errorText(e,'Imagem indisponível.'))});return()=>{live=false}},[att.path])
 if(error)return <span className="text-xs">{error}</span>
 if(!url)return <span className="block h-40 w-56 animate-pulse rounded-md bg-white/50" role="status" aria-label="Carregando imagem"/>
 return <a href={url} target="_blank" rel="noopener noreferrer"><img src={url} alt={alt} className="max-h-80 max-w-full rounded-md"/></a>
}
// Gravação de áudio no navegador (até 3 minutos).
function pickAudioType(){const R=(globalThis as {MediaRecorder?:typeof MediaRecorder}).MediaRecorder;if(!R)return null
 for(const t of ['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg;codecs=opus'])try{if(R.isTypeSupported(t))return t}catch{/* segue */}
 return ''}
function useRecorder(onDone:(blob:Blob,seconds:number)=>void){
 const [state,setState]=useState<{start:number}|null>(null),[now,setNow]=useState(0),[error,setError]=useState('')
 const rec=useRef<MediaRecorder|null>(null),chunks=useRef<Blob[]>([]),send=useRef(false),doneRef=useRef(onDone);doneRef.current=onDone
 useEffect(()=>{if(!state)return;const t=setInterval(()=>{const n=Date.now();setNow(n);if(n-state.start>=CHAT_AUDIO_MAX_SECONDS*1000)stop(true)},250);return()=>clearInterval(t)},[state])
 useEffect(()=>()=>{send.current=false;try{rec.current?.stop()}catch{/* já parado */}},[])
 async function start(){setError('');const type=pickAudioType();if(type===null){setError('Este navegador não grava áudio.');return}
  try{const stream=await navigator.mediaDevices.getUserMedia({audio:true});const r=type?new MediaRecorder(stream,{mimeType:type}):new MediaRecorder(stream)
   chunks.current=[];send.current=false;const began=Date.now()
   r.ondataavailable=e=>{if(e.data.size)chunks.current.push(e.data)}
   r.onstop=()=>{stream.getTracks().forEach(t=>t.stop());const secs=Math.max(1,Math.round((Date.now()-began)/1000));if(send.current&&chunks.current.length)doneRef.current(new Blob(chunks.current,{type:(r.mimeType||type||'audio/webm')}),Math.min(secs,CHAT_AUDIO_MAX_SECONDS));setState(null)}
   r.start(1000);rec.current=r;setNow(began);setState({start:began})}
  catch{setError('Não foi possível usar o microfone. Permita o acesso ao microfone nas configurações do navegador.')}}
 function stop(andSend:boolean){send.current=andSend;try{rec.current?.stop()}catch{setState(null)}}
 return {recording:!!state,seconds:state?Math.floor((now-state.start)/1000):0,error,start,stop}
}

function Conversation({threadId,title,canSend,onBack}:{threadId:string,title:string,canSend:boolean,onBack:()=>void}){
 const [messages,setMessages]=useState<ChatMessage[]>([]),[text,setText]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const last=useRef(0),bottom=useRef<HTMLDivElement>(null)
 const pull=useCallback(async()=>{try{const rows=await readChat(threadId,last.current);if(rows.length){last.current=rows[rows.length-1].message_id;setMessages(prev=>[...prev,...rows.filter(r=>!prev.some(p=>p.message_id===r.message_id))])}}catch(err){setError(errorText(err,'Não foi possível carregar.'))}},[threadId])
 useEffect(()=>{last.current=0;setMessages([]);void pull();const id=setInterval(()=>{if(document.visibilityState==='visible')void pull()},5000);return()=>clearInterval(id)},[pull])
 useEffect(()=>{bottom.current?.scrollIntoView?.({block:'end'})},[messages.length])
 async function send(){setBusy(true);setError('');try{await sendChat(threadId,text);setText('');await pull()}catch(err){setError(errorText(err,'Não foi possível enviar.'))}finally{setBusy(false)}}
 async function sendMedia(kind:'audio'|'imagem',blob:Blob,seconds?:number){setBusy(true);setError('')
  try{await sendChatMedia(threadId,kind,blob,{seconds,caption:kind==='imagem'?text:''});if(kind==='imagem')setText('');await pull()}catch(err){setError(errorText(err,'Não foi possível enviar.'))}finally{setBusy(false)}}
 const recorder=useRecorder((blob,seconds)=>void sendMedia('audio',blob,seconds))
 const fileRef=useRef<HTMLInputElement>(null)
 return <section aria-label={'Conversa com '+title} className="space-y-3">
  <div className="flex items-center gap-3"><Button type="button" variant="outline" onClick={onBack} aria-label="Voltar para as conversas"><ArrowLeft aria-hidden="true" className="h-4 w-4"/></Button><h2 className="text-xl font-extrabold">{title}</h2></div>
  <div className="max-h-[60vh] min-h-[40vh] space-y-2 overflow-y-auto rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4" aria-live="polite">
   {!messages.length&&<p className="text-sm text-[#626274]">Comece a conversa. Seja breve e cordial; não compartilhe senhas ou dados de cartão.</p>}
   {messages.map(m=><div key={m.message_id} className={'flex '+(m.mine?'justify-end':'justify-start')}><div className={'max-w-[80%] rounded-[8px_16px_8px_16px] px-3 py-2 '+(m.mine?'bg-[#a5ce41] text-[#33325a]':'bg-[#eeedf4]')}>
    {!m.mine&&<p className="text-xs font-bold">{m.sender_label}</p>}
    {m.attachment?.kind==='audio'&&<ChatAudio att={m.attachment}/>}
    {m.attachment?.kind==='imagem'&&<ChatImage att={m.attachment} alt={defaultBody.test(m.body)?'Imagem enviada':m.body}/>}
    {(!m.attachment||!defaultBody.test(m.body))&&<p className="whitespace-pre-line break-words">{m.body}</p>}<p className="text-right text-xs opacity-70">{when(m.created_at)}</p></div></div>)}
   <div ref={bottom}/>
  </div>
  {error&&<p role="alert">{error}</p>}
  {recorder.error&&<p role="alert">{recorder.error}</p>}
  {canSend&&recorder.recording?<div className="flex items-center gap-2 rounded-md border border-[#b42318] bg-red-50 p-2" role="status">
   <span className="h-3 w-3 animate-pulse rounded-full bg-[#b42318]" aria-hidden="true"/><span className="flex-1 font-bold tabular-nums">Gravando {mmss(recorder.seconds)} <span className="font-normal text-[#626274]">(até {mmss(CHAT_AUDIO_MAX_SECONDS)})</span></span>
   <Button type="button" variant="outline" onClick={()=>recorder.stop(false)}><X aria-hidden="true" className="mr-1 h-4 w-4"/>Cancelar</Button>
   <Button type="button" onClick={()=>recorder.stop(true)}><Square aria-hidden="true" className="mr-1 h-4 w-4"/>Enviar áudio</Button></div>
  :canSend?<form className="flex gap-2" onSubmit={e=>{e.preventDefault();if(text.trim())void send()}}>
   <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void sendMedia('imagem',f)}}/>
   <div className="flex flex-col gap-1"><Button type="button" variant="outline" disabled={busy} aria-label="Gravar mensagem de voz" title="Gravar áudio" onClick={()=>void recorder.start()}><Mic aria-hidden="true" className="h-4 w-4"/></Button>
    <Button type="button" variant="outline" disabled={busy} aria-label="Enviar imagem" title="Enviar imagem (o texto escrito vai como legenda)" onClick={()=>fileRef.current?.click()}><ImagePlus aria-hidden="true" className="h-4 w-4"/></Button></div>
   <label className="sr-only" htmlFor="chat-text">Mensagem</label>
   <textarea id="chat-text" rows={2} maxLength={2000} value={text} onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();if(text.trim())void send()}}} placeholder="Escreva uma mensagem" className="min-h-11 flex-1 rounded-md border p-2" disabled={busy}/>
   <Button type="submit" disabled={busy||!text.trim()} aria-label="Enviar"><Send aria-hidden="true" className="h-4 w-4"/></Button>
  </form>:<p className="text-sm text-[#626274]">Esta conversa foi encerrada porque o acompanhamento terminou. O histórico continua disponível.</p>}
 </section>
}

// Admin: procura um aluno ou profissional pelo nome para iniciar uma conversa de suporte.
function AdminNewChat({owner,onPick}:{owner:string,onPick:(id:string)=>void}){
 const [query,setQuery]=useState(''),[rows,setRows]=useState<{id:string,name:string,role:string}[]>([]),[error,setError]=useState('')
 async function search(){setError('');try{const found=await readAdminParticipantOverview(owner,1,query.trim());setRows(found.map(r=>({id:r.participant_id,name:r.display_name,role:r.participant_role==='profissional'?'Profissional':'Aluno'})))}catch(err){setError(errorText(err,'Busca indisponível.'))}}
 return <div className="space-y-2 rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4">
  <form className="flex gap-2" onSubmit={e=>{e.preventDefault();void search()}}><label className="flex-1"><span className="text-sm font-semibold">Nova conversa com aluno ou profissional</span><Input placeholder="Digite o nome" maxLength={120} value={query} onChange={e=>setQuery(e.target.value)}/></label><Button type="submit" className="self-end" aria-label="Buscar"><Search aria-hidden="true" className="h-4 w-4"/></Button></form>
  {error&&<p role="alert">{error}</p>}
  {rows.length>0&&<ul className="space-y-1">{rows.map(r=><li key={r.id} className="flex items-center justify-between gap-2"><span>{r.name} <span className="text-sm text-[#626274]">· {r.role}</span></span><Button type="button" variant="outline" onClick={()=>onPick(r.id)}>Conversar</Button></li>)}</ul>}
 </div>
}
