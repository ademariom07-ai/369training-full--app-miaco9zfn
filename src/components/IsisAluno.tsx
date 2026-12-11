import React,{useEffect,useRef,useState} from 'react'
import {Mic,MicOff,Search,Send} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {RoutineDisplay} from '@/components/Routines'
import {ShowcaseView} from '@/components/Showcase'
import {AiUsage} from '@/components/Plans'
import {IsisAvatar,speechCtor,type Recognition} from '@/components/Isis'
import {ASSISTANT_NAME,type IsisMessage} from '@/lib/supabase/isis'
import {askStudentIsis,matchModeLabels,matchProfessionals,myHealthCheck,myMatchPreferences,myWeeklyRoutines,saveHealthCheck,shiftLabels,
 type HealthStatus,type Match,type MatchAnswers,type MatchMode,type Shift,type StudentResult,type WeeklyRoutine} from '@/lib/supabase/isisAluno'
import {modalities,modeLabels,type Modality} from '@/lib/supabase/showcase'
import {parqQuestions} from '@/lib/supabase/aiRoutine'
import {listRoutines,publishRoutine,type Routine} from '@/lib/supabase/routines'
import {myPlan,type MyPlan} from '@/lib/supabase/plans'
import {deletePlannerEvent} from '@/lib/supabase/planner'
import {bookAppointment,modeLabels as serviceModes,money,type ServiceMode} from '@/lib/supabase/agenda'
import {BookedNext} from '@/components/Agenda'
import {REMINDERS} from '@/lib/planner'

// Ísis do aluno: busca por compatibilidade (todos os planos), treino por voz (Básico em diante),
// dieta a partir dos treinos e rotina da semana com o Radar 369 (Pro e Premium); marca compromissos no planner (todos os planos).
const card='rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4'
const errorText=(err:unknown,fallback:string)=>err instanceof Error&&err.message?err.message:fallback
const chip=(active:boolean)=>'min-h-11 rounded-full border px-3 py-2 text-sm '+(active?'border-[#33325a] bg-[#33325a] text-[#f7f6f2]':'border-[#dddee4] bg-white')
type Turn=IsisMessage&{results?:StudentResult[]}
const storeKey=(owner:string)=>'isis-aluno:'+owner
function loadTurns(owner:string):Turn[]{try{const v=JSON.parse(sessionStorage.getItem(storeKey(owner))||'[]');return Array.isArray(v)?v.slice(-30):[]}catch{return []}}
function saveTurns(owner:string,turns:Turn[]){try{sessionStorage.setItem(storeKey(owner),JSON.stringify(turns.slice(-30)))}catch{/* sem armazenamento */}}
const DAY_LABEL:Record<string,string>={seg:'Segunda',ter:'Terça',qua:'Quarta',qui:'Quinta',sex:'Sexta',sab:'Sábado',dom:'Domingo'}
const br=(iso:string)=>`${iso.slice(8,10)}/${iso.slice(5,7)}`

// ===================== Busca por compatibilidade =====================
export function MatchSearch({onOpen}:{onOpen:(id:string)=>void}){
 const [a,setA]=useState<MatchAnswers>({city:'',modality:null,goal:'',shift:null,mode:null}),[rows,setRows]=useState<Match[]|null>(null)
 const [busy,setBusy]=useState(false),[error,setError]=useState('')
 useEffect(()=>{let live=true;myMatchPreferences().then(p=>{if(live)setA(p)}).catch(()=>undefined);return()=>{live=false}},[])
 async function search(e?:React.FormEvent){e?.preventDefault();setBusy(true);setError('')
  try{setRows(await matchProfessionals(a))}catch(err){setError(errorText(err,'Não foi possível buscar.'))}finally{setBusy(false)}}
 return <section aria-label="Encontre seu profissional ideal" className={card+' space-y-3'}>
  <div><h3 className="text-lg font-extrabold">Encontre seu profissional ideal</h3><p className="text-sm text-[#626274]">Responda 5 perguntas e a {ASSISTANT_NAME} mostra quem combina mais com você. Grátis em todos os planos.</p></div>
  <form className="space-y-3" onSubmit={e=>void search(e)}>
   <label className="block text-sm font-semibold">1. Sua cidade<Input value={a.city} maxLength={80} placeholder="Ex.: São Paulo" onChange={e=>setA({...a,city:e.target.value})}/></label>
   <fieldset><legend className="text-sm font-semibold">2. Área</legend><div className="mt-1 flex flex-wrap gap-2">
    <button type="button" className={chip(a.modality===null)} aria-pressed={a.modality===null} onClick={()=>setA({...a,modality:null})}>Qualquer</button>
    {(Object.keys(modalities) as Modality[]).map(m=><button key={m} type="button" className={chip(a.modality===m)} aria-pressed={a.modality===m} onClick={()=>setA({...a,modality:m})}>{modalities[m]}</button>)}</div></fieldset>
   <label className="block text-sm font-semibold">3. Seu objetivo<Input value={a.goal} maxLength={200} placeholder="Ex.: emagrecer, ganhar massa, voltar a correr, aliviar dor nas costas" onChange={e=>setA({...a,goal:e.target.value})}/></label>
   <fieldset><legend className="text-sm font-semibold">4. Turno</legend><div className="mt-1 flex flex-wrap gap-2">
    <button type="button" className={chip(a.shift===null)} aria-pressed={a.shift===null} onClick={()=>setA({...a,shift:null})}>Qualquer</button>
    {(Object.keys(shiftLabels) as Shift[]).map(s=><button key={s} type="button" className={chip(a.shift===s)} aria-pressed={a.shift===s} onClick={()=>setA({...a,shift:s})}>{shiftLabels[s]}</button>)}</div></fieldset>
   <fieldset><legend className="text-sm font-semibold">5. Formato</legend><div className="mt-1 flex flex-wrap gap-2">
    <button type="button" className={chip(a.mode===null)} aria-pressed={a.mode===null} onClick={()=>setA({...a,mode:null})}>Qualquer</button>
    {(Object.keys(matchModeLabels) as MatchMode[]).map(m=><button key={m} type="button" className={chip(a.mode===m)} aria-pressed={a.mode===m} onClick={()=>setA({...a,mode:m})}>{matchModeLabels[m]}</button>)}</div></fieldset>
   <Button type="submit" disabled={busy}><Search aria-hidden="true" className="mr-1 h-4 w-4"/>{busy?'Buscando…':'Ver quem combina comigo'}</Button>
  </form>
  {error&&<p role="alert">{error}</p>}
  {rows&&(rows.length?<ol className="space-y-2" aria-label="Profissionais compatíveis">{rows.map(m=><li key={m.professional_id}>
   <button type="button" onClick={()=>onOpen(m.professional_id)} className="w-full rounded-[12px_24px_12px_24px] border border-[#dddee4] p-3 text-left hover:border-[#a5ce41]">
    <span className="flex items-center justify-between gap-2"><span className="font-bold">{m.display_name}</span><span className="shrink-0 rounded-full bg-[#f4f9e8] px-2 py-0.5 text-sm font-extrabold text-[#33325a]">{m.score}% compatível</span></span>
    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true"><span className="block h-full bg-[#a5ce41]" style={{width:m.score+'%'}}/></span>
    {m.headline&&<span className="mt-1 block text-sm">{m.headline}</span>}
    <span className="block text-sm text-[#626274]">{m.modalities.map(x=>modalities[x]).join(' · ')}{m.city?` · ${m.city}${m.uf?'/'+m.uf:''}`:''}{m.modes.length?` · ${m.modes.map(x=>modeLabels[x as 'online']||x).join(' e ')}`:''}</span>
    {m.rating!==null&&m.reviews>0&&<span className="block text-sm">★ {m.rating.toFixed(1).replace('.',',')} ({m.reviews})</span>}
    {m.reasons.length>0&&<span className="mt-1 flex flex-wrap gap-1">{m.reasons.map(r=><span key={r} className="rounded-full border border-[#a5ce41] px-2 py-0.5 text-xs">✓ {r}</span>)}</span>}
    {m.link_state&&<span className="mt-1 block text-xs font-semibold">{m.link_state==='active'?'Seu profissional':'Pedido enviado'}</span>}
   </button></li>)}</ol>
   :<p>Ninguém com tudo isso ainda. Tente "Qualquer" no turno ou no formato, ou "Online".</p>)}
 </section>
}

// ===================== Questionário de saúde =====================
export function HealthCheck({onDone}:{onDone:(s:HealthStatus)=>void}){
 const [ans,setAns]=useState<(boolean|null)[]>(Array(7).fill(null)),[busy,setBusy]=useState(false),[error,setError]=useState('')
 async function save(){setBusy(true);setError('');try{const a=ans as boolean[];await saveHealthCheck(a);onDone(a.some(Boolean)?'procure_profissional':'liberado')}catch(err){setError(errorText(err,'Não foi possível salvar.'))}finally{setBusy(false)}}
 return <div className={card+' space-y-3'} role="group" aria-label="Questionário de saúde">
  <p className="font-bold">Antes do treino: 7 perguntas rápidas de saúde</p>
  <p className="text-sm text-[#626274]">Vale por 12 meses. Se responder "sim" em alguma, o mais seguro é começar com um profissional e liberação médica.</p>
  <ol className="space-y-2">{parqQuestions.map((q,i)=><li key={q} className="space-y-1"><p className="text-sm">{i+1}. {q}</p><div className="flex gap-2">
   {[false,true].map(v=><button key={String(v)} type="button" className={chip(ans[i]===v)} aria-pressed={ans[i]===v} onClick={()=>setAns(x=>x.map((y,j)=>j===i?v:y))}>{v?'Sim':'Não'}</button>)}</div></li>)}</ol>
  {error&&<p role="alert">{error}</p>}
  <Button type="button" disabled={busy||ans.some(a=>a===null)} onClick={()=>void save()}>Salvar respostas</Button>
 </div>
}

// ===================== Cartões dos resultados =====================
export function WeeklyCard({routine,week}:{routine:WeeklyRoutine,week?:string}){
 return <div className={card+' space-y-2 border-[#a5ce41]'}>
  <p className="font-bold">Rotina da semana{week?` (a partir de ${br(week)})`:''}</p>
  <p className="text-sm">{routine.summary}</p>
  <ul className="space-y-1">{routine.days.map(d=><li key={d.key} className="rounded-lg bg-slate-50 p-2 text-sm"><b>{DAY_LABEL[d.key]||d.key}{d.focus?` — ${d.focus}`:''}</b>
   {d.training&&<span className="block">🏋️ {d.training}</span>}{d.meals&&<span className="block">🍽️ {d.meals}</span>}{d.habits&&<span className="block">💧 {d.habits}</span>}</li>)}</ul>
  {routine.radar.length>0&&<div className="space-y-1"><p className="text-sm font-semibold">Do Radar 369</p>{routine.radar.map(r=><p key={r.title} className="text-sm"><b>{r.title}:</b> {r.tip}</p>)}</div>}
 </div>
}
function PlanCard({result,onUsed}:{result:StudentResult,onUsed:()=>void}){
 const [open,setOpen]=useState(false),[plan,setPlan]=useState<Routine|null>(null),[status,setStatus]=useState(result.status),[busy,setBusy]=useState(false),[error,setError]=useState('')
 useEffect(()=>{if(!open||plan||!result.plan_id)return;listRoutines(null).then(rows=>setPlan(rows.find(r=>r.plan_id===result.plan_id)??null)).catch(err=>setError(errorText(err,'Não foi possível abrir.')))},[open,plan,result])
 async function use(){if(!result.plan_id)return;setBusy(true);setError('');try{setStatus(String(await publishRoutine(result.plan_id)));onUsed()}catch(err){setError(errorText(err,'Não foi possível usar.'))}finally{setBusy(false)}}
 const what=result.kind==='dieta'?'dieta':'treino'
 if(status==='erro')return <p className={card+' border-amber-300 bg-amber-50 text-sm'}>{result.error||'Não foi possível concluir.'}</p>
 return <div className={card+' space-y-2 '+(status==='publicado'?'border-[#a5ce41]':'')}>
  <p className="font-bold">{result.title||(what==='dieta'?'Sua dieta':'Seu treino')} · {status==='publicado'?`✓ Em uso: está em "Meu treino / dieta"`:status==='revisao'?'Enviado para o seu profissional revisar':'Sugestão para você conferir'}</p>
  <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" onClick={()=>setOpen(v=>!v)}>{open?'Fechar':`Ver ${what}`}</Button>
   {status==='rascunho'&&result.plan_id&&<Button type="button" disabled={busy} onClick={()=>void use()}>Usar {what==='dieta'?'esta dieta':'este treino'}</Button>}</div>
  {error&&<p role="alert" className="text-sm">{error}</p>}
  {open&&(plan?<RoutineDisplay routine={plan} logs={[]} canLog={false}/>:!error&&<p role="status">Carregando…</p>)}
 </div>
}
// Compromisso que a Ísis marcou no planner (SQL 77): abrir o dia no planner ou desfazer.
export function openPlannerDay(day:string){
 try{window.history.pushState(null,'','?d='+day+'#agenda');window.dispatchEvent(new PopStateEvent('popstate'))}catch{window.location.assign('/acesso?d='+day+'#agenda')}
 window.scrollTo?.({top:0})
}
function EventCard({result}:{result:StudentResult}){
 const [state,setState]=useState<'ok'|'busy'|'desfeito'>('ok'),[error,setError]=useState('')
 if(result.status==='erro'||!result.day)return <p className={card+' border-amber-300 bg-amber-50 text-sm'}>{result.error||'Não foi possível marcar o compromisso.'}</p>
 async function undo(){if(!result.plan_id)return;setState('busy');setError('');try{await deletePlannerEvent(result.plan_id);setState('desfeito')}catch(err){setState('ok');setError(errorText(err,'Não foi possível desfazer.'))}}
 const when=br(result.day)+(result.time?` às ${result.time}`:' (dia todo)'),alarms=(result.reminders||[]).map(m=>REMINDERS.find(r=>r.min===m)?.label||'').filter(Boolean).join(', ')
 return <div className={card+' space-y-2 '+(state==='desfeito'?'opacity-60':'border-[#a5ce41]')}>
  <p className="font-bold">📅 {state==='desfeito'?'Desfeito: ':'Na sua agenda: '}{result.title||'Compromisso'}</p>
  <p className="text-sm">{when}{alarms?` · lembrete ${alarms}`:''}</p>
  {state!=='desfeito'&&<div className="flex flex-wrap gap-2"><Button type="button" variant="outline" onClick={()=>openPlannerDay(result.day!)}>Ver no planner</Button>
   {result.plan_id&&<Button type="button" variant="outline" disabled={state==='busy'} onClick={()=>void undo()}>Desfazer</Button>}</div>}
  {error&&<p role="alert" className="text-sm">{error}</p>}
 </div>
}
// Atendimento proposto pela Ísis: o aluno confere e confirma (book_appointment com o login dele), depois paga o sinal.
function BookingCard({result}:{result:StudentResult}){
 const b=result.booking,[done,setDone]=useState<{id:string,status:string,deposit:number}|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('')
 if(result.status==='erro'||!b||!result.day)return <p className={card+' border-amber-300 bg-amber-50 text-sm'}>{result.error||'Não foi possível montar o agendamento.'}</p>
 async function confirm(){if(!b||!result.day)return;setBusy(true);setError('')
  try{const r=await bookAppointment({pro:b.pro_id,service:b.service_id,day:result.day,hour:b.hour,note:b.note});setDone({id:r.appointment_id,status:r.status,deposit:r.deposit_cents})}
  catch(err){setError(errorText(err,'Não foi possível agendar.')+' Peça outro horário à Ísis.')}finally{setBusy(false)}}
 const mode=serviceModes[b.mode as ServiceMode]||b.mode
 return <div className={card+' space-y-2 border-[#33325a]'}>
  <p className="font-bold">🗓️ {done?'Agendado! ✓ ':'Agendar com '}{b.pro_name}</p>
  <p className="text-sm"><b>{result.title}</b> · {br(result.day)} às {b.hour}h · {b.duration_min} min{mode?` · ${mode}`:''} · {money(b.price_cents)}</p>
  {!done&&<>{b.deposit_cents>0&&<p className="text-sm">Para garantir o horário, paga-se o sinal de <b>{money(b.deposit_cents)}</b>. O restante é acertado com o profissional.</p>}
   <p className="text-xs text-[#626274]">Cancelamento sem perder o sinal até {b.cancel_hours}h antes.{b.note?` Recado: “${b.note}”.`:''}</p>
   <Button type="button" disabled={busy} onClick={()=>void confirm()}>{busy?'Agendando…':'Confirmar agendamento'}</Button></>}
  {done&&<><BookedNext id={done.id} status={done.status} deposit={done.deposit} info={b.payment_info}/>
   <Button type="button" variant="outline" onClick={()=>openPlannerDay(result.day!)}>Ver no planner</Button></>}
  {error&&<p role="alert" className="text-sm">{error}</p>}
 </div>
}
function ResultCard({result,onUsed}:{result:StudentResult,onUsed:()=>void}){
 if(result.type==='compromisso')return <EventCard result={result}/>
 if(result.type==='atendimento')return <BookingCard result={result}/>
 if(result.type==='rotina')return result.status==='erro'||!result.routine?<p className={card+' border-amber-300 bg-amber-50 text-sm'}>{result.error||'Não foi possível montar a rotina.'}</p>:<WeeklyCard routine={result.routine} week={result.week_start}/>
 return <PlanCard result={result} onUsed={onUsed}/>
}

function suggestionsFor(plan:MyPlan|null){
 const base=['Monta meu treino da semana: 3 dias, 45 minutos, na academia.','Estou sem tempo: treino de 20 minutos em casa, sem equipamento.','Como foi minha semana de treinos?','Marca no meu planner: dentista sexta às 15h, com lembrete 1 hora antes.','Quais horários livres meu profissional tem esta semana?']
 if(plan&&(plan.source==='admin'||plan.features.includes('dieta_ia')))base.push('Monta uma dieta para os dias que eu treino.')
 if(plan&&(plan.source==='admin'||plan.features.includes('rotina_semanal')))base.push('Monta minha rotina da semana com as novidades do Radar.')
 return base
}

export default function IsisAluno({owner,canRequest,onRequest,onChat,onUpgrade,onOpenTraining}:{owner:string,canRequest:boolean,onRequest:(id:string)=>Promise<void>,onChat:(id:string)=>void,onUpgrade:()=>void,onOpenTraining:()=>void}){
 const [plan,setPlan]=useState<MyPlan|null>(null),[health,setHealth]=useState<HealthStatus|null>(null),[weekly,setWeekly]=useState<{week_start:string,routine:WeeklyRoutine}|null>(null)
 const [open,setOpen]=useState<string|null>(null)
 const [turns,setTurns]=useState<Turn[]>(()=>loadTurns(owner)),[text,setText]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const [listening,setListening]=useState(false),rec=useRef<Recognition|null>(null),end=useRef<HTMLDivElement|null>(null)
 const canSpeak=!!speechCtor()
 useEffect(()=>{let live=true
  myPlan(undefined,true).then(p=>{if(live)setPlan(p)}).catch(()=>undefined)
  myHealthCheck().then(h=>{if(live)setHealth(h)}).catch(()=>undefined)
  myWeeklyRoutines().then(w=>{if(live)setWeekly(w[0]??null)}).catch(()=>undefined)
  return()=>{live=false}},[owner])
 useEffect(()=>{saveTurns(owner,turns);if(turns.length)end.current?.scrollIntoView?.({block:'end'})},[owner,turns])
 useEffect(()=>()=>rec.current?.stop(),[])
 const refreshPlan=()=>{myPlan(undefined,true).then(setPlan).catch(()=>undefined)}
 // Grátis sem usos extras: só a busca por compatibilidade.
 const chatOn=!plan||plan.source==='admin'||plan.tier!=='gratis'||plan.ai_credits>0
 async function send(message:string){const content=message.trim();if(!content||busy)return
  const next=[...turns,{role:'user' as const,content}];setTurns(next);setText('');setBusy(true);setError('')
  try{const {reply,results}=await askStudentIsis(next.map(t=>({role:t.role,content:t.content})));setTurns(t=>[...t,{role:'assistant',content:reply,results}])
   const w=results.find(r=>r.type==='rotina'&&r.routine&&r.week_start);if(w)setWeekly({week_start:w.week_start!,routine:w.routine!});refreshPlan()}
  catch(err){setError(errorText(err,`A ${ASSISTANT_NAME} não respondeu.`));setTurns(t=>t.slice(0,-1));setText(content)}
  finally{setBusy(false)}}
 function toggleMic(){if(listening){rec.current?.stop();return}const Ctor=speechCtor();if(!Ctor)return
  const r=new Ctor();r.lang='pt-BR';r.interimResults=false;r.continuous=false
  r.onresult=e=>{const said=Array.from(e.results).map(x=>x[0]?.transcript??'').join(' ').trim();if(said)setText(t=>(t?t+' ':'')+said)}
  r.onend=()=>setListening(false);r.onerror=()=>setListening(false);rec.current=r;setListening(true);r.start()}
 if(open)return <ShowcaseView professionalId={open} disabled={false} canRequest={canRequest} onBack={()=>setOpen(null)} onRequest={onRequest} onChat={onChat}/>
 const match=<MatchSearch onOpen={setOpen}/>
 return <section className="space-y-4" aria-label={`${ASSISTANT_NAME}, sua assistente 369`}>
  <header className="flex items-center gap-3"><IsisAvatar size={48}/><div><h2 className="text-xl font-extrabold">{ASSISTANT_NAME}</h2>
   <p className="text-sm text-[#626274]">Sua assistente 369: encontra o profissional que combina com você, monta seu treino (pode falar pelo microfone), sugere a dieta e organiza sua semana.</p></div></header>
  {plan&&<div className={card+' space-y-2'}><p className="text-sm">Plano <b>{plan.name}</b></p>{chatOn&&<AiUsage plan={plan}/>}<button type="button" className="text-sm underline" onClick={onUpgrade}>Ver planos</button></div>}
  {!chatOn&&<>{match}<div className={card+' space-y-2'}><p className="font-bold">Converse com a {ASSISTANT_NAME}</p>
   <p className="text-sm">Treino por voz a partir do Básico; dieta a partir dos seus treinos e rotina da semana com o Radar 369 no Pro e no Premium.</p>
   <Button type="button" onClick={onUpgrade}>Conhecer os planos</Button></div></>}
  {chatOn&&<>
   {health==='pendente'&&<HealthCheck onDone={setHealth}/>}
   {health==='procure_profissional'&&<p className={card+' border-amber-300 bg-amber-50 text-sm'}>Pelas suas respostas de saúde, o mais seguro é começar com um profissional e liberação médica. A {ASSISTANT_NAME} não monta treino sozinha para você, mas pode ajudar com o resto. Use a busca abaixo para encontrar alguém.</p>}
   <div className="space-y-3" aria-live="polite">
    {!turns.length&&<div className={card+' space-y-2'}><p>Oi! Sou a <b>{ASSISTANT_NAME}</b>. Me diga o que precisa, do seu jeito. Por exemplo:</p>
     <div className="flex flex-wrap gap-2">{suggestionsFor(plan).map(s=><button key={s} type="button" disabled={busy} onClick={()=>void send(s)} className="min-h-11 rounded-[8px_16px_8px_16px] border border-[#a5ce41] bg-white px-3 py-2 text-left text-sm hover:bg-[#f4f9e8]">{s}</button>)}</div></div>}
    {turns.map((t,i)=>t.role==='user'
     ?<p key={i} className="ml-auto max-w-[85%] whitespace-pre-line rounded-[16px_4px_16px_16px] bg-[#33325a] p-3 text-[#f7f6f2]">{t.content}</p>
     :<div key={i} className="flex max-w-[95%] gap-2"><IsisAvatar size={32}/><div className="flex-1 space-y-2"><p className="whitespace-pre-line rounded-[4px_16px_16px_16px] border border-[#dddee4] bg-white p-3">{t.content}</p>
       {t.results?.map((r,j)=><ResultCard key={j+(r.plan_id||r.type)} result={r} onUsed={()=>undefined}/>)}</div></div>)}
    {busy&&<p role="status" className="flex items-center gap-2 text-sm text-[#626274]"><IsisAvatar size={24}/>{ASSISTANT_NAME} está pensando…</p>}
    <div ref={end}/>
   </div>
   {error&&<p role="alert">{error}</p>}
   <form className="flex items-end gap-2" onSubmit={e=>{e.preventDefault();void send(text)}}>
    <label className="flex-1"><span className="sr-only">Mensagem para a {ASSISTANT_NAME}</span>
     <textarea rows={2} maxLength={2000} value={text} disabled={busy} onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();void send(text)}}}
      placeholder={`Ex.: ${ASSISTANT_NAME}, hoje só tenho 30 minutos`} className="block w-full rounded-md border p-2"/></label>
    {canSpeak&&<Button type="button" variant="outline" aria-pressed={listening} aria-label={listening?'Parar de ouvir':'Falar'} disabled={busy} onClick={toggleMic}>{listening?<MicOff aria-hidden="true" className="h-5 w-5"/>:<Mic aria-hidden="true" className="h-5 w-5"/>}</Button>}
    <Button type="submit" aria-label="Enviar" disabled={busy||!text.trim()}><Send aria-hidden="true" className="h-5 w-5"/></Button>
   </form>
   <div className="flex flex-wrap items-center gap-3 text-sm text-[#626274]"><span>Cada mensagem usa 1 uso de IA do seu plano. A {ASSISTANT_NAME} sugere; quem tem profissional recebe a revisão dele.</span>
    <button type="button" className="underline" onClick={onOpenTraining}>Abrir Meu treino / dieta</button>
    {turns.length>0&&<button type="button" className="underline" onClick={()=>{setTurns([]);setError('')}}>Nova conversa</button>}</div>
   {weekly&&<WeeklyCard routine={weekly.routine} week={weekly.week_start}/>}
   {match}
  </>}
 </section>
}
