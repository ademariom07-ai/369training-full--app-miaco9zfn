import React,{useEffect,useState} from 'react'
import {CalendarDays,ClipboardCheck,CreditCard,Sparkles,UserRound} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {applyWeek,currentWeek} from '@/lib/periodization'
import {dayKeys,dayLabels,dayShort,hasWorkoutDraft,publishRoutine,todayInfo,type DayKey,type Kind,type Routine,type TrainingDay} from '@/lib/supabase/routines'
import {dayLabel,money,myAppointments,spDay,timeLabel,type MyAppointment} from '@/lib/supabase/agenda'
import {PendingReviews,packageLine,useMyPackage} from '@/components/Coaching'
import {listCoachingCharges,myPendingCheckins,type CoachingCharge,type PendingCheckin} from '@/lib/supabase/routineAutomation'

// Blocos do "Meu treino" do aluno (fase 1 da revisão do fluxo): de onde vem o plano, o treino de hoje no topo,
// os outros planos (rascunhos e em revisão) e o resumo do acompanhamento com o profissional.
const card='rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4'
const errorText=(err:unknown,fallback:string)=>err instanceof Error&&err.message?err.message:fallback
export const fromPro=(r:Routine)=>r.source!=='ia_aluno'

// Selo de origem: verde = do profissional; roxo = feito pelo aluno com a Ísis.
export function OriginBadge({routine}:{routine:Routine}){
 if(fromPro(routine))return <span className="inline-flex items-center gap-1 rounded-full bg-[#eef6dc] px-3 py-1 text-xs font-bold text-[#3d5410]"><UserRound aria-hidden="true" className="h-3.5 w-3.5"/>Do seu profissional · {routine.author_name}{routine.source==='ia_profissional'?' (com apoio de IA)':''}</span>
 return <span className="inline-flex items-center gap-1 rounded-full bg-[#efeafd] px-3 py-1 text-xs font-bold text-[#4b2f9c]"><Sparkles aria-hidden="true" className="h-3.5 w-3.5"/>Feito por você com a Ísis</span>
}

// Próximo dia com treino a partir de amanhã (para o dia de descanso).
export function nextTrainingDay(days:TrainingDay[],today:DayKey):TrainingDay|null{
 const i=dayKeys.indexOf(today)
 for(let n=1;n<=7;n++){const k=dayKeys[(i+n)%7];const d=days.find(x=>x.key===k);if(d)return d}
 return null
}

// Card "Hoje": o treino do dia com o botão de começar logo no topo.
export function TodayCard({routine,logs,onStart}:{routine:Routine,logs:{day_key:string,done_on:string}[],onStart:(day:TrainingDay)=>void}){
 if(!('days' in routine.structure)||!routine.structure.days.length)return null
 const t=todayInfo(),days=routine.structure.days,weeks=routine.structure.weeks
 const wk=weeks?currentWeek(weeks,t.iso):null
 const raw=days.find(d=>d.key===t.day)
 if(!raw){const next=nextTrainingDay(days,t.day)
  return <section className={card+' space-y-2 border-[#a5ce41] bg-[#f7fbef]'} aria-label="Treino de hoje">
   <p className="text-lg font-extrabold">Hoje é dia de descanso 😌</p>
   <p className="text-sm">Descansar também faz parte do resultado: os músculos se recuperam e ficam mais fortes.</p>
   {next&&<><p className="text-sm">Próximo treino: <b>{dayLabels[next.key]} · {next.name}</b></p>
    <Button type="button" variant="outline" onClick={()=>onStart(applyWeek(next,wk?.week))}>Adiantar: começar {next.name}</Button></>}
  </section>}
 const day=applyWeek(raw,wk?.week),done=logs.some(l=>l.day_key===day.key&&l.done_on===t.iso),draft=hasWorkoutDraft(routine.plan_id,day.key)
 return <section className={card+' space-y-3 '+(done?'border-[#a5ce41] bg-[#f7fbef]':'border-[#33325a]')} aria-label="Treino de hoje">
  <div><p className="text-xs font-bold uppercase tracking-wide text-[#626274]">Hoje · {dayShort[day.key]}</p>
   <p className="text-xl font-extrabold">{day.name}</p>
   <p className="text-sm text-[#626274]">{day.items.length} exercício{day.items.length===1?'':'s'}{wk?.week?` · semana ${wk.index+1} de ${weeks!.list.length}`:''}</p></div>
  {done?<p className="font-bold text-[#3d5410]">✓ Você já treinou hoje. Mandou bem!</p>
   :<Button type="button" className="w-full !py-6 text-lg" onClick={()=>onStart(day)}>{draft?'▶ Continuar treino de hoje':'▶ Começar treino de hoje'}</Button>}
  <p className="text-xs text-[#626274]">Os exercícios de cada dia estão logo abaixo, com vídeo e animação.</p>
 </section>
}

// Outros planos do tipo: rascunhos do aluno e os que estão com o profissional para revisão.
export function MyPlans({rows,kind,active,onChanged,onIsis,onForm}:{rows:Routine[],kind:Kind,active:Routine|undefined,onChanged:()=>void,onIsis?:()=>void,onForm?:()=>void}){
 const others=rows.filter(r=>r.kind===kind&&r.plan_id!==active?.plan_id&&(r.status==='revisao'||(r.status==='rascunho'&&r.mine)))
 const [busy,setBusy]=useState<string|null>(null),[msg,setMsg]=useState(''),[error,setError]=useState('')
 async function use(r:Routine){setBusy(r.plan_id);setError('');setMsg('')
  try{const s=String(await publishRoutine(r.plan_id));setMsg(s==='revisao'?`"${r.title}" foi para o seu profissional revisar. Ele aprova ou ajusta.`:`Agora você está usando "${r.title}".`);onChanged()}
  catch(err){setError(errorText(err,'Não foi possível usar este plano.'))}finally{setBusy(null)}}
 if(kind!=='treino'&&!others.length)return null
 return <section className={card+' space-y-3'} aria-label="Meus planos">
  <h3 className="font-extrabold">{kind==='treino'?'Meus planos de treino':'Minhas dietas'}</h3>
  {active&&<p className="text-sm">Em uso: <b>{active.title}</b> <OriginBadge routine={active}/></p>}
  {others.length>0&&<ul className="space-y-2">{others.map(r=><li key={r.plan_id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-slate-50 p-2 text-sm">
   <span><b>{r.title}</b> <OriginBadge routine={r}/><span className="ml-1 text-xs text-[#626274]">{r.status==='revisao'?'· com o seu profissional para revisão':'· rascunho, ainda não usado'}</span></span>
   {r.status==='rascunho'&&<Button type="button" variant="outline" disabled={busy===r.plan_id} onClick={()=>void use(r)}>{busy===r.plan_id?'Salvando…':'Usar este'}</Button>}</li>)}</ul>}
  {msg&&<p role="status" className="text-sm font-semibold text-[#3d5410]">{msg}</p>}
  {error&&<p role="alert" className="text-sm">{error}</p>}
  {kind==='treino'&&(onIsis||onForm)&&<div className="space-y-1"><div className="flex flex-wrap gap-2">
   {onIsis&&<Button type="button" variant="outline" onClick={onIsis}><Sparkles aria-hidden="true" className="mr-1 h-4 w-4"/>Pedir treino à Ísis</Button>}
   {onForm&&<Button type="button" variant="outline" onClick={onForm}>Montar pelo questionário</Button>}</div>
   <p className="text-xs text-[#626274]">{active&&fromPro(active)?'Se você tem profissional, o treino feito com a Ísis vai para ele revisar antes de entrar em uso.':'A Ísis monta uma sugestão em segundos. Ela não substitui a orientação de um profissional.'}</p></div>}
 </section>
}

// Resumo do acompanhamento: profissional, próxima aula, check-in pendente e mensalidade em aberto.
export function CoachingSummary({proName,onOpen}:{proName:string|null,onOpen:(view:string)=>void}){
 const [data,setData]=useState<{next:MyAppointment|null,checkins:PendingCheckin[],charges:CoachingCharge[]}|null>(null)
 useEffect(()=>{let live=true
  void Promise.allSettled([myAppointments(),myPendingCheckins(),listCoachingCharges(null)]).then(([a,c,m])=>{if(!live)return
   const now=Date.now(),apps=a.status==='fulfilled'?a.value:[]
   const next=apps.filter(x=>(x.status==='confirmado'||x.status==='aguardando_sinal')&&new Date(x.ends_at).getTime()>now).sort((x,y)=>x.starts_at.localeCompare(y.starts_at))[0]??null
   setData({next,checkins:c.status==='fulfilled'?c.value:[],charges:(m.status==='fulfilled'?m.value:[]).filter(x=>x.status==='aberta')})})
  return()=>{live=false}},[])
 const pkg=useMyPackage()
 if(!data)return null
 const name=proName||data.next?.professional_name||data.checkins[0]?.professional_name||data.charges[0]?.professional_name||null
 if(!name)return <section className={card+' space-y-2'} aria-label="Meu acompanhamento"><p className="font-extrabold">Treine com acompanhamento</p>
  <p className="text-sm">Com um profissional, o treino é montado para você, ele acompanha o que você fez e ajusta a cada semana.</p>
  <Button type="button" variant="outline" onClick={()=>onOpen('profissionais')}>Encontrar profissionais</Button></section>
 const charge=data.charges.sort((x,y)=>x.due_on.localeCompare(y.due_on))[0]
 const row='flex flex-wrap items-center justify-between gap-2 rounded-md bg-slate-50 p-2 text-sm'
 return <section className={card+' space-y-2'} aria-label="Meu acompanhamento">
  <p className="flex items-center gap-2 font-extrabold"><UserRound aria-hidden="true" className="h-5 w-5"/>Meu acompanhamento · {name}</p>
  {pkg&&packageLine(pkg)&&<p className="text-sm font-semibold text-[#33325a]">{packageLine(pkg)}{pkg.note?<span className="block text-xs font-normal text-[#626274]">{pkg.note}</span>:null}</p>}
  <PendingReviews/>
  <div className={row}><span className="flex items-center gap-2"><CalendarDays aria-hidden="true" className="h-4 w-4"/>{data.next?<span>Próxima aula: <b className="capitalize">{dayLabel(spDay(data.next.starts_at))} às {timeLabel(data.next.starts_at)}</b> · {data.next.service_name}{data.next.status==='aguardando_sinal'?' (falta o sinal)':''}</span>:'Nenhuma aula marcada'}</span>
   <Button type="button" variant="outline" onClick={()=>onOpen('agenda')}>{data.next?'Ver agenda':'Agendar'}</Button></div>
  {data.checkins.length>0&&<div className={row}><span className="flex items-center gap-2"><ClipboardCheck aria-hidden="true" className="h-4 w-4"/>Check-in pendente: <b>{data.checkins[0].title}</b></span><Button type="button" onClick={()=>onOpen('checkin')}>Responder</Button></div>}
  {charge&&<div className={row}><span className="flex items-center gap-2"><CreditCard aria-hidden="true" className="h-4 w-4"/>Mensalidade de <b>{money(charge.amount_cents)}</b>, vence {dayLabel(charge.due_on)}</span><Button type="button" variant="outline" onClick={()=>onOpen('checkin')}>Pagar</Button></div>}
 </section>
}
