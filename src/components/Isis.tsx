import React,{useEffect,useRef,useState} from 'react'
import {Mic,MicOff,Send} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {RoutineDisplay} from '@/components/Routines'
import {AGENDA_ACTIONS,CRM_ACTIONS,ASSISTANT_NAME,askIsis,type IsisMessage,type IsisResult} from '@/lib/supabase/isis'
import {listRoutines,publishRoutine,type Routine} from '@/lib/supabase/routines'
import {crmLog} from '@/lib/supabase/crm'
import {openChat,sendChat} from '@/lib/supabase/chat'
import type {ParticipantLink} from '@/lib/supabase/participantLinks'

const card='rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4'
const errorText=(err:unknown,fallback:string)=>err instanceof Error&&err.message?err.message:fallback
type Turn=IsisMessage&{results?:IsisResult[]}
const storeKey=(owner:string)=>'isis:'+owner
function loadTurns(owner:string):Turn[]{try{const v=JSON.parse(sessionStorage.getItem(storeKey(owner))||'[]');return Array.isArray(v)?v.slice(-30):[]}catch{return []}}
function saveTurns(owner:string,turns:Turn[]){try{sessionStorage.setItem(storeKey(owner),JSON.stringify(turns.slice(-30)))}catch{/* sem armazenamento */}}

// Ditado por voz do navegador (Chrome/Android/Edge/Safari), quando existir.
export type Recognition={lang:string,interimResults:boolean,continuous:boolean,start:()=>void,stop:()=>void,onresult:((e:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void)|null,onend:(()=>void)|null,onerror:(()=>void)|null}
export const speechCtor=()=>typeof window==='undefined'?null:((window as unknown as {SpeechRecognition?:new()=>Recognition,webkitSpeechRecognition?:new()=>Recognition}).SpeechRecognition??(window as unknown as {webkitSpeechRecognition?:new()=>Recognition}).webkitSpeechRecognition??null)

export function IsisAvatar({size=40}:{size?:number}){
 return <span aria-hidden="true" className="inline-flex shrink-0 items-center justify-center rounded-[10px_20px_10px_20px] bg-[#33325a] font-extrabold text-[#a5ce41]" style={{width:size,height:size,fontSize:size*0.42}}>9</span>
}

function AgendaResult({result}:{result:IsisResult}){
 const label=result.type==='agendar'?'Agendado':result.type==='cancelar_agendamento'?'Cancelado':'Agenda atualizada'
 if(result.status==='erro')return <p className={card+' border-amber-300 bg-amber-50 text-sm'}><b>{result.student_name}:</b> {result.error||'não foi possível concluir.'}</p>
 return <p className={card+' border-[#a5ce41] text-sm'}><b>✓ {label}</b>{result.type!=='liberar_dia'&&<> · {result.student_name}</>} · {result.summary}</p>
}

// CRM: mensagem pronta (o envio pelo WhatsApp é sempre do profissional) ou alteração feita no contato.
export function CrmResult({result,canChat=false,onChat}:{result:IsisResult,canChat?:boolean,onChat?:(id:string)=>void}){
 const [text,setText]=useState(result.message||''),[copied,setCopied]=useState(false),[sent,setSent]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('')
 if(result.status==='erro')return <p className={card+' border-amber-300 bg-amber-50 text-sm'}><b>{result.student_name}:</b> {result.error||'não foi possível concluir.'}</p>
 if(result.type!=='crm_mensagem'&&result.type!=='aluno_mensagem')return <p className={card+' border-[#a5ce41] text-sm'}><b>✓ CRM</b> · {result.student_name} · {result.summary}</p>
 const body=text.trim()
 // O link do WhatsApp acompanha o texto revisado pelo profissional.
 const wa=result.whatsapp&&body?result.whatsapp.split('?')[0]+'?text='+encodeURIComponent(body):null
 const log=(how:'whatsapp'|'nota',note:string)=>{if(result.contact_id)void crmLog(result.contact_id,how,note.slice(0,1000)).catch(()=>undefined)}
 async function copy(){try{await navigator.clipboard.writeText(body);setCopied(true)}catch{setCopied(false)}}
 async function sendApp(){
  if(!result.student_id||!body)return
  setBusy(true);setError('')
  try{await sendChat(await openChat(result.student_id),body);setSent('app');log('nota','Mensagem enviada no chat do app: '+body)}
  catch(err){setError(errorText(err,'Não foi possível enviar no chat.'))}finally{setBusy(false)}
 }
 return <div className={card+' space-y-2'+(sent?' border-[#a5ce41]':'')}>
  <p className="font-bold">Mensagem para {result.student_name}{sent==='app'?' · ✓ Enviada no chat do app':sent==='whatsapp'?' · ✓ Aberta no WhatsApp':''}</p>
  <label className="block text-xs text-slate-600">Confira e ajuste antes de enviar
   <textarea aria-label={'Mensagem para '+result.student_name} value={text} maxLength={2000} rows={Math.min(8,Math.max(3,Math.ceil(text.length/60)))} onChange={e=>{setText(e.target.value);setCopied(false)}} className="mt-1 w-full rounded-lg border bg-slate-50 p-2 text-sm text-slate-900"/>
  </label>
  <div className="flex flex-wrap gap-2">
   {canChat&&result.student_id&&<Button type="button" disabled={busy||!body||sent==='app'} onClick={()=>void sendApp()}>{sent==='app'?'✓ Enviada no chat':'Enviar no chat do app'}</Button>}
   {wa?<a href={wa} target="_blank" rel="noopener noreferrer" onClick={()=>{setSent(v=>v||'whatsapp');log('whatsapp',body)}} className="inline-flex h-10 items-center rounded-md bg-[#25D366] px-4 text-sm font-bold text-white">Enviar pelo WhatsApp</a>
    :!canChat&&<span className="self-center text-sm text-slate-600">Contato sem telefone no CRM.</span>}
   <Button type="button" variant="outline" disabled={!body} onClick={()=>void copy()}>{copied?'Copiada':'Copiar'}</Button>
   {sent==='app'&&onChat&&result.student_id&&<Button type="button" variant="outline" onClick={()=>onChat(result.student_id!)}>Abrir conversa</Button>}
  </div>
  {error&&<p role="alert" className="text-sm">{error}</p>}
 </div>
}

function ResultCard({result,onChanged,canChat,onChat}:{result:IsisResult,onChanged:()=>void,canChat:boolean,onChat?:(id:string)=>void}){
 if(CRM_ACTIONS.includes(result.type))return <CrmResult result={result} canChat={canChat} onChat={onChat}/>
 if(AGENDA_ACTIONS.includes(result.type))return <AgendaResult result={result}/>
 return <PlanResult result={result} onChanged={onChanged}/>
}
function PlanResult({result,onChanged}:{result:IsisResult,onChanged:()=>void}){
 const [open,setOpen]=useState(false),[plan,setPlan]=useState<Routine|null>(null),[status,setStatus]=useState(result.status),[busy,setBusy]=useState(false),[error,setError]=useState('')
 useEffect(()=>{if(!open||plan||!result.plan_id||!result.student_id)return;listRoutines(result.student_id).then(rows=>setPlan(rows.find(r=>r.plan_id===result.plan_id)??null)).catch(err=>setError(errorText(err,'Não foi possível abrir.')))},[open,plan,result])
 async function send(){if(!result.plan_id)return;setBusy(true);setError('');try{setStatus(await publishRoutine(result.plan_id));onChanged()}catch(err){setError(errorText(err,'Não foi possível enviar.'))}finally{setBusy(false)}}
 const sent=status==='publicado'
 if(status==='erro')return <p className={card+' border-amber-300 bg-amber-50 text-sm'}><b>{result.student_name}:</b> {result.error||'não foi possível concluir.'}</p>
 return <div className={card+' space-y-2 '+(sent?'border-[#a5ce41]':'')}>
  <p className="font-bold">{result.student_name} · {sent?'✓ Enviado — o aluno já vê no celular':status==='revisao'?'Em revisão':'Rascunho para você validar'}</p>
  {result.summary&&<p className="text-sm">{result.summary}</p>}
  <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" onClick={()=>setOpen(v=>!v)}>{open?'Fechar':result.kind==='dieta'?'Ver dieta':'Ver treino'}</Button>
   {!sent&&result.plan_id&&<Button type="button" disabled={busy} onClick={()=>void send()}>Enviar para o aluno</Button>}</div>
  {error&&<p role="alert" className="text-sm">{error}</p>}
  {open&&(plan?<div className="space-y-2"><p className="font-extrabold">{plan.title}</p><RoutineDisplay routine={plan} logs={[]} canLog={false}/></div>:!error&&<p role="status">Carregando…</p>)}
 </div>
}

// Profissional conversa com a Ísis para criar, ajustar e enviar treinos.
const intro:Record<string,string>={
 educacao_fisica:'Ela monta e ajusta os treinos dos seus alunos usando os registros deles e o Radar 369, e cuida da sua agenda. Você valida, ela envia.',
 fisioterapia:'Ela monta programas de exercícios terapêuticos a partir da dor e dos registros de cada aluno, usa o Radar 369 e cuida da sua agenda. Você valida, ela envia.',
 artes_marciais:'Ela monta sessões com técnica, condicionamento e força complementar, usa o Radar 369 e cuida da sua agenda. Você valida, ela envia.',
 nutricao:'Ela monta e ajusta as dietas por refeição dos seus pacientes, considera os treinos registrados, usa o Radar 369 e cuida da sua agenda. Você valida, ela envia.',
 psicologia:'Ela organiza sua agenda, prepara mensagens de acompanhamento e ideias de conteúdo, acompanha a adesão dos alunos e traz os estudos do Radar 369. Sem diagnóstico: quem decide é você.',
}
function suggestionsFor(area:string,first?:string){
 const who=first||'meu aluno'
 const agenda=['Escreve uma mensagem para cada aluno parado ou com dor, para eu mandar no chat.','Libera sábado das 8h às 12h.','Organiza minha agenda da semana: o que você sugere?','Quem do meu CRM está sumido? Escreve uma mensagem para cada um.','Quais retornos e aniversários tenho esta semana?']
 if(area==='nutricao')return [`Monta a dieta de ${who} com 5 refeições. Usa os registros de treino dele(a).`,'O que o Radar 369 trouxe de novo em nutrição?',`Agenda ${who} na quinta às 8h.`,...agenda]
 if(area==='psicologia')return ['Quem está parado ou desmotivado nos treinos?',`Escreve uma mensagem de acompanhamento para ${who}.`,'Ideias de conteúdo sobre ansiedade e exercício (use o Radar).',...agenda]
 if(area==='fisioterapia')return [`Monta o programa de exercícios de ${who} para a dor lombar relatada.`,'Algum aluno relatou dor? O que você sugere ajustar?','O que o Radar 369 trouxe de novo em fisioterapia?',...agenda]
 if(area==='artes_marciais')return [`Monta a sessão da semana de ${who}: técnica, rounds e força.`,'Quem está evoluindo e quem está parado?','O que o Radar 369 trouxe de novo?',...agenda]
 return [`Cria o treino da semana de ${who}. Usa os registros dele(a) e me traz para eu validar.`,'Quem está evoluindo e quem está parado?','O que o Radar 369 trouxe de novo? Dá para usar nos treinos?',`Agenda ${who} na quinta às 7h.`,...agenda]
}

export default function Isis({owner,links,onOpenPlans,onChat,specialty='educacao_fisica',draft='',onDraftUsed}:{owner:string,links:ParticipantLink[],onOpenPlans:()=>void,onChat?:(id:string)=>void,specialty?:string|null,draft?:string,onDraftUsed?:()=>void}){
 const area=specialty||'educacao_fisica'
 const students=links.filter(l=>l.state==='active')
 const [turns,setTurns]=useState<Turn[]>(()=>loadTurns(owner)),[text,setText]=useState(draft),[busy,setBusy]=useState(false),[error,setError]=useState('')
 // Texto sugerido por outra tela (ex.: "Pedir resumo à Ísis" nos check-ins): fica no campo para o profissional revisar e enviar.
 useEffect(()=>{if(draft)onDraftUsed?.()},[draft,onDraftUsed])
 const [listening,setListening]=useState(false),rec=useRef<Recognition|null>(null),end=useRef<HTMLDivElement|null>(null)
 const canSpeak=!!speechCtor()
 useEffect(()=>{saveTurns(owner,turns);end.current?.scrollIntoView?.({block:'end'})},[owner,turns])
 useEffect(()=>()=>rec.current?.stop(),[])
 const first=students[0]?.participant_name?.split(' ')[0]
 const suggestions=suggestionsFor(area,first)
 async function send(message:string){const content=message.trim();if(!content||busy)return
  const next=[...turns,{role:'user' as const,content}];setTurns(next);setText('');setBusy(true);setError('')
  try{const {reply,results}=await askIsis(next.map(t=>({role:t.role,content:t.content})));setTurns(t=>[...t,{role:'assistant',content:reply,results}])}
  catch(err){setError(errorText(err,`A ${ASSISTANT_NAME} não respondeu.`));setTurns(t=>t.slice(0,-1));setText(content)}
  finally{setBusy(false)}}
 function toggleMic(){if(listening){rec.current?.stop();return}const Ctor=speechCtor();if(!Ctor)return
  const r=new Ctor();r.lang='pt-BR';r.interimResults=false;r.continuous=false
  r.onresult=e=>{const said=Array.from(e.results).map(x=>x[0]?.transcript??'').join(' ').trim();if(said)setText(t=>(t?t+' ':'')+said)}
  r.onend=()=>setListening(false);r.onerror=()=>setListening(false);rec.current=r;setListening(true);r.start()}
 return <section className="space-y-4" aria-label={`${ASSISTANT_NAME}, assistente 369`}>
  <header className="flex items-center gap-3"><IsisAvatar size={48}/><div><h2 className="text-xl font-extrabold">{ASSISTANT_NAME}</h2><p className="text-sm text-[#626274]">Sua assistente 369. {intro[area]||intro.educacao_fisica}</p></div></header>
  {!students.length&&<p className={card}>Quando você aceitar um aluno em "Meus alunos", a {ASSISTANT_NAME} poderá trabalhar com os registros dele. A agenda e o Radar já funcionam.</p>}
  <div className="space-y-3" aria-live="polite">
   {!turns.length&&<div className={card+' space-y-2'}><p>Oi! Sou a <b>{ASSISTANT_NAME}</b>. Me diga o que precisa, do seu jeito. Por exemplo:</p>
    <div className="flex flex-wrap gap-2">{suggestions.map(s=><button key={s} type="button" disabled={busy} onClick={()=>void send(s)} className="min-h-11 rounded-[8px_16px_8px_16px] border border-[#a5ce41] bg-white px-3 py-2 text-left text-sm hover:bg-[#f4f9e8]">{s}</button>)}</div></div>}
   {turns.map((t,i)=>t.role==='user'
    ?<p key={i} className="ml-auto max-w-[85%] whitespace-pre-line rounded-[16px_4px_16px_16px] bg-[#33325a] p-3 text-[#f7f6f2]">{t.content}</p>
    :<div key={i} className="flex max-w-[95%] gap-2"><IsisAvatar size={32}/><div className="flex-1 space-y-2"><p className="whitespace-pre-line rounded-[4px_16px_16px_16px] border border-[#dddee4] bg-white p-3">{t.content}</p>
      {t.results?.map((r,j)=><ResultCard key={j+(r.plan_id||'')} result={r} onChanged={()=>{}} canChat={!!r.student_id&&students.some(l=>l.student_id===r.student_id)} onChat={onChat}/>)}</div></div>)}
   {busy&&<p role="status" className="flex items-center gap-2 text-sm text-[#626274]"><IsisAvatar size={24}/>{ASSISTANT_NAME} está pensando…</p>}
   <div ref={end}/>
  </div>
  {error&&<p role="alert">{error}</p>}
  <form className="flex items-end gap-2" onSubmit={e=>{e.preventDefault();void send(text)}}>
   <label className="flex-1"><span className="sr-only">Mensagem para a {ASSISTANT_NAME}</span>
    <textarea rows={2} maxLength={2000} value={text} disabled={busy} onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();void send(text)}}}
     placeholder={`Ex.: ${ASSISTANT_NAME}, tira o levantamento terra dessa semana`} className="block w-full rounded-md border p-2"/></label>
   {canSpeak&&<Button type="button" variant="outline" aria-pressed={listening} aria-label={listening?'Parar de ouvir':'Falar'} disabled={busy} onClick={toggleMic}>{listening?<MicOff aria-hidden="true" className="h-5 w-5"/>:<Mic aria-hidden="true" className="h-5 w-5"/>}</Button>}
   <Button type="submit" aria-label="Enviar" disabled={busy||!text.trim()}><Send aria-hidden="true" className="h-5 w-5"/></Button>
  </form>
  <div className="flex flex-wrap items-center gap-3 text-sm text-[#626274]"><span>A {ASSISTANT_NAME} sugere; você revisa antes de enviar.{area!=='psicologia'&&' Os planos também ficam em "Treinos e dietas".'} Agendamentos aparecem em "Minha agenda".</span>
   {area!=='psicologia'&&<button type="button" className="underline" onClick={onOpenPlans}>Abrir Treinos e dietas</button>}
   {turns.length>0&&<button type="button" className="underline" onClick={()=>{setTurns([]);setError('')}}>Nova conversa</button>}</div>
 </section>
}
