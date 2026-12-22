import React,{Suspense,lazy,useCallback,useEffect,useRef,useState} from 'react'
const Evolution=lazy(()=>import('@/components/Evolution'))
const WorkoutRunner=lazy(()=>import('@/components/WorkoutRunner'))
const ProBody=lazy(()=>import('@/components/BodyProgress').then(m=>({default:m.ProBody})))
const RunTests=lazy(()=>import('@/components/RunTests'))
import {CoachingSummary,MyPlans,OriginBadge,TodayCard,fromPro} from '@/components/StudentTraining'
import {Apple,ArrowDown,ArrowUp,CheckCircle2,Circle,Dumbbell,Footprints,GripVertical,LineChart as ChartIcon,Plus,Sparkles,Trash2} from 'lucide-react'
import {canMoveItem,moveItem,type Spot} from '@/lib/routineMove'
import {applyWeek,currentWeek,type Weeks} from '@/lib/periodization'
import {WeekBanner,WeeksEditor} from '@/components/WeeksEditor'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {YoutubePlayer} from '@/components/VideoFeed'
import ExerciseAnimationView from '@/components/ExerciseAnimationView'
import {exerciseAnimations,normalizeName} from '@/lib/exerciseAnimations'
import {VoiceButton,appendSaid,canDictate} from '@/components/VoiceButton'
import {parseSpokenBlocks,parseSpokenExercises,spokenDistance,spokenDuration,spokenIntensity,spokenLoad,spokenReps,spokenRest,spokenSets} from '@/lib/voiceExercise'
import {itemSummary,modeKeys,modeOf,trainingModes,type ModeField,type TrainingMode} from '@/lib/trainingModes'
import {resolveExercise,useExerciseLibrary} from '@/lib/supabase/exerciseLibrary'
import {ProActivity,SessionCard,SessionForm,dateLabel,latestDateFor} from '@/components/WorkoutLog'
import {hasWorkoutDraft,archiveRoutine,dayKeys,dayLabels,dayShort,listRoutineSessions,listRoutines,logRoutineDay,saveRoutineSession,sessionEntriesFrom,publishRoutine,reviewRoutine,routineProgress,saveRoutine,todayInfo,
 type DayKey,type Exercise,type Kind,type Meal,type Routine,type Session,type Source,type Structure,type TrainingDay} from '@/lib/supabase/routines'
import type {ParticipantLink} from '@/lib/supabase/participantLinks'

const errorText=(err:unknown,fallback:string)=>err instanceof Error&&err.message?err.message:fallback
const card='rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4'
const sourceLabel=(r:Routine)=>r.source==='ia_aluno'?'Sugestão da IA':r.source==='ia_profissional'?`Por ${r.author_name}, com apoio de IA`:`Por ${r.author_name}`

// Mostra um plano. Treino: semana com o dia de hoje em destaque, exercícios com vídeo. Dieta: refeições.
export function RoutineDisplay({routine,logs,canLog,onToggle,logSlot,foldNotes=false}:{routine:Routine,logs:{day_key:string,done_on:string}[],canLog:boolean,onToggle?:(day:DayKey|'todos',done:boolean)=>void,logSlot?:(day:TrainingDay)=>React.ReactNode,foldNotes?:boolean}){
 const today=todayInfo(),library=useExerciseLibrary()
 const trainingDays='days' in routine.structure?routine.structure.days:[]
 const [open,setOpen]=useState<DayKey>(trainingDays.some(d=>d.key===today.day)?today.day:(trainingDays[0]?.key??'seg'))
 const doneToday=(day:string)=>logs.some(l=>l.day_key===day&&l.done_on===today.iso)
 const weekCount=logs.filter(l=>Date.parse(l.done_on)>=Date.parse(today.iso)-6*86400000).length
 if('meals' in routine.structure){const meals=routine.structure.meals
  return <div className="space-y-3">
   {routine.notes&&<p className={card}>{routine.notes}</p>}
   {meals.map((m,i)=><section key={i} className={card}><h4 className="font-extrabold">{m.time?m.time+' · ':''}{m.name}</h4>
    <ul className="mt-2 space-y-1">{m.items.map((it,j)=><li key={j}><b>{it.food}</b>{it.qty&&` — ${it.qty}`}{it.subs&&<span className="block text-sm text-[#626274]">Pode trocar por: {it.subs}</span>}{it.notes&&<span className="block text-sm text-[#626274]">{it.notes}</span>}</li>)}</ul></section>)}
   {canLog&&onToggle&&<Button type="button" onClick={()=>onToggle('todos',!doneToday('todos'))} className={doneToday('todos')?'bg-[#a5ce41] text-[#33325a]':''}>{doneToday('todos')?'✓ Segui a dieta hoje':'Marcar: segui a dieta hoje'}</Button>}
   <p className="text-sm text-[#626274]">Dias seguidos nos últimos 7 dias: {weekCount}</p>
  </div>}
 const days=trainingDays,weeks='days' in routine.structure?routine.structure.weeks:undefined
 // Periodização: a ficha do dia já vem com as séries e repetições da semana atual.
 const week=weeks?currentWeek(weeks,today.iso).week:undefined
 const raw=days.find(d=>d.key===open),day=raw&&applyWeek(raw,week)
 return <div className="space-y-3">
  {weeks&&<WeekBanner weeks={weeks}/>}
  {routine.notes&&(foldNotes?<details className={card}><summary className="min-h-11 cursor-pointer py-2 font-bold">Sobre este plano</summary><p className="mt-2 whitespace-pre-line">{routine.notes}</p></details>:<p className={card}>{routine.notes}</p>)}
  <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Dias da semana">{dayKeys.map(k=>{const has=days.find(d=>d.key===k)
   return <button key={k} type="button" role="tab" aria-selected={open===k} disabled={!has} onClick={()=>setOpen(k)} className={'min-h-11 min-w-14 shrink-0 rounded-[8px_16px_8px_16px] border px-2 text-sm font-bold '+(open===k?'border-[#33325a] bg-[#33325a] text-[#f7f6f2]':has?'border-[#a5ce41] bg-white':'border-[#eeedf4] bg-[#f7f6f2] text-[#b0b0bb]')}>
    {dayShort[k]}{k===today.day&&<span className="block text-[10px] font-semibold">hoje</span>}{has&&doneToday(k)&&' ✓'}</button>})}</div>
  {day&&<section className="space-y-3"><h4 className="text-lg font-extrabold">{dayLabels[day.key]} · {day.name}{day.mode&&day.mode!=='musculacao'&&<span className="ml-2 rounded-full bg-[#eef6dc] px-2 py-0.5 text-sm font-bold text-[#4d6b14]">{trainingModes[day.mode].emoji} {trainingModes[day.mode].label}</span>}</h4>
   <ol className="space-y-3">{day.items.map((it,i)=><li key={i} className={card}>
    <p className="font-bold">{i+1}. {it.name}</p>
    <p className="text-sm">{itemSummary(modeOf(day.mode),it)}</p>
    {it.notes&&<p className="text-sm text-[#626274]">{it.notes}</p>}
    {(()=>{const {entry,animation:anim}=resolveExercise(it.name,library),video=it.video||entry?.video||null
     return <>{!anim&&entry?.instructions&&<p className="mt-1 whitespace-pre-line text-sm">{entry.instructions}</p>}
      {anim||video?<div className="mt-2 grid max-w-3xl gap-3 md:grid-cols-2">{anim&&<ExerciseAnimationView exercise={anim}/>}{video&&<YoutubePlayer id={video} title={it.name}/>}</div>:null}</>})()}
   </li>)}</ol>
   {logSlot?logSlot(day):<>{canLog&&onToggle&&day.key===today.day&&<Button type="button" onClick={()=>onToggle(day.key,!doneToday(day.key))} className={doneToday(day.key)?'bg-[#a5ce41] text-[#33325a]':''}>{doneToday(day.key)?'✓ Treino de hoje concluído':'Concluí o treino de hoje'}</Button>}
   {canLog&&day.key!==today.day&&<p className="text-sm text-[#626274]">Você marca o treino como feito no dia dele.</p>}</>}
  </section>}
  <p className="text-sm text-[#626274]">Treinos feitos nos últimos 7 dias: {weekCount}</p>
 </div>
}

// Aluno: "Meu treino / dieta".
export function StudentRoutines({owner,onAi,onIsis,onOpen,legacy}:{owner:string,onAi:()=>void,onIsis?:()=>void,onOpen?:(view:string)=>void,legacy?:React.ReactNode}){
 const [kind,setKind]=useState<Kind|'evolucao'|'corrida'>('treino'),[rows,setRows]=useState<Routine[]>([]),[logs,setLogs]=useState<{day_key:string,done_on:string}[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('')
 const load=useCallback(async()=>{setLoading(true);setError('');try{setRows(await listRoutines(null))}catch(err){setError(errorText(err,'Não foi possível carregar.'))}finally{setLoading(false)}},[])
 useEffect(()=>{void load()},[load,owner])
 const active=rows.find(r=>r.kind===kind&&r.status==='publicado'),review=rows.find(r=>r.kind===kind&&r.status==='revisao')
 const [quickBusy,setQuickBusy]=useState(false),[running,setRunning]=useState<TrainingDay|null>(null)
 const [sessions,setSessions]=useState<Session[]>([]),[logging,setLogging]=useState<{day:TrainingDay,existing?:Session}|null>(null)
 const refresh=useCallback(()=>{if(!active)return;routineProgress(active.plan_id).then(setLogs).catch(()=>{});listRoutineSessions(null).then(setSessions).catch(()=>{})},[active?.plan_id])
 useEffect(()=>{setLogs([]);setSessions([]);setLogging(null);setRunning(null);refresh()},[refresh])
 const today=todayInfo().iso
 const logSlot=(day:TrainingDay)=>{if(!active)return null
  const recent=sessions.filter(s=>s.plan_id===active.plan_id&&s.day_key===day.key)[0]
  if(logging&&logging.day.key===day.key)return <SessionForm plan={active.plan_id} day={day} existing={logging.existing} onCancel={()=>setLogging(null)} onDone={()=>{setLogging(null);refresh()}}/>
  const quickDate=latestDateFor(day.key),quickDone=sessions.some(s=>s.plan_id===active.plan_id&&s.day_key===day.key&&s.done_on===quickDate)
  return <div className="space-y-2">{recent&&<SessionCard session={recent} history={sessions}/>}
   <Button type="button" className="w-full !py-6 text-lg sm:w-auto" onClick={()=>{setLogging(null);setRunning(day);try{window.scrollTo({top:0})}catch{/* sem rolagem */}}}>{hasWorkoutDraft(active.plan_id,day.key)?'▶ Continuar treino de hoje':'▶ Começar treino guiado'}</Button>
   <div className="flex flex-wrap gap-2">{!quickDone&&<Button type="button" disabled={quickBusy} className="!bg-[#a5ce41] !text-[#33325a]" onClick={()=>void completeAll(day,quickDate)}>✓ Concluí todos os exercícios ({dateLabel(quickDate).toLowerCase()})</Button>}
    <Button type="button" variant={quickDone?'default':'outline'} onClick={()=>setLogging({day})}>{quickDone?'Registrar outro dia':'Registrar com detalhes'}</Button>
    {recent&&<Button type="button" variant="outline" onClick={()=>setLogging({day,existing:recent})}>Editar último registro</Button>}</div>
   <p className="text-sm text-[#626274]">Fez tudo como está no treino? Um toque em "Concluí todos". Mudou carga, pulou algum exercício ou sentiu dor? Use "Registrar com detalhes". Seu profissional acompanha por aqui.</p></div>}
 async function completeAll(day:TrainingDay,date:string){if(!active)return;setQuickBusy(true);setError('')
  try{await saveRoutineSession({plan:active.plan_id,day:day.key,date,effort:null,pain:0,note:'',entries:sessionEntriesFrom(day)});refresh()}catch(err){setError(errorText(err,'Não foi possível registrar.'))}finally{setQuickBusy(false)}}
 async function toggle(day:DayKey|'todos',done:boolean){if(!active)return;try{await logRoutineDay(active.plan_id,day,todayInfo().iso,done);setLogs(await routineProgress(active.plan_id))}catch(err){setError(errorText(err,'Não foi possível registrar.'))}}
 return <section className="space-y-4" aria-label="Meu treino e dieta">
  <div className="flex flex-wrap gap-2" role="tablist">{([['treino','Treino',Dumbbell],['dieta','Dieta',Apple],['evolucao','Evolução',ChartIcon],['corrida','Corrida',Footprints]] as const).map(([k,label,Icon])=><Button key={k} type="button" role="tab" aria-selected={kind===k} variant={kind===k?'default':'outline'} onClick={()=>setKind(k)}><Icon aria-hidden="true" className="mr-2 h-4 w-4"/>{label}</Button>)}</div>
  {error&&<p role="alert">{error}</p>}
  {kind==='treino'&&active&&running?<Suspense fallback={<p role="status">Carregando…</p>}><WorkoutRunner plan={active.plan_id} day={running} sessions={sessions} coach={active.author_id!==active.student_id&&active.author_name?active.author_name:null} onClose={()=>setRunning(null)} onSaved={()=>{setRunning(null);refresh()}}/></Suspense>
  :kind==='evolucao'?<Suspense fallback={<p role="status">Carregando…</p>}><Evolution student={null} owner={owner}/></Suspense>
  :kind==='corrida'?<Suspense fallback={<p role="status">Carregando…</p>}><RunTests student={null}/></Suspense>:loading?<p role="status">Carregando…</p>:active?<><div className="space-y-1"><OriginBadge routine={active}/><h3 className="text-xl font-extrabold">{active.title}</h3>{active.source==='ia_aluno'&&<p className="text-sm text-[#626274]">Sugestão da IA · não substitui a orientação de um profissional</p>}</div>
   {active.kind==='treino'&&<TodayCard routine={active} logs={logs} onStart={day=>{setLogging(null);setRunning(day);try{window.scrollTo({top:0})}catch{/* sem rolagem */}}}/>}
   {onOpen&&<CoachingSummary proName={rows.find(r=>r.status==='publicado'&&fromPro(r))?.author_name??null} onOpen={onOpen}/>}
   <RoutineDisplay routine={active} logs={logs} canLog onToggle={(d,v)=>void toggle(d,v)} logSlot={active.kind==='treino'?logSlot:undefined} foldNotes/>
   {active.kind==='treino'&&sessions.length>1&&<details className={card}><summary className="min-h-11 cursor-pointer py-2 font-bold">Meu histórico ({sessions.length})</summary><div className="mt-2 space-y-2">{sessions.slice(0,30).map(s=><SessionCard key={s.session_id} session={s} history={sessions}/>)}</div></details>}</>
  :<div className={card}><p className="font-semibold">{kind==='treino'?'Você ainda não tem um treino.':'Você ainda não tem uma dieta.'}</p>
   <p className="text-sm">{kind==='treino'?'Seu profissional monta o treino por aqui. Se ainda não tem um, encontre em "Encontrar profissionais" ou gere uma sugestão com a IA.':'A dieta é feita por um nutricionista. Encontre um em "Encontrar profissionais" › Nutrição.'}</p>
   {kind==='treino'&&<div className="mt-3 flex flex-wrap gap-2">{onIsis&&<Button type="button" onClick={onIsis}><Sparkles aria-hidden="true" className="mr-2 h-4 w-4"/>Pedir treino à Ísis</Button>}<Button type="button" variant={onIsis?'outline':'default'} onClick={onAi}>{onIsis?'Montar pelo questionário':'Gerar treino com IA'}</Button></div>}</div>}
  {(kind==='treino'||kind==='dieta')&&!loading&&!running&&<MyPlans rows={rows} kind={kind} active={active} onChanged={()=>void load()} onIsis={active?onIsis:undefined} onForm={active?onAi:undefined}/>}
  {review&&!active&&<p className={card+' border-amber-300 bg-amber-50'}>Seu treino sugerido pela IA ("{review.title}") está com o seu profissional para revisão.</p>}
  {onOpen&&!running&&!active&&(kind==='treino'||kind==='dieta')&&<CoachingSummary proName={rows.find(r=>r.status==='publicado'&&fromPro(r))?.author_name??null} onOpen={onOpen}/>}
  {legacy&&<details className={card}><summary className="min-h-11 cursor-pointer py-2 font-bold">Planos anteriores (texto)</summary><div className="mt-3">{legacy}</div></details>}
 </section>
}

// ----- Profissional: "Treinos e dietas" -----
const emptyExercise=():Exercise=>({name:'',sets:3,reps:'10',rest:'60s',load:'',video:null,notes:''})
const emptyItem=(mode:TrainingMode):Exercise=>mode==='musculacao'?emptyExercise():mode==='funcional'?{name:'',sets:3,reps:'',rest:'20s',load:'',video:null,notes:'',dur:'40s'}
 :{name:'',sets:1,reps:'',rest:'',load:'',video:null,notes:'',dur:'',dist:'',intensity:''}
const spokenFor:Record<ModeField,(said:string)=>string|number|null>={sets:spokenSets,reps:spokenReps,dur:spokenDuration,dist:spokenDistance,intensity:spokenIntensity,rest:spokenRest,load:spokenLoad}
const emptyMeal=():Meal=>({name:'',time:null,items:[{food:'',qty:'',notes:'',subs:''}]})
const field='mt-1 block w-full rounded-md border p-2 text-sm'

export function RoutineEditor({student,kind,source='profissional',initial,onDone,onCancel,mode:startMode='musculacao'}:{student:string,kind:Kind,source?:Source,initial?:Routine|{title:string,notes:string|null,structure:Structure},onDone:()=>void,onCancel:()=>void,mode?:TrainingMode}){
 const [title,setTitle]=useState(initial?.title||''),[notes,setNotes]=useState(initial?.notes||'')
 const [days,setDays]=useState<TrainingDay[]>(initial&&'days' in initial.structure?initial.structure.days:[startMode==='musculacao'?{key:'seg',name:'Treino A',items:[emptyExercise()]}:{key:'seg',name:trainingModes[startMode].label,items:[emptyItem(startMode)],mode:startMode}])
 const [weeks,setWeeks]=useState<Weeks|null>(initial&&'days' in initial.structure?initial.structure.weeks??null:null)
 const [meals,setMeals]=useState<Meal[]>(initial&&'meals' in initial.structure?initial.structure.meals:[{...emptyMeal(),name:'Café da manhã',time:'07:00'}])
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),library=useExerciseLibrary()
 const id=initial&&'plan_id' in initial?initial.plan_id:null
 // Plano já publicado: salvar atualiza direto o que o aluno vê (não precisa publicar de novo).
 const live=!!initial&&'status' in initial&&initial.status==='publicado'
 async function save(publish:boolean){setBusy(true);setError('')
  try{const saved=await saveRoutine({id,student,kind,source:initial&&'source' in initial?initial.source:source,title,notes,structure:kind==='treino'?(weeks?{days,weeks}:{days}):{meals}});if(publish&&!live)await publishRoutine(saved);onDone()}
  catch(err){setError(errorText(err,'Não foi possível salvar.'))}finally{setBusy(false)}}
 const updDay=(i:number,patch:Partial<TrainingDay>)=>setDays(d=>d.map((x,j)=>j===i?{...x,...patch}:x))
 const updEx=(i:number,k:number,patch:Partial<Exercise>)=>updDay(i,{items:days[i].items.map((x,j)=>j===k?{...x,...patch}:x)})
 const updMeal=(i:number,patch:Partial<Meal>)=>setMeals(m=>m.map((x,j)=>j===i?{...x,...patch}:x))
 const free=dayKeys.filter(k=>!days.some(d=>d.key===k))
 // Arrastar para mudar a ordem (mouse e dedo), setas e "mover para outro dia".
 const drag=useRef<Spot|null>(null),[dragging,setDragging]=useState<Spot|null>(null)
 const move=(from:Spot,to:Spot)=>{if(!canMoveItem(days,from,to))return false;setDays(d=>moveItem(d,from,to));return true}
 function dragOver(x:number,y:number){const from=drag.current;if(!from)return
  const el=(document.elementFromPoint?.(x,y) as HTMLElement|null)?.closest('[data-drag]') as HTMLElement|null;if(!el)return
  const [day,index]=el.dataset.drag!.split(':').map(Number);if(day===from.day&&index===from.index)return
  const to={day,index};if(move(from,to)){drag.current=to;setDragging(to)}}
 // Durante o arraste, ouve a janela toda (o item muda de lugar embaixo do dedo).
 useEffect(()=>{if(!dragging)return;const mv=(e:PointerEvent)=>dragOver(e.clientX,e.clientY),end=()=>{drag.current=null;setDragging(null)}
  window.addEventListener('pointermove',mv);window.addEventListener('pointerup',end);window.addEventListener('pointercancel',end)
  return()=>{window.removeEventListener('pointermove',mv);window.removeEventListener('pointerup',end);window.removeEventListener('pointercancel',end)}})
 const itemTools=(i:number,k:number)=>{const d=days[i],others=days.map((x,j)=>({x,j})).filter(({x,j})=>j!==i&&canMoveItem(days,{day:i,index:k},{day:j,index:x.items.length}))
  return <div className="flex flex-wrap items-center gap-1 sm:col-span-6">
   <button type="button" aria-label="Arrastar para mudar a ordem" title="Arraste para mudar a ordem" className="grid h-9 w-9 cursor-grab touch-none place-items-center rounded-md border bg-[#f5f5f8] active:cursor-grabbing"
    onPointerDown={e=>{e.preventDefault();drag.current={day:i,index:k};setDragging({day:i,index:k})}}><GripVertical aria-hidden="true" className="h-4 w-4"/></button>
   <span className="text-xs font-bold text-[#626274]">{k+1}º</span>
   <button type="button" aria-label="Subir" disabled={k===0} className="grid h-9 w-9 place-items-center rounded-md border disabled:opacity-30" onClick={()=>move({day:i,index:k},{day:i,index:k-1})}><ArrowUp aria-hidden="true" className="h-4 w-4"/></button>
   <button type="button" aria-label="Descer" disabled={k===d.items.length-1} className="grid h-9 w-9 place-items-center rounded-md border disabled:opacity-30" onClick={()=>move({day:i,index:k},{day:i,index:k+1})}><ArrowDown aria-hidden="true" className="h-4 w-4"/></button>
   {others.length>0&&<select aria-label="Mover para outro dia" className="h-9 rounded-md border bg-white px-2 text-xs" value="" onChange={e=>{const j=Number(e.target.value);if(e.target.value!=='')move({day:i,index:k},{day:j,index:days[j].items.length})}}>
    <option value="">Mover para…</option>{others.map(({x,j})=><option key={j} value={j}>{dayLabels[x.key]} — {x.name||'treino'}</option>)}</select>}
  </div>}
 const dragClass=(i:number,k:number)=>dragging?.day===i&&dragging.index===k?' border-[#a5ce41] bg-[#f3f9e6] shadow-md':''
 // Ditado: "supino reto 4 séries de 10 descanso 60 segundos carga 20 quilos" (vários: diga "próximo" entre eles).
 const [voiceNote,setVoiceNote]=useState<{day:number,text:string}|null>(null)
 const libraryName=(name:string)=>{const n=normalizeName(name);return [...library.map(e=>e.name),...exerciseAnimations.map(e=>e.name)].find(x=>normalizeName(x)===n)??name}
 function addSpokenBlock(i:number,said:string){const mode=modeOf(days[i].mode),found=parseSpokenBlocks(said)
  if(!found.length){setVoiceNote({day:i,text:`Não entendi em “${said}”. Tente: ${trainingModes[mode].voiceHint}.`});return}
  const kept=days[i].items.filter(x=>x.name.trim()),max=trainingModes[mode].maxSets
  const added=found.slice(0,Math.max(0,15-kept.length)).map(f=>({...emptyItem(mode),name:f.name,sets:f.sets!==null?Math.min(f.sets,max):1,reps:f.reps,dur:f.dur,dist:f.dist,intensity:f.intensity,rest:f.rest,load:f.load,notes:f.notes}))
  if(!added.length){setVoiceNote({day:i,text:'Este dia já tem 15 itens.'});return}
  updDay(i,{items:[...kept,...added]})
  setVoiceNote({day:i,text:'Adicionado: '+added.map(a=>a.name+(itemSummary(mode,a)?' · '+itemSummary(mode,a):'')).join(' | ')+'. Confira e ajuste se precisar.'})}
 function addSpoken(i:number,said:string){if(modeOf(days[i].mode)!=='musculacao'){addSpokenBlock(i,said);return}const found=parseSpokenExercises(said)
  if(!found.length){setVoiceNote({day:i,text:`Não entendi o exercício em “${said}”. Tente: “agachamento, 4 séries de 12, descanso 60 segundos, carga 20 quilos”.`});return}
  const kept=days[i].items.filter(x=>x.name.trim()),room=15-kept.length
  const added=found.slice(0,Math.max(0,room)).map(f=>({...emptyExercise(),name:libraryName(f.name),...(f.sets!==null?{sets:f.sets}:{}),...(f.reps?{reps:f.reps}:{}),...(f.rest?{rest:f.rest}:{}),load:f.load,notes:f.notes}))
  if(!added.length){setVoiceNote({day:i,text:'Este dia já tem 15 exercícios.'});return}
  updDay(i,{items:[...kept,...added]})
  setVoiceNote({day:i,text:'Adicionado: '+added.map(a=>[a.name,a.sets?`${a.sets}×${a.reps}`:a.reps,a.rest&&`descanso ${a.rest}`,a.load].filter(Boolean).join(' · ')).join(' | ')+'. Confira e ajuste se precisar.'})}
 const ytSearch=(name:string)=>'https://www.youtube.com/results?search_query='+encodeURIComponent((name||'exercício')+' execução correta')
 return <form className="space-y-4" onSubmit={e=>{e.preventDefault();void save(false)}}>
  {modeKeys.filter(k=>trainingModes[k].examples.length).map(k=><datalist key={k} id={'modo-'+k}>{trainingModes[k].examples.map(n=><option key={n} value={n}/>)}</datalist>)}
  <datalist id="biblioteca-369">{[...new Set([...library.map(e=>e.name),...exerciseAnimations.map(e=>e.name)])].map(n=><option key={n} value={n}/>)}</datalist>
  {kind==='treino'&&canDictate()&&<p className="rounded-md bg-[#eef6dc] p-2 text-sm">🎤 <b>Pode falar em vez de digitar:</b> use o botão “Ditar exercício” em cada dia e diga, por exemplo, “supino reto, 4 séries de 10, descanso 60 segundos, carga 20 quilos, observação cotovelos a 45 graus”. Para vários de uma vez, diga “próximo” entre eles.</p>}
  <label className="block font-semibold">Título<Input required minLength={3} maxLength={120} value={title} onChange={e=>setTitle(e.target.value)} placeholder={kind==='treino'?'Ex.: Hipertrofia — mês 1':'Ex.: Plano alimentar — emagrecimento'}/><span className="mt-1 inline-block"><VoiceButton label="Ditar o título" text="Ditar" onText={said=>setTitle(t=>appendSaid(t,said,120))}/></span></label>
  <label className="block font-semibold">Orientações gerais (opcional)<textarea className={field} rows={2} maxLength={2000} value={notes} onChange={e=>setNotes(e.target.value)} placeholder={kind==='treino'?'Aquecimento, cuidados, progressão de carga…':'Hidratação, horários, observações…'}/><span className="mt-1 inline-block"><VoiceButton label="Ditar as orientações" text="Ditar" onText={said=>setNotes(t=>appendSaid(t,said,2000))}/></span></label>
  {kind==='treino'?<>{days.map((d,i)=><fieldset key={i} className={card+' space-y-3'}>
   <div className="flex flex-wrap items-end gap-2"><label className="text-sm">Dia<select className={field} value={d.key} onChange={e=>updDay(i,{key:e.target.value as DayKey})}>{dayKeys.filter(k=>k===d.key||free.includes(k)).map(k=><option key={k} value={k}>{dayLabels[k]}</option>)}</select></label>
    <label className="text-sm">Modalidade<select className={field} value={modeOf(d.mode)} onChange={e=>{const m=e.target.value as TrainingMode,blank=d.items.every(x=>!x.name.trim());updDay(i,{mode:m==='musculacao'?undefined:m,...(blank?{items:[emptyItem(m)]}:{}),...(/^Treino [A-G]$/.test(d.name)||modeKeys.some(k=>trainingModes[k].label===d.name)?{name:m==='musculacao'?'Treino '+String.fromCharCode(65+i):trainingModes[m].label}:{})})}}>{modeKeys.map(k=><option key={k} value={k}>{trainingModes[k].emoji} {trainingModes[k].label}</option>)}</select></label>
    <label className="flex-1 text-sm">Nome do treino<span className="flex gap-2"><Input maxLength={60} value={d.name} onChange={e=>updDay(i,{name:e.target.value})} placeholder="Treino A — pernas"/><VoiceButton label="Ditar o nome do treino" onText={said=>updDay(i,{name:said.slice(0,60)})}/></span></label>
    <Button type="button" variant="outline" aria-label={'Remover '+dayLabels[d.key]} onClick={()=>setDays(x=>x.filter((_,j)=>j!==i))} disabled={days.length<2}><Trash2 aria-hidden="true" className="h-4 w-4"/></Button></div>
   {modeOf(d.mode)!=='musculacao'&&d.items.map((it,k)=>{const mode=modeOf(d.mode),info=trainingModes[mode]
    return <div key={k} data-drag={`${i}:${k}`} className={"grid gap-2 rounded-lg border p-3 sm:grid-cols-6"+dragClass(i,k)}>{itemTools(i,k)}
    <label className="text-sm sm:col-span-3">{info.item}<span className="flex gap-2"><Input list={mode==='funcional'?'biblioteca-369':'modo-'+mode} maxLength={80} value={it.name} onChange={e=>updEx(i,k,{name:e.target.value})} placeholder={info.itemPlaceholder}/><VoiceButton label={'Ditar '+info.item.toLowerCase()} onText={said=>updEx(i,k,{name:said.replace(/^./,c=>c.toUpperCase()).slice(0,80)})}/></span></label>
    {(Object.keys(info.fields) as ModeField[]).map(f=>{const meta=info.fields[f]!,val=f==='sets'?(it.sets??''):String((it as Record<string,unknown>)[f]??'')
     return <label key={f} className="text-sm">{meta.label}<span className="flex gap-1">{f==='sets'?<Input type="number" min={1} max={info.maxSets} value={val} onChange={e=>updEx(i,k,{sets:e.target.value===''?null:Number(e.target.value)})}/>
      :<Input maxLength={f==='intensity'||f==='load'?40:20} value={val} placeholder={meta.placeholder} onChange={e=>updEx(i,k,{[f]:e.target.value} as Partial<Exercise>)}/>}
      <VoiceButton label={'Ditar '+meta.label.toLowerCase()} onText={said=>{const v=spokenFor[f](said);if(f==='sets'){const n=spokenSets(said)??Number(String(said).match(/\d+/)?.[0]);if(n>=1&&n<=info.maxSets)updEx(i,k,{sets:n})}else if(v!==null)updEx(i,k,{[f]:String(v)} as Partial<Exercise>)}}/></span></label>})}
    <label className="text-sm sm:col-span-4">Vídeo do YouTube (opcional)<Input inputMode="url" maxLength={300} value={it.video??''} onChange={e=>updEx(i,k,{video:e.target.value||null})} placeholder="https://youtu.be/..."/></label>
    <label className="text-sm sm:col-span-5">Observação<span className="flex gap-2"><Input maxLength={300} value={it.notes} onChange={e=>updEx(i,k,{notes:e.target.value})} placeholder="Ex.: manter respiração nasal"/><VoiceButton label="Ditar a observação" onText={said=>updEx(i,k,{notes:appendSaid(it.notes,said,300)})}/></span></label>
    <Button type="button" variant="outline" className="self-end" aria-label="Remover item" disabled={d.items.length<2} onClick={()=>updDay(i,{items:d.items.filter((_,j)=>j!==k)})}><Trash2 aria-hidden="true" className="h-4 w-4"/></Button>
   </div>})}
   {modeOf(d.mode)==='musculacao'&&d.items.map((it,k)=><div key={k} data-drag={`${i}:${k}`} className={"grid gap-2 rounded-lg border p-3 sm:grid-cols-6"+dragClass(i,k)}>{itemTools(i,k)}
    <label className="text-sm sm:col-span-3">Exercício{resolveExercise(it.name,library).animation&&<span className="ml-2 text-xs font-bold text-[#6a8a27]">✓ com animação</span>}<span className="flex gap-2"><Input list="biblioteca-369" maxLength={80} value={it.name} onChange={e=>updEx(i,k,{name:e.target.value})} placeholder="Digite e escolha da biblioteca"/><VoiceButton label="Ditar o exercício" onText={said=>updEx(i,k,{name:libraryName(said.replace(/^./,c=>c.toUpperCase())).slice(0,80)})}/></span></label>
    <label className="text-sm">Séries<span className="flex gap-1"><Input type="number" min={1} max={10} value={it.sets??''} onChange={e=>updEx(i,k,{sets:e.target.value===''?null:Number(e.target.value)})}/><VoiceButton label="Ditar as séries" onText={said=>{const n=spokenSets(said);if(n!==null)updEx(i,k,{sets:n})}}/></span></label>
    <label className="text-sm">Repetições<span className="flex gap-1"><Input maxLength={20} value={it.reps} onChange={e=>updEx(i,k,{reps:e.target.value})} placeholder="8-12"/><VoiceButton label="Ditar as repetições" onText={said=>updEx(i,k,{reps:spokenReps(said)})}/></span></label>
    <label className="text-sm">Descanso<span className="flex gap-1"><Input maxLength={20} value={it.rest} onChange={e=>updEx(i,k,{rest:e.target.value})} placeholder="60s"/><VoiceButton label="Ditar o descanso" onText={said=>updEx(i,k,{rest:spokenRest(said)})}/></span></label>
    <label className="text-sm sm:col-span-2">Carga<span className="flex gap-1"><Input maxLength={40} value={it.load} onChange={e=>updEx(i,k,{load:e.target.value})} placeholder="20 kg / leve"/><VoiceButton label="Ditar a carga" onText={said=>updEx(i,k,{load:spokenLoad(said)})}/></span></label>
    <label className="text-sm sm:col-span-4">Vídeo do YouTube (opcional)<Input inputMode="url" maxLength={300} value={it.video??''} onChange={e=>updEx(i,k,{video:e.target.value||null})} placeholder="https://youtu.be/..."/><a className="mt-1 inline-block text-xs font-semibold text-[#33325a] underline" href={ytSearch(it.name)} target="_blank" rel="noopener noreferrer">Procurar vídeo de “{it.name||'exercício'}” no YouTube ↗</a></label>
    <label className="text-sm sm:col-span-5">Observação<span className="flex gap-2"><Input maxLength={300} value={it.notes} onChange={e=>updEx(i,k,{notes:e.target.value})} placeholder="Desça até 90°, coluna neutra"/><VoiceButton label="Ditar a observação" onText={said=>updEx(i,k,{notes:appendSaid(it.notes,said,300)})}/></span></label>
    <Button type="button" variant="outline" className="self-end" aria-label="Remover exercício" disabled={d.items.length<2} onClick={()=>updDay(i,{items:d.items.filter((_,j)=>j!==k)})}><Trash2 aria-hidden="true" className="h-4 w-4"/></Button>
   </div>)}
   {d.items.length<15&&<Button type="button" variant="outline" onClick={()=>updDay(i,{items:[...d.items,emptyItem(modeOf(d.mode))]})}><Plus aria-hidden="true" className="mr-1 h-4 w-4"/>{trainingModes[modeOf(d.mode)].item}</Button>}
   <VoiceButton label="Ditar por voz" text={modeOf(d.mode)==='musculacao'?'Ditar exercício':'Ditar bloco'} onText={said=>addSpoken(i,said)}/>
   {modeOf(d.mode)!=='musculacao'&&canDictate()&&<p className="text-xs text-[#626274]">Ex.: {trainingModes[modeOf(d.mode)].voiceHint}. Vários: diga “próximo” entre eles.</p>}
   {voiceNote?.day===i&&<p role="status" className="text-sm text-[#33325a]">{voiceNote.text}</p>}
  </fieldset>)}
  {free.length>0&&<Button type="button" variant="outline" onClick={()=>setDays(d=>{const m=modeOf(d[d.length-1]?.mode);return [...d,m==='musculacao'?{key:free[0],name:'Treino '+String.fromCharCode(65+d.length),items:[emptyExercise()]}:{key:free[0],name:trainingModes[m].label,items:[emptyItem(m)],mode:m}]})}><Plus aria-hidden="true" className="mr-1 h-4 w-4"/>Adicionar dia</Button>}
  <WeeksEditor value={weeks} onChange={setWeeks}/></>
  :<>{meals.map((m,i)=><fieldset key={i} className={card+' space-y-3'}>
   <div className="flex flex-wrap items-end gap-2"><label className="flex-1 text-sm">Refeição<span className="flex gap-2"><Input maxLength={60} value={m.name} onChange={e=>updMeal(i,{name:e.target.value})} placeholder="Almoço"/><VoiceButton label="Ditar a refeição" onText={said=>updMeal(i,{name:said.slice(0,60)})}/></span></label>
    <label className="text-sm">Horário<Input type="time" value={m.time??''} onChange={e=>updMeal(i,{time:e.target.value||null})}/></label>
    <Button type="button" variant="outline" aria-label="Remover refeição" disabled={meals.length<2} onClick={()=>setMeals(x=>x.filter((_,j)=>j!==i))}><Trash2 aria-hidden="true" className="h-4 w-4"/></Button></div>
   {m.items.map((it,k)=><div key={k} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-6">
    <label className="text-sm sm:col-span-3">Alimento<span className="flex gap-2"><Input maxLength={80} value={it.food} onChange={e=>updMeal(i,{items:m.items.map((x,j)=>j===k?{...x,food:e.target.value}:x)})} placeholder="Arroz integral"/><VoiceButton label="Ditar o alimento" onText={said=>updMeal(i,{items:m.items.map((x,j)=>j===k?{...x,food:said.slice(0,80)}:x)})}/></span></label>
    <label className="text-sm sm:col-span-2">Quantidade<span className="flex gap-2"><Input maxLength={40} value={it.qty} onChange={e=>updMeal(i,{items:m.items.map((x,j)=>j===k?{...x,qty:e.target.value}:x)})} placeholder="4 colheres"/><VoiceButton label="Ditar a quantidade" onText={said=>updMeal(i,{items:m.items.map((x,j)=>j===k?{...x,qty:said.slice(0,40)}:x)})}/></span></label>
    <Button type="button" variant="outline" className="self-end" aria-label="Remover alimento" disabled={m.items.length<2} onClick={()=>updMeal(i,{items:m.items.filter((_,j)=>j!==k)})}><Trash2 aria-hidden="true" className="h-4 w-4"/></Button>
    <label className="text-sm sm:col-span-3">Substituições<span className="flex gap-2"><Input maxLength={200} value={it.subs} onChange={e=>updMeal(i,{items:m.items.map((x,j)=>j===k?{...x,subs:e.target.value}:x)})} placeholder="Batata-doce, quinoa"/><VoiceButton label="Ditar as substituições" onText={said=>updMeal(i,{items:m.items.map((x,j)=>j===k?{...x,subs:appendSaid(x.subs,said,200)}:x)})}/></span></label>
    <label className="text-sm sm:col-span-3">Observação<span className="flex gap-2"><Input maxLength={200} value={it.notes} onChange={e=>updMeal(i,{items:m.items.map((x,j)=>j===k?{...x,notes:e.target.value}:x)})}/><VoiceButton label="Ditar a observação" onText={said=>updMeal(i,{items:m.items.map((x,j)=>j===k?{...x,notes:appendSaid(x.notes,said,200)}:x)})}/></span></label>
   </div>)}
   {m.items.length<15&&<Button type="button" variant="outline" onClick={()=>updMeal(i,{items:[...m.items,{food:'',qty:'',notes:'',subs:''}]})}><Plus aria-hidden="true" className="mr-1 h-4 w-4"/>Alimento</Button>}
  </fieldset>)}
  {meals.length<8&&<Button type="button" variant="outline" onClick={()=>setMeals(m=>[...m,emptyMeal()])}><Plus aria-hidden="true" className="mr-1 h-4 w-4"/>Adicionar refeição</Button>}</>}
  {error&&<p role="alert">{error}</p>}
  <div className="flex flex-wrap gap-2">{live?<Button type="submit" disabled={busy}>Salvar e atualizar para o aluno</Button>
   :<><Button type="submit" variant="outline" disabled={busy}>Salvar rascunho</Button><Button type="button" disabled={busy} onClick={()=>void save(true)}>Publicar para o aluno</Button></>}<Button type="button" variant="outline" disabled={busy} onClick={onCancel}>Cancelar</Button></div>
 </form>
}

export function ProRoutines({owner,links,onAi,focus=false}:{owner:string,links:ParticipantLink[],onAi:(student:string)=>void,focus?:boolean}){
 const students=links.filter(l=>l.state==='active')
 const [student,setStudent]=useState(students[0]?.student_id||''),[rows,setRows]=useState<Routine[]>([]),[loading,setLoading]=useState(false),[error,setError]=useState('')
 const [runOpen,setRunOpen]=useState(false)
 const [editing,setEditing]=useState<{kind:Kind,initial?:Routine|{title:string,notes:string|null,structure:Structure},mode?:TrainingMode}|null>(null),[viewing,setViewing]=useState<Routine|null>(null),[logs,setLogs]=useState<{day_key:string,done_on:string}[]>([])
 useEffect(()=>{if(!students.some(st=>st.student_id===student)&&students[0])setStudent(students[0].student_id)},[students,student])
 const load=useCallback(async()=>{if(!student)return;setLoading(true);setError('');try{setRows(await listRoutines(student))}catch(err){setError(errorText(err,'Não foi possível carregar.'))}finally{setLoading(false)}},[student])
 useEffect(()=>{setEditing(null);setViewing(null);void load()},[load,owner])
 useEffect(()=>{setLogs([]);if(viewing?.status==='publicado')routineProgress(viewing.plan_id).then(setLogs).catch(()=>{})},[viewing?.plan_id])
 async function act(task:()=>Promise<unknown>){setError('');try{await task();setViewing(null);await load()}catch(err){setError(errorText(err,'Não foi possível concluir.'))}}
 if(!students.length)return <p className={card}>Quando você aceitar um aluno em "Meus alunos", poderá montar o treino ou a dieta dele aqui.</p>
 if(editing)return <div className="space-y-3"><h3 className="text-xl font-extrabold">{editing.initial?'Editar':'Novo'} {editing.kind==='treino'?'treino':'plano alimentar'} · {students.find(s=>s.student_id===student)?.participant_name}</h3>
  <RoutineEditor student={student} kind={editing.kind} initial={editing.initial} mode={editing.mode} onDone={()=>{setEditing(null);void load()}} onCancel={()=>setEditing(null)}/></div>
 if(viewing)return <div className="space-y-3"><Button type="button" variant="outline" onClick={()=>setViewing(null)}>← Voltar</Button>
  <h3 className="text-xl font-extrabold">{viewing.title}</h3><p className="text-sm text-[#626274]">{sourceLabel(viewing)} · {viewing.status==='publicado'?'Publicado':viewing.status==='revisao'?'Aguardando sua revisão':'Rascunho'}</p>
  <RoutineDisplay routine={viewing} logs={logs} canLog={false}/>
  {error&&<p role="alert">{error}</p>}
  <div className="flex flex-wrap gap-2">{viewing.can_review&&<><Button type="button" onClick={()=>void act(()=>reviewRoutine(viewing.plan_id,true))}>Aprovar e publicar</Button><Button type="button" variant="outline" onClick={()=>void act(()=>reviewRoutine(viewing.plan_id,false))}>Devolver ao aluno</Button></>}
   {viewing.mine&&<Button type="button" variant="outline" onClick={()=>setEditing({kind:viewing.kind,initial:viewing})}>Editar</Button>}
   {viewing.mine&&viewing.status==='rascunho'&&<Button type="button" onClick={()=>void act(()=>publishRoutine(viewing.plan_id))}>Publicar</Button>}
   {viewing.mine&&<Button type="button" variant="outline" onClick={()=>{if(window.confirm('Arquivar este plano? O aluno deixa de ver.'))void act(()=>archiveRoutine(viewing.plan_id))}}>Arquivar</Button>}</div></div>
 return <section className="space-y-4" aria-label="Treinos e dietas">
  {!focus&&<label className="block font-semibold">Aluno<select className={field} value={student} onChange={e=>setStudent(e.target.value)}>{students.map(s=><option key={s.student_id} value={s.student_id}>{s.participant_name||'Aluno'}</option>)}</select></label>}
  <div className="flex flex-wrap gap-2"><Button type="button" onClick={()=>setEditing({kind:'treino'})}><Dumbbell aria-hidden="true" className="mr-2 h-4 w-4"/>Novo treino</Button><Button type="button" variant="outline" onClick={()=>setEditing({kind:'dieta'})}><Apple aria-hidden="true" className="mr-2 h-4 w-4"/>Nova dieta</Button><Button type="button" variant="outline" onClick={()=>onAi(student)}><Sparkles aria-hidden="true" className="mr-2 h-4 w-4"/>Montar com IA</Button></div>
  <div className="space-y-1"><p className="text-sm font-semibold">Novo treino por modalidade (cada dia da semana pode ter a sua):</p>
   <div className="flex flex-wrap gap-2">{modeKeys.map(k=><Button key={k} type="button" variant="outline" onClick={()=>{if(k==='corrida'&&student){setRunOpen(true);setTimeout(()=>{try{document.getElementById('corrida-aluno')?.scrollIntoView({behavior:'smooth',block:'start'})}catch{/* sem rolagem */}},50)}else setEditing({kind:'treino',mode:k})}}>{trainingModes[k].emoji} {trainingModes[k].label}</Button>)}</div></div>
  {student&&<details id="corrida-aluno" open={runOpen} onToggle={e=>setRunOpen((e.currentTarget as HTMLDetailsElement).open)} className={card}><summary className="min-h-11 cursor-pointer py-2 text-lg font-extrabold">🏃 Corrida: testes, zonas e plano deste aluno</summary><div className="mt-3 space-y-3"><p className="text-sm text-[#626274]">Registre um teste (Cooper, 6 minutos, prova…) e use "Montar plano de corrida": o app calcula os ritmos do aluno e monta as semanas. Prefere montar à mão?</p><Button type="button" variant="outline" onClick={()=>setEditing({kind:'treino',mode:'corrida'})}>Treino de corrida em branco</Button>{runOpen&&<Suspense fallback={<p role="status">Carregando…</p>}><RunTests key={student} student={student} canPlan onPlan={p=>{setEditing({kind:'treino',initial:p});try{window.scrollTo({top:0})}catch{/* sem rolagem */}}}/></Suspense>}</div></details>}
  <p className="text-sm text-[#626274]">Treino: educação física, fisioterapia ou artes marciais. Dieta: só nutricionistas. Todos os treinos têm cronômetro no treino guiado do aluno e podem ser montados por voz.</p>
  {error&&<p role="alert">{error}</p>}
  {loading?<p role="status">Carregando…</p>:!rows.length?<p className={card}>Nenhum plano para este aluno ainda.</p>:
  <ul className="space-y-2">{rows.map(r=><li key={r.plan_id}><button type="button" onClick={()=>setViewing(r)} className={card+' flex w-full items-center gap-3 text-left hover:border-[#a5ce41]'}>
   {r.status==='publicado'?<CheckCircle2 aria-hidden="true" className="h-5 w-5 text-[#6a8a27]"/>:<Circle aria-hidden="true" className="h-5 w-5 text-[#626274]"/>}
   <span className="flex-1"><span className="block font-bold">{r.kind==='treino'?'Treino':'Dieta'} · {r.title}</span><span className="block text-sm text-[#626274]">{sourceLabel(r)} · {r.status==='publicado'?'Publicado':r.status==='revisao'?'Aguardando sua revisão':'Rascunho'}</span></span>
  </button></li>)}</ul>}
  {!focus&&<ProActivity student={student} owner={owner}/>}
  {!focus&&student&&<details className={card}><summary className="min-h-11 cursor-pointer py-2 text-lg font-extrabold">Avaliação física e fotos deste aluno</summary><div className="mt-3"><Suspense fallback={<p role="status">Carregando…</p>}><ProBody key={student} student={student} owner={owner}/></Suspense></div></details>}
 </section>
}
