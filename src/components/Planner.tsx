import {useCallback,useEffect,useMemo,useRef,useState} from 'react'
import {Bell,CalendarPlus,Check,ChevronLeft,ChevronRight,Plus,Trash2} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {VoiceButton,appendSaid} from '@/components/VoiceButton'
import {CATEGORIES,MONTHS,REMINDERS,REPEATS,SOUNDS,WEEKDAYS,apptDetail,countsByDay,dueReminders,gridRange,monthGrid,playSound,plannerIcs,reminderText,sortDay,
 type PlannerCategory,type PlannerItem,type PlannerRepeat,type PlannerSound} from '@/lib/planner'
import {deletePlannerEvent,myPlanner,plannerSettings,savePlannerEvent,savePlannerSettings,setPlannerDone,type PlannerForm} from '@/lib/supabase/planner'
import {spToday,statusLabels,type AppointmentStatus} from '@/lib/supabase/agenda'
import {currentSubscription,enablePush,pushSupport} from '@/lib/supabase/push'

const errorText=(err:unknown,fallback:string)=>err instanceof Error&&err.message?err.message:fallback
const card='rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4'
const field='mt-1 block w-full rounded-md border p-2 text-sm'
const muted='text-sm text-[#626274]'
const longDay=(iso:string)=>new Date(iso+'T12:00:00Z').toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'})
const sourceLabel=(it:PlannerItem)=>it.source==='atendimento'?`Atendimento com ${apptDetail(it.detail).pro}`:it.source==='treino'?`Treino do plano${it.detail?` "${it.detail}"`:''}`:CATEGORIES[it.category].label

function download(it:PlannerItem){
 const blob=new Blob([plannerIcs(it)],{type:'text/calendar;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a')
 a.href=url;a.download=(it.title.replace(/[^\p{L}\p{N}]+/gu,'-').slice(0,40)||'compromisso')+'.ics';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
const emptyForm=(day:string):PlannerForm=>({id:null,title:'',category:'pessoal',day,time:'',duration:'',notes:'',repeat:'nao',until:'',reminders:[30]})

// Planner do aluno: calendário do mês com quantos compromissos faltam em cada dia; toque no dia para ver a lista.
export default function Planner({owner}:{owner:string}){
 const today=spToday()
 const [initial]=useState(()=>{try{const d=new URLSearchParams(window.location.search).get('d');return d&&/^\d{4}-\d{2}-\d{2}$/.test(d)?d:null}catch{return null}})
 const [ym,setYm]=useState(()=>{const d=initial||today;return {y:Number(d.slice(0,4)),m:Number(d.slice(5,7))-1}})
 const [selected,setSelected]=useState(initial||today),[items,setItems]=useState<PlannerItem[]|null>(null),[error,setError]=useState(''),[form,setForm]=useState<PlannerForm|null>(null)
 const [sound,setSound]=useState<PlannerSound>('sino')
 const load=useCallback(async()=>{setError('');const {from,to}=gridRange(ym.y,ym.m);try{setItems(await myPlanner(from,to))}catch(err){setError(errorText(err,'Não foi possível carregar.'));setItems([])}},[ym])
 useEffect(()=>{setItems(null);void load()},[load,owner])
 useEffect(()=>{plannerSettings().then(s=>setSound(s.sound)).catch(()=>{})},[owner])
 const grid=useMemo(()=>monthGrid(ym.y,ym.m),[ym]),counts=useMemo(()=>countsByDay(items||[]),[items])
 const dayItems=useMemo(()=>sortDay((items||[]).filter(i=>i.day===selected)),[items,selected])
 const move=(n:number)=>setYm(({y,m})=>{const t=m+n;return {y:y+Math.floor(t/12),m:((t%12)+12)%12}})
 function goToday(){setYm({y:Number(today.slice(0,4)),m:Number(today.slice(5,7))-1});setSelected(today)}
 async function toggle(it:PlannerItem){
  setItems(l=>(l||[]).map(x=>x.ref===it.ref&&x.day===it.day?{...x,done:!x.done}:x))
  try{await setPlannerDone(it.ref,it.day,!it.done)}catch(err){setError(errorText(err,'Não foi possível marcar.'));void load()}
 }
 async function remove(it:PlannerItem){
  if(!window.confirm(it.repeat!=='nao'?'Apagar este compromisso em todos os dias em que ele se repete?':'Apagar este compromisso?'))return
  try{await deletePlannerEvent(it.ref);await load()}catch(err){setError(errorText(err,'Não foi possível apagar.'))}
 }
 const edit=(it:PlannerItem)=>setForm({id:it.ref,title:it.title,category:it.category,day:it.base_day||it.day,time:it.start_time||'',duration:it.duration_min?String(it.duration_min):'',notes:it.notes||'',
  repeat:it.repeat,until:it.repeat_until||'',reminders:it.reminders})
 if(form)return <EventEditor form={form} onCancel={()=>setForm(null)} onSaved={day=>{setForm(null);setSelected(day);setYm({y:Number(day.slice(0,4)),m:Number(day.slice(5,7))-1});void load()}}/>
 const pendingMonth=(items||[]).filter(i=>!i.done&&i.day>=today&&i.day.slice(0,7)===`${ym.y}-${String(ym.m+1).padStart(2,'0')}`).length
 return <section className="space-y-3" aria-label="Meu planner">
  <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-bold">Meu planner</h2>
   <Button type="button" onClick={()=>setForm(emptyForm(selected<today?today:selected))}><Plus aria-hidden="true" className="mr-1 h-4 w-4"/>Novo compromisso</Button></div>
  <p className={muted}>Seus atendimentos, treinos e compromissos num só lugar. O número no dia mostra quantos faltam; ao marcar como feito, ele diminui.</p>
  <PushHint/>
  {error&&<p role="alert">{error}</p>}
  <div className={card+' p-3'}>
   <div className="mb-2 flex items-center justify-between gap-2">
    <Button type="button" variant="outline" aria-label="Mês anterior" onClick={()=>move(-1)}><ChevronLeft aria-hidden="true" className="h-5 w-5"/></Button>
    <div className="text-center"><p className="font-extrabold capitalize" aria-live="polite">{MONTHS[ym.m]} {ym.y}</p>{items&&<p className="text-xs text-[#626274]">{pendingMonth?`${pendingMonth} compromisso(s) pela frente`:'Nada pendente pela frente'}</p>}</div>
    <Button type="button" variant="outline" aria-label="Próximo mês" onClick={()=>move(1)}><ChevronRight aria-hidden="true" className="h-5 w-5"/></Button>
   </div>
   <div className="grid grid-cols-7 gap-1 text-center text-xs font-bold text-[#626274]" aria-hidden="true">{WEEKDAYS.map((w,i)=><span key={i}>{w}</span>)}</div>
   <div className="mt-1 grid grid-cols-7 gap-1" role="grid" aria-label={`Calendário de ${MONTHS[ym.m]}`}>
    {grid.map(c=>{const n=counts.get(c.iso),isSel=c.iso===selected,isToday=c.iso===today,past=c.iso<today,dots=(items||[]).filter(i=>i.day===c.iso).slice(0,3)
     return <button key={c.iso} type="button" role="gridcell" aria-selected={isSel} onClick={()=>{setSelected(c.iso);if(!c.inMonth)setYm({y:Number(c.iso.slice(0,4)),m:Number(c.iso.slice(5,7))-1})}}
      aria-label={`${longDay(c.iso)}${n?`, ${n.pending} de ${n.total} pendente(s)`:', sem compromissos'}`}
      className={'relative flex min-h-12 flex-col items-center justify-start rounded-lg border p-1 text-sm '+(isSel?'border-2 border-[#1f2330] bg-white font-extrabold text-[#1f2330] shadow-sm ':isToday?'border-[#a5ce41] bg-[#f4f9e8] ':'border-transparent hover:bg-slate-50 ')+(c.inMonth?'':'opacity-40')}>
      <span className={'text-[#1f2330] '+(isToday||isSel?'font-extrabold':'')}>{c.day}</span>
      {n&&n.pending>0&&<span className={'absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold '+(past?'bg-slate-400 text-white':'bg-[#e4572e] text-white')}>{n.pending}</span>}
      {n&&n.pending===0&&<Check aria-hidden="true" className="h-3.5 w-3.5 text-[#4d6b14]"/>}
      {n&&n.pending>0&&<span className="mt-0.5 flex gap-0.5" aria-hidden="true">{dots.map((d,i)=><span key={i} className="h-1.5 w-1.5 rounded-full" style={{background:d.done?'#cbd5e1':CATEGORIES[d.category].color}}/>)}</span>}
     </button>})}
   </div>
   <div className="mt-2 flex justify-center"><Button type="button" variant="outline" onClick={goToday}>Hoje</Button></div>
  </div>
  <div className="space-y-2" aria-live="polite">
   <h3 className="font-extrabold capitalize">{selected===today?'Hoje, ':''}{longDay(selected)}</h3>
   {!items?<p role="status">Carregando…</p>:!dayItems.length?<p className={card+' text-sm'}>Nenhum compromisso neste dia. <button type="button" className="underline" onClick={()=>setForm(emptyForm(selected))}>Adicionar</button></p>:
   <ul className="space-y-2">{dayItems.map(it=>{const cat=CATEGORIES[it.category],appt=it.source==='atendimento'?apptDetail(it.detail):null
    return <li key={it.ref+it.day} className={card+' flex gap-3 p-3'+(it.done?' opacity-60':'')} style={{borderLeft:`6px solid ${cat.color}`}}>
     {it.source==='treino'?<span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2" style={{borderColor:cat.color,background:it.done?cat.color:'transparent'}} title={it.done?'Treino registrado':'Registre o treino para marcar'}>{it.done&&<Check aria-hidden="true" className="h-4 w-4 text-white"/>}</span>:
      <button type="button" aria-pressed={it.done} aria-label={it.done?`Desmarcar ${it.title}`:`Marcar ${it.title} como feito`} onClick={()=>void toggle(it)}
       className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2" style={{borderColor:cat.color,background:it.done?cat.color:'transparent'}}>{it.done&&<Check aria-hidden="true" className="h-4 w-4 text-white"/>}</button>}
     <div className="min-w-0 flex-1">
      <p className="font-bold"><span className="mr-1 tabular-nums">{it.start_time??'Dia todo'}</span>· <span className={it.done?'line-through':''}>{cat.emoji} {it.title}</span></p>
      <p className="text-xs text-[#626274]">{sourceLabel(it)}{it.duration_min?` · ${it.duration_min} min`:''}{appt?` · ${statusLabels[appt.status as AppointmentStatus]??appt.status}`:''}{it.repeat!=='nao'&&it.source==='compromisso'?` · ${REPEATS[it.repeat]}`:''}</p>
      {it.reminders.length>0&&<p className="mt-0.5 flex items-center gap-1 text-xs text-[#626274]"><Bell aria-hidden="true" className="h-3.5 w-3.5"/>{it.reminders.map(m=>REMINDERS.find(r=>r.min===m)?.label).filter(Boolean).join(', ')}</p>}
      {it.notes&&<p className="mt-1 text-sm">{it.notes}</p>}
      {it.source==='treino'&&!it.done&&<p className="mt-1 text-xs">Registre o treino em “Meu treino” para marcar como feito.</p>}
      <div className="mt-2 flex flex-wrap gap-2">
       {it.source==='compromisso'&&<><Button type="button" variant="outline" onClick={()=>edit(it)}>Editar</Button><Button type="button" variant="outline" aria-label={`Apagar ${it.title}`} onClick={()=>void remove(it)}><Trash2 aria-hidden="true" className="h-4 w-4"/></Button></>}
       {it.source!=='treino'&&<Button type="button" variant="outline" onClick={()=>download(it)}><CalendarPlus aria-hidden="true" className="mr-1 h-4 w-4"/>Pôr no calendário do celular</Button>}
      </div>
     </div>
    </li>})}</ul>}
  </div>
  <PlannerSettings sound={sound} onSound={setSound}/>
 </section>
}

function EventEditor({form,onCancel,onSaved}:{form:PlannerForm,onCancel:()=>void,onSaved:(day:string)=>void}){
 const [f,setF]=useState(form),[busy,setBusy]=useState(false),[error,setError]=useState('')
 async function save(){setBusy(true);setError('');try{await savePlannerEvent(f);onSaved(f.day)}catch(err){setError(errorText(err,'Não foi possível salvar.'))}finally{setBusy(false)}}
 const toggleRem=(m:number)=>setF(v=>({...v,reminders:v.reminders.includes(m)?v.reminders.filter(x=>x!==m):[...v.reminders,m]}))
 return <div className={card+' space-y-3'} aria-label="Compromisso">
  <h3 className="text-lg font-extrabold">{f.id?'Editar compromisso':'Novo compromisso'}</h3>
  <label className="block font-semibold">O quê<span className="flex gap-2"><Input value={f.title} maxLength={80} placeholder="Ex.: Consulta no dentista" onChange={e=>setF({...f,title:e.target.value})}/>
   <VoiceButton label="Ditar o compromisso" onText={said=>setF(v=>({...v,title:appendSaid(v.title,said,80)}))}/></span></label>
  <fieldset><legend className="font-semibold">Categoria</legend><div className="mt-1 flex flex-wrap gap-2">{(Object.keys(CATEGORIES) as PlannerCategory[]).map(k=>
   <Button key={k} type="button" variant={f.category===k?'default':'outline'} aria-pressed={f.category===k} onClick={()=>setF({...f,category:k})}>{CATEGORIES[k].emoji} {CATEGORIES[k].label}</Button>)}</div></fieldset>
  <div className="grid gap-2 sm:grid-cols-3">
   <label className="block font-semibold">Dia<Input type="date" value={f.day} onChange={e=>setF({...f,day:e.target.value})}/></label>
   <label className="block font-semibold">Horário<Input type="time" value={f.time} onChange={e=>setF({...f,time:e.target.value,reminders:e.target.value?f.reminders:[]})}/><span className="block text-xs font-normal text-[#626274]">Em branco = dia todo</span></label>
   <label className="block font-semibold">Duração (min)<Input type="number" min={5} max={720} value={f.duration} onChange={e=>setF({...f,duration:e.target.value})}/></label>
  </div>
  <fieldset><legend className="font-semibold">Lembrete com som</legend>
   {!f.time&&<p className={muted}>Escolha o horário para ativar os lembretes.</p>}
   <div className="mt-1 flex flex-wrap gap-2">{REMINDERS.map(r=><label key={r.min} className={'flex min-h-11 items-center gap-2 rounded-md border px-3 '+(f.time?'':'opacity-50')}>
    <input type="checkbox" disabled={!f.time} checked={f.reminders.includes(r.min)} onChange={()=>toggleRem(r.min)}/>{r.label}</label>)}</div></fieldset>
  <div className="grid gap-2 sm:grid-cols-2">
   <label className="block font-semibold">Repetir<select className={field} value={f.repeat} onChange={e=>setF({...f,repeat:e.target.value as PlannerRepeat})}>{(Object.keys(REPEATS) as PlannerRepeat[]).map(k=><option key={k} value={k}>{REPEATS[k]}</option>)}</select></label>
   {f.repeat!=='nao'&&<label className="block font-semibold">Até (opcional)<Input type="date" value={f.until} min={f.day} onChange={e=>setF({...f,until:e.target.value})}/></label>}
  </div>
  <label className="block font-semibold">Observação<span className="flex items-start gap-2"><textarea className={field} rows={2} maxLength={300} value={f.notes} onChange={e=>setF({...f,notes:e.target.value})}/>
   <VoiceButton label="Ditar a observação" onText={said=>setF(v=>({...v,notes:appendSaid(v.notes,said,300)}))}/></span></label>
  {!f.id&&<p className={muted}>Dica: peça à Ísis por voz, tipo “marca dentista sexta às 15h com lembrete 1 hora antes”, e ela preenche tudo.</p>}
  {error&&<p role="alert">{error}</p>}
  <div className="flex flex-wrap gap-2"><Button type="button" disabled={busy} onClick={()=>void save()}>{busy?'Salvando…':'Salvar'}</Button><Button type="button" variant="outline" onClick={onCancel}>Cancelar</Button></div>
 </div>
}

// Aviso para ativar as notificações (lembretes com o app fechado).
function PushHint(){
 const [state,setState]=useState<'ok'|'off'|'unsupported'|null>(null),[msg,setMsg]=useState('')
 useEffect(()=>{if(!pushSupport().ok){setState('unsupported');return}currentSubscription().then(s=>setState(s?'ok':'off')).catch(()=>setState('off'))},[])
 if(state!=='off')return null
 return <div className="rounded-md bg-amber-50 p-3 text-sm"><p><b>Ative as notificações</b> para receber os lembretes mesmo com o app fechado.</p>
  <Button type="button" className="mt-2" onClick={()=>void enablePush().then(()=>setState('ok')).catch(err=>setMsg(errorText(err,'Não foi possível ativar.')))}><Bell aria-hidden="true" className="mr-1 h-4 w-4"/>Ativar notificações</Button>
  {msg&&<p role="alert" className="mt-1">{msg}</p>}</div>
}

function PlannerSettings({sound,onSound}:{sound:PlannerSound,onSound:(s:PlannerSound)=>void}){
 const [appt,setAppt]=useState<number[]|null>(null),[msg,setMsg]=useState('')
 useEffect(()=>{plannerSettings().then(s=>setAppt(s.appt_reminders)).catch(()=>setAppt([]))},[])
 async function save(next:{appt_reminders:number[],sound:PlannerSound}){setMsg('');try{await savePlannerSettings(next);setAppt(next.appt_reminders);onSound(next.sound);setMsg('Salvo.')}catch(err){setMsg(errorText(err,'Não foi possível salvar.'))}}
 return <details className={card}><summary className="min-h-11 cursor-pointer py-2 font-bold">Som e lembretes</summary>
  {!appt?<p role="status">Carregando…</p>:<div className="space-y-3">
   <label className="block font-semibold">Som do lembrete (com o app aberto)<div className="mt-1 flex gap-2"><select className={field+' mt-0'} value={sound} onChange={e=>void save({appt_reminders:appt,sound:e.target.value as PlannerSound})}>
    {(Object.keys(SOUNDS) as PlannerSound[]).map(k=><option key={k} value={k}>{SOUNDS[k]}</option>)}</select><Button type="button" variant="outline" onClick={()=>playSound(sound)}>Ouvir</Button></div></label>
   <p className={muted}>Com o app fechado, o lembrete chega como notificação com o som do seu celular.</p>
   <fieldset><legend className="font-semibold">Lembretes dos atendimentos com o profissional</legend>
    <p className={muted}>Você já recebe 24 h e 1 h antes. Quer mais algum?</p>
    <div className="mt-1 flex flex-wrap gap-2">{[{min:120,label:'2 h antes'},{min:30,label:'30 min antes'}].map(r=><label key={r.min} className="flex min-h-11 items-center gap-2 rounded-md border px-3">
     <input type="checkbox" checked={appt.includes(r.min)} onChange={()=>void save({appt_reminders:appt.includes(r.min)?appt.filter(x=>x!==r.min):[...appt,r.min],sound})}/>{r.label}</label>)}</div></fieldset>
   {msg&&<p role="status" className="text-sm">{msg}</p>}
  </div>}
 </details>
}

// Com o app aberto: toca o som e mostra o aviso na hora de cada lembrete (o push cuida do app fechado).
export function PlannerAlarm({owner}:{owner:string}){
 const [items,setItems]=useState<PlannerItem[]>([]),[alert,setAlert]=useState<{item:PlannerItem,min:number}|null>(null)
 const sound=useRef<PlannerSound>('sino'),since=useRef(Date.now())
 useEffect(()=>{let alive=true
  const load=()=>{const t=spToday();const d=new Date(t+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+1)
   myPlanner(t,d.toISOString().slice(0,10)).then(l=>{if(alive)setItems(l)}).catch(()=>{});plannerSettings().then(s=>{sound.current=s.sound}).catch(()=>{})}
  load();const t=setInterval(load,5*60000);return()=>{alive=false;clearInterval(t)}},[owner])
 useEffect(()=>{const tick=()=>{const now=Date.now(),due=dueReminders(items,since.current,now);since.current=now
   for(const d of due){let seen=false;try{seen=localStorage.getItem('pl:'+d.key)==='1';localStorage.setItem('pl:'+d.key,'1')}catch{/* sem armazenamento */}
    if(!seen){playSound(sound.current);setAlert({item:d.item,min:d.min})}}}
  const t=setInterval(tick,20000);return()=>clearInterval(t)},[items])
 if(!alert)return null
 return <div role="alertdialog" aria-label="Lembrete" className="fixed inset-x-3 bottom-20 z-50 mx-auto max-w-md rounded-2xl border-2 border-[#a5ce41] bg-white p-4 shadow-xl">
  <p className="flex items-center gap-2 font-extrabold"><Bell aria-hidden="true" className="h-5 w-5"/>{reminderText(alert.min)}: {alert.item.title}</p>
  <p className="text-sm text-[#626274]">{alert.item.start_time} · {sourceLabel(alert.item)}</p>
  <Button type="button" className="mt-2 w-full" onClick={()=>setAlert(null)}>Ok</Button>
 </div>
}
