import React,{Suspense,lazy,useEffect,useState} from 'react'
const EvolutionCharts=lazy(()=>import('@/components/Evolution').then(m=>({default:m.EvolutionCharts})))
import {AlertTriangle,CheckCircle2,XCircle} from 'lucide-react'
import {bestMarks,effortWord,evolutionHighlights,formatKg,newRecords,sessionVolume,shortDate,weeklySeries} from '@/lib/evolution'
import {readOwnProfile} from '@/lib/supabase/profiles'
import {openChat,sendChat,sendImageToStudent} from '@/lib/supabase/chat'
import {readParticipantLinks} from '@/lib/supabase/participantLinks'
import {reasonLabels,retentionList,type RetentionItem,type RetentionStudent} from '@/lib/retention'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {dayShort,deleteRoutineSession,effortLabel,listRoutineSessions,painLabels,recentDates,saveRoutineSession,sessionEntriesFrom,summarizeSessions,todayInfo,
 type DayKey,type Session,type SessionEntry,type TrainingDay} from '@/lib/supabase/routines'

const errorText=(err:unknown,fallback:string)=>err instanceof Error&&err.message?err.message:fallback
const card='rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4'
const field='mt-1 block w-full rounded-md border p-2 text-sm'
export const weekdayOf=(iso:string)=>todayInfo(new Date(iso+'T12:00:00-03:00')).day
// Data mais recente (hoje ou até 7 dias atrás) que cai no dia da semana do treino.
export const latestDateFor=(day:DayKey)=>{const d=recentDates();return d.find(x=>weekdayOf(x)===day)??d[0]}
export const dateLabel=(iso:string)=>{const t=todayInfo().iso,y=recentDates()[1];const [,m,d]=iso.split('-');return iso===t?'Hoje':iso===y?'Ontem':`${dayShort[weekdayOf(iso)]}, ${d}/${m}`}

// Aluno: registra o que fez num dia do treino (hoje ou até 7 dias atrás).
export function SessionForm({plan,day,existing,onDone,onCancel}:{plan:string,day:TrainingDay,existing?:Session,onDone:()=>void,onCancel:()=>void}){
 const dates=recentDates()
 const [date,setDate]=useState(existing?.done_on??latestDateFor(day.key))
 const [entries,setEntries]=useState<SessionEntry[]>(existing?.entries.length?existing.entries:sessionEntriesFrom(day))
 const [effort,setEffort]=useState<number>(existing?.effort??6),[pain,setPain]=useState<number>(existing?.pain??0),[note,setNote]=useState(existing?.note??'')
 const [busy,setBusy]=useState(false),[error,setError]=useState('')
 // Mudou séries, repetições ou carga à mão: a lista série a série deixa de valer (fica o resumo editado).
 const upd=(i:number,patch:Partial<SessionEntry>)=>setEntries(list=>list.map((e,j)=>{if(j!==i)return e;const next={...e,...patch};if('sets' in patch||'reps' in patch||'load' in patch)delete next.log;return next}))
 async function save(){setBusy(true);setError('');try{await saveRoutineSession({plan,day:day.key,date,effort,pain,note,entries});onDone()}catch(err){setError(errorText(err,'Não foi possível salvar.'))}finally{setBusy(false)}}
 async function remove(){if(!existing||!window.confirm('Apagar este registro?'))return;setBusy(true);try{await deleteRoutineSession(existing.session_id);onDone()}catch(err){setError(errorText(err,'Não foi possível apagar.'))}finally{setBusy(false)}}
 return <form className={card+' space-y-4 border-[#a5ce41]'} onSubmit={e=>{e.preventDefault();void save()}}>
  <h4 className="text-lg font-extrabold">Registrar treino · {day.name}</h4>
  <label className="block font-semibold">Quando você treinou?<select className={field} value={date} disabled={!!existing} onChange={e=>setDate(e.target.value)}>{dates.map(d=><option key={d} value={d}>{dateLabel(d)}</option>)}</select></label>
  <fieldset className="space-y-2"><legend className="font-semibold">Exercícios (desmarque o que não fez e ajuste o que mudou)</legend>
   <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" onClick={()=>setEntries(list=>list.map(e=>({...e,done:true})))}>✓ Marcar todos</Button><Button type="button" variant="outline" onClick={()=>setEntries(list=>list.map(e=>({...e,done:false})))}>Desmarcar todos</Button></div>
   {entries.map((e,i)=><div key={i} className={'rounded-md border p-2 '+(e.done?'border-[#dddee4]':'border-dashed border-[#b0b0bb] bg-[#f7f6f2]')}>
    <label className="flex min-h-11 items-center gap-2 font-bold"><input type="checkbox" className="h-5 w-5" checked={e.done} onChange={ev=>upd(i,{done:ev.target.checked})}/>{e.name}</label>
    {e.done&&<div className="grid grid-cols-3 gap-2">
     <label className="text-xs font-semibold">Séries<Input type="number" min={0} max={10} inputMode="numeric" value={e.sets??''} onChange={ev=>upd(i,{sets:ev.target.value===''?null:Number(ev.target.value)})}/></label>
     <label className="text-xs font-semibold">Repetições<Input maxLength={20} value={e.reps} onChange={ev=>upd(i,{reps:ev.target.value})}/></label>
     <label className="text-xs font-semibold">Carga<Input maxLength={40} value={e.load} placeholder="ex.: 10 kg" onChange={ev=>upd(i,{load:ev.target.value})}/></label>
    </div>}
   </div>)}
  </fieldset>
  <label className="block font-semibold">Esforço: {effort} de 10 · {effortLabel(effort)}<input type="range" min={1} max={10} step={1} value={effort} onChange={e=>setEffort(Number(e.target.value))} className="mt-2 block w-full accent-[#33325a]"/></label>
  <fieldset><legend className="font-semibold">Sentiu alguma dor?</legend><div className="mt-1 flex flex-wrap gap-2">{painLabels.map((l,i)=><Button key={l} type="button" variant={pain===i?'default':'outline'} aria-pressed={pain===i} onClick={()=>setPain(i)} className={pain===i&&i===2?'!bg-[#b42318] !text-white':''}>{l}</Button>)}</div></fieldset>
  <label className="block font-semibold">Recado para o profissional (opcional)<textarea className={field} rows={2} maxLength={500} value={note} onChange={e=>setNote(e.target.value)} placeholder={pain?'Onde doeu e em qual exercício?':'Como foi o treino?'}/></label>
  {error&&<p role="alert">{error}</p>}
  <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>Salvar registro</Button><Button type="button" variant="outline" disabled={busy} onClick={onCancel}>Cancelar</Button>
   {existing&&<Button type="button" variant="outline" disabled={busy} onClick={()=>void remove()}>Apagar</Button>}</div>
 </form>
}

// Mostra um treino registrado (aluno e profissional).
export function SessionCard({session,showStudent=false,history}:{session:Session,showStudent?:boolean,history?:Session[]}){
 const done=session.entries.filter(e=>e.done).length,volume=sessionVolume(session.entries)
 const records=history?newRecords(history.filter(h=>h.student_id===session.student_id&&h.done_on<session.done_on),session.entries):[]
 return <article className={card+(session.pain===2?' border-[#b42318]':session.pain===1?' border-amber-400':'')}>
  <header className="flex flex-wrap items-baseline justify-between gap-2"><h4 className="font-extrabold">{showStudent?`${session.student_name} · `:''}{dateLabel(session.done_on)} · {session.day_name||dayShort[session.day_key]}</h4>
   <span className="text-sm text-[#626274]">{done} de {session.entries.length} exercícios</span></header>
  <p className="mt-1 text-sm">{session.effort?`Esforço ${session.effort}/10 (${effortLabel(session.effort)})`:'Esforço não informado'}{' · '}
   <span className={session.pain===2?'font-bold text-[#b42318]':session.pain===1?'font-bold text-amber-700':''}>{session.pain>0&&<AlertTriangle aria-hidden="true" className="mr-1 inline h-4 w-4"/>}{painLabels[session.pain]}</span></p>
  {(volume>0||records.length>0)&&<p className="mt-1 text-sm">{volume>0&&<>Volume: <b>{formatKg(volume)} kg</b></>}{records.length>0&&<span className="ml-1 font-bold text-[#6a8a27]">· 🏆 {records.map(r=>`${r.name} ${r.kind==='carga'?formatKg(r.value)+' kg':'(volume)'}`).join(', ')}</span>}</p>}
  {session.note&&<p className="mt-2 rounded-md bg-[#f7f6f2] p-2 text-sm">“{session.note}”</p>}
  <details className="mt-2"><summary className="min-h-11 cursor-pointer py-2 text-sm font-bold">Ver exercícios</summary>
   <ul className="space-y-1 text-sm">{session.entries.map((e,i)=><li key={i} className="flex items-start gap-2">{e.done?<CheckCircle2 aria-label="feito" className="mt-0.5 h-4 w-4 shrink-0 text-[#6a8a27]"/>:<XCircle aria-label="não feito" className="mt-0.5 h-4 w-4 shrink-0 text-[#b0b0bb]"/>}
    <span><b>{e.name}</b>{e.done&&e.log?.length?' — '+e.log.map(l=>`${l.reps||'?'}${l.load?` × ${l.load}`:''}`).join(' | '):e.done&&[e.sets!==null?`${e.sets} séries`:'',e.reps?`${e.reps} rep.`:'',e.load].filter(Boolean).length?' — '+[e.sets!==null?`${e.sets} séries`:'',e.reps?`${e.reps} rep.`:'',e.load].filter(Boolean).join(' · '):''}{!e.done&&' — não fez'}
     {e.effort&&<span className="block text-xs text-[#626274]">Esforço {e.effort}/10 ({effortWord(e.effort)})</span>}
     {e.note&&<span className="block text-xs text-[#626274]">Obs.: “{e.note}”</span>}</span></li>)}</ul></details>
 </article>
}

// Profissional: gera o relatório de evolução (imagem) e manda ao aluno no chat do app.
export function SendReport({sessions,student,studentName}:{sessions:Session[],student:string,studentName:string}){
 const first=(studentName||'').split(' ')[0]||'tudo bem'
 const [img,setImg]=useState<{blob:Blob,url:string}|null>(null),[caption,setCaption]=useState(`Oi, ${first}! Olha a sua evolução nas últimas semanas 💪 Bora manter o ritmo!`)
 const [busy,setBusy]=useState(''),[note,setNote]=useState('')
 useEffect(()=>()=>{if(img)URL.revokeObjectURL(img.url)},[img])
 async function make(){setBusy('gerando');setNote('')
  try{const me=await readOwnProfile().catch(()=>null),{progressReportImage}=await import('@/lib/shareImages')
   const weekly=weeklySeries(sessions).slice(-8)
   const blob=await progressReportImage({student:first,coach:me?.display_name||'seu profissional',period:weekly.length>1?`Semanas de ${weekly[0].label} a ${weekly[weekly.length-1].label}`:'Esta semana',
    weekly,highlights:evolutionHighlights(sessions).filter(h=>!h.startsWith('Relatou dor')),marks:bestMarks(sessions).slice(0,4).map(m=>({name:m.name,text:`${formatKg(m.kg as number)} kg (${shortDate(m.kgDate)})`}))})
   setImg({blob,url:URL.createObjectURL(blob)})}
  catch(err){setNote(errorText(err,'Não foi possível gerar o relatório.'))}finally{setBusy('')}}
 async function send(){if(!img)return;setBusy('enviando');setNote('')
  try{await sendImageToStudent(student,img.blob,caption.trim());setNote(`✓ Enviado no chat para ${first}.`);setImg(null)}
  catch(err){setNote(errorText(err,'Não foi possível enviar.'))}finally{setBusy('')}}
 return <div className="space-y-2 rounded-md bg-[#f7f6f2] p-3">
  {!img?<Button type="button" disabled={!!busy} onClick={()=>void make()}>{busy?'Gerando…':`📊 Enviar relatório de evolução para ${first}`}</Button>
  :<><img src={img.url} alt={`Relatório de evolução de ${first}`} className="max-h-96 rounded-md border"/>
   <label className="block text-sm font-semibold">Mensagem junto (pode editar)<textarea className={field} rows={2} maxLength={500} value={caption} onChange={e=>setCaption(e.target.value)}/></label>
   <div className="flex flex-wrap gap-2"><Button type="button" disabled={!!busy} onClick={()=>void send()}>{busy==='enviando'?'Enviando…':'Enviar no chat'}</Button>
    <Button type="button" variant="outline" disabled={!!busy} onClick={()=>setImg(null)}>Cancelar</Button></div></>}
  {note&&<p role="status" className="text-sm">{note}</p>}
 </div>
}

// Painel de retenção: quem precisa de atenção e quem merece elogio, com mensagem pronta para o chat do app.
function RetentionRow({item}:{item:RetentionItem}){
 const [open,setOpen]=useState(false),[text,setText]=useState(item.message),[busy,setBusy]=useState(false),[sent,setSent]=useState(false),[error,setError]=useState('')
 async function send(){setBusy(true);setError('');try{await sendChat(await openChat(item.student_id),text);setSent(true);setOpen(false)}catch(err){setError(errorText(err,'Não foi possível enviar.'))}finally{setBusy(false)}}
 const tone=item.reason==='recorde'?'bg-[#eef6dc] text-[#3f5a12]':item.reason==='dor'?'bg-red-50 text-[#b42318]':'bg-amber-50 text-amber-800'
 return <li className="space-y-2 py-2">
  <div className="flex flex-wrap items-center justify-between gap-2"><span><b>{item.name}</b> <span className={'ml-1 rounded-full px-2 py-0.5 text-xs font-bold '+tone}>{reasonLabels[item.reason]}</span><span className="block text-sm text-[#626274]">{item.detail}</span></span>
   {sent?<span className="text-sm font-bold text-[#6a8a27]">✓ Mensagem enviada</span>:<Button type="button" variant="outline" onClick={()=>setOpen(v=>!v)}>{item.reason==='recorde'?'Parabenizar':'Mandar mensagem'}</Button>}</div>
  {open&&<div className="space-y-2"><textarea aria-label={'Mensagem para '+item.name} className={field} rows={3} maxLength={2000} value={text} onChange={e=>setText(e.target.value)}/>
   <div className="flex gap-2"><Button type="button" disabled={busy||!text.trim()} onClick={()=>void send()}>{busy?'Enviando…':'Enviar no chat do app'}</Button><Button type="button" variant="outline" onClick={()=>setOpen(false)}>Cancelar</Button></div></div>}
  {error&&<p role="alert" className="text-sm">{error}</p>}
 </li>
}
export function RetentionPanel({owner,sessions}:{owner:string,sessions:Session[]}){
 const [students,setStudents]=useState<RetentionStudent[]|null>(null),[error,setError]=useState('')
 useEffect(()=>{let live=true;(async()=>{const all:RetentionStudent[]=[]
   for(let page=1;page<=5;page++){const rows=await readParticipantLinks({id:owner,role:'profissional'},page);all.push(...rows.filter(r=>r.state==='active').map(r=>({student_id:r.student_id,name:r.participant_name,accepted_at:r.accepted_at})));if(rows.length<20)break}
   if(live)setStudents(all)})().catch(err=>{if(live)setError(errorText(err,'Não foi possível carregar seus alunos.'))});return()=>{live=false}},[owner])
 if(error)return <p role="alert">{error}</p>
 if(!students)return <p role="status">Carregando seus alunos…</p>
 if(!students.length)return null
 const items=retentionList(students,sessions,todayInfo().iso),care=items.filter(i=>i.reason!=='recorde'),praise=items.filter(i=>i.reason==='recorde')
 return <section className={card+' space-y-2'} aria-label="Retenção">
  <h4 className="text-lg font-extrabold">Retenção: quem precisa de você hoje</h4>
  {!items.length?<p className="text-sm text-[#626274]">Tudo em dia: nenhum aluno parado, com dor ou caindo de frequência. 👏</p>
  :<>{care.length>0&&<ul className="divide-y divide-[#eeedf4]">{care.map(i=><RetentionRow key={i.student_id} item={i}/>)}</ul>}
   {praise.length>0&&<><h5 className="pt-2 font-bold">Para elogiar 🏆</h5><ul className="divide-y divide-[#eeedf4]">{praise.map(i=><RetentionRow key={i.student_id} item={i}/>)}</ul></>}</>}
  <p className="text-xs text-[#626274]">Dica: peça à Ísis "escreve uma mensagem para cada aluno parado" e envie no chat com um toque.</p>
 </section>
}

// Profissional: o que os alunos fizeram (resumo de todos + lista do aluno escolhido).
export function ProActivity({student,owner,only=false}:{student:string,owner:string,only?:boolean}){
 const [all,setAll]=useState<Session[]>([]),[error,setError]=useState(''),[loading,setLoading]=useState(true)
 useEffect(()=>{let live=true;setLoading(true);listRoutineSessions(null).then(r=>{if(live)setAll(r)}).catch(err=>{if(live)setError(errorText(err,'Não foi possível carregar os registros.'))}).finally(()=>{if(live)setLoading(false)});return()=>{live=false}},[owner])
 const summary=summarizeSessions(all),mine=all.filter(s=>s.student_id===student),today=todayInfo().iso
 return <section className="space-y-3" aria-label="Acompanhamento">
  <h3 className="text-lg font-extrabold">{only?'O que este aluno fez':'O que seus alunos fizeram'}</h3>
  {error&&<p role="alert">{error}</p>}
  {!only&&!loading&&<RetentionPanel owner={owner} sessions={all}/>}
  {only?null:loading?<p role="status">Carregando…</p>:!summary.length?<p className={card+' text-sm'}>Quando um aluno registrar um treino, ele aparece aqui: o que fez, a carga, o esforço e se sentiu dor.</p>:
   <ul className="flex gap-2 overflow-x-auto pb-1">{summary.map(s=><li key={s.student_id} className={card+' min-w-48 shrink-0 p-3 text-sm'+(s.pain?' border-amber-400':'')}>
    <p className="font-bold">{s.student_name}</p><p>{s.week} treino{s.week===1?'':'s'} em 7 dias</p><p className="text-[#626274]">Último: {dateLabel(s.last.done_on)}{s.last.done_on===today?' ✓':''}</p>
    {s.pain&&<p className="font-bold text-amber-700"><AlertTriangle aria-hidden="true" className="mr-1 inline h-4 w-4"/>Relatou dor</p>}</li>)}</ul>}
  {!loading&&student&&mine.length>0&&<details className={card}><summary className="min-h-11 cursor-pointer py-2 font-bold">Evolução deste aluno (gráficos)</summary><div className="mt-2 space-y-3"><SendReport sessions={mine} student={student} studentName={mine[0].student_name}/><Suspense fallback={<p role="status">Carregando…</p>}><EvolutionCharts sessions={mine}/></Suspense></div></details>}
  {!loading&&student&&<><h4 className="font-bold">Registros deste aluno</h4>{mine.length?<div className="space-y-2">{mine.slice(0,20).map(s=><SessionCard key={s.session_id} session={s} history={mine}/>)}</div>:<p className="text-sm text-[#626274]">Este aluno ainda não registrou treinos.</p>}</>}
 </section>
}

export type {DayKey}
