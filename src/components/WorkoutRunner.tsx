import React,{useEffect,useMemo,useRef,useState} from 'react'
import {CheckCircle2,Pause,Play,SkipForward,TrendingDown,TrendingUp,Minus,Volume2,VolumeX,X} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import ExerciseAnimationView from '@/components/ExerciseAnimationView'
import {YoutubePlayer} from '@/components/VideoFeed'
import {resolveExercise,useExerciseLibrary} from '@/lib/supabase/exerciseLibrary'
import {effortLabel,painLabels,saveRoutineSession,todayInfo,workoutDraftKey,type Exercise,type Session,type SessionEntry,type TrainingDay} from '@/lib/supabase/routines'
import {formatKg,newRecords,parseKg,parseRestSeconds,sessionVolume,suggestLoad} from '@/lib/evolution'
import {durationSeconds,itemSummary,modeOf,trainingModes} from '@/lib/trainingModes'

const card='rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4'
const errorText=(err:unknown,fallback:string)=>err instanceof Error&&err.message?err.message:fallback
type SetLog={reps:string,load:string}
// Esforço por exercício: escolha rápida (escala de 1 a 10).
const effortChoices=[{v:3,l:'Leve'},{v:5,l:'Moderado'},{v:7,l:'Pesado'},{v:9,l:'Muito pesado'},{v:10,l:'Máximo'}] as const
// Treino em andamento guardado neste aparelho a cada série: se o app fechar, o aluno continua de onde parou.
type Saved={v:1,date:string,startedAt:number,index:number,logs:SetLog[][],efforts:(number|null)[],notes:string[]}
const storeKey=workoutDraftKey
function readSaved(plan:string,day:string,size:number,date:string):Saved|null{
 try{const raw=localStorage.getItem(storeKey(plan,day));if(!raw)return null;const v=JSON.parse(raw) as Saved
  if(v?.v!==1||v.date!==date||!Array.isArray(v.logs)||v.logs.length!==size||!v.logs.some(l=>Array.isArray(l)&&l.length)){localStorage.removeItem(storeKey(plan,day));return null}
  return {...v,index:Math.min(Math.max(0,Number(v.index)||0),size-1),efforts:Array.from({length:size},(_,i)=>typeof v.efforts?.[i]==='number'?v.efforts[i]:null),notes:Array.from({length:size},(_,i)=>typeof v.notes?.[i]==='string'?v.notes[i].slice(0,200):'')}}
 catch{return null}
}
const writeSaved=(plan:string,day:string,v:Saved)=>{try{localStorage.setItem(storeKey(plan,day),JSON.stringify(v))}catch{/* sem armazenamento */}}
const clearSaved=(plan:string,day:string)=>{try{localStorage.removeItem(storeKey(plan,day))}catch{/* sem armazenamento */}}
const fmt=(s:number)=>s>=3600?`${Math.floor(s/3600)}:${String(Math.floor(s/60)%60).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`:`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`

// Som do alarme (sem arquivo de som). O áudio é "destravado" no toque em "Série feita" (exigência do iPhone/Android),
// assim o alarme toca mesmo quando o descanso termina sem ninguém tocar na tela.
let audio:AudioContext|null=null
function unlockAudio(){try{const Ctx=window.AudioContext||(window as unknown as {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;if(!Ctx)return;if(!audio)audio=new Ctx();if(audio.state==='suspended')void audio.resume()}catch{/* sem som */}}
function tone(freq:number,times:number,length=0.2,gap=0.3,volume=0.6){try{unlockAudio();const ctx=audio;if(!ctx)return
 for(let i=0;i<times;i++){const o=ctx.createOscillator(),g=ctx.createGain();o.type='square';o.frequency.value=freq;o.connect(g);g.connect(ctx.destination);const t=ctx.currentTime+i*gap;g.gain.setValueAtTime(volume,t);g.gain.exponentialRampToValueAtTime(0.001,t+length);o.start(t);o.stop(t+length+0.02)}}catch{/* sem som */}}
const tick321=()=>tone(880,1,0.12,0.3,0.35)
function alarm(){tone(1320,4,0.28,0.38);try{navigator.vibrate?.([500,150,500,150,800])}catch{/* sem vibração */}}
// Se o app estiver em segundo plano quando o descanso acabar, avisa por notificação (se o aluno já permitiu).
function notifyRestEnd(next:string){try{if(document.visibilityState==='visible'||typeof Notification==='undefined'||Notification.permission!=='granted')return
 void navigator.serviceWorker?.ready.then(r=>r.showNotification('⏱️ Descanso terminou',{body:next,tag:'369-descanso',renotify:true,requireInteraction:false} as NotificationOptions)).catch(()=>{})}catch{/* sem notificação */}}

function SuggestionBox({sessions,name}:{sessions:Session[],name:string}){
 const s=suggestLoad(sessions,name),Icon=s.kind==='subir'?TrendingUp:s.kind==='reduzir'?TrendingDown:Minus
 return <p className={'flex items-start gap-2 rounded-md p-2 text-sm '+(s.kind==='subir'?'bg-[#eef6dc]':s.kind==='reduzir'?'bg-red-50':'bg-[#f7f6f2]')}><Icon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0"/><span><b>Sugestão de carga:</b> {s.text}</span></p>
}

// Treino guiado: um exercício por vez, séries marcadas uma a uma, descanso com cronômetro e registro no final.
export default function WorkoutRunner({plan,day,sessions,coach=null,onClose,onSaved}:{plan:string,day:TrainingDay,sessions:Session[],coach?:string|null,onClose:()=>void,onSaved:()=>void}){
 const library=useExerciseLibrary()
 const items=day.items
 const [saved]=useState(()=>readSaved(plan,day.key,items.length,todayInfo().iso))
 const [index,setIndex]=useState(saved?.index??0)
 const [logs,setLogs]=useState<SetLog[][]>(()=>saved?.logs.map(l=>Array.isArray(l)?l.slice(0,30):[])??items.map(()=>[]))
 const [efforts,setEfforts]=useState<(number|null)[]>(()=>saved?.efforts??items.map(()=>null))
 const [notes,setNotes]=useState<string[]>(()=>saved?.notes??items.map(()=>''))
 const [ask,setAsk]=useState<number|null>(null) // exercício que acabou de terminar: pergunta o esforço
 const [resumed,setResumed]=useState(!!saved)
 const [draft,setDraft]=useState<SetLog>({reps:'',load:''})
 // Descanso guardado como "termina em" (horário), para não atrasar quando a tela apaga ou o app vai para segundo plano.
 const [rest,setRestState]=useState<{left:number,total:number,paused:boolean,endAt:number}|null>(null)
 const [restDone,setRestDone]=useState(false)
 const setRest=(next:{left:number,total:number,paused:boolean}|null|((r:{left:number,total:number,paused:boolean,endAt:number}|null)=>{left:number,total:number,paused:boolean}|null))=>setRestState(prev=>{const v=typeof next==='function'?next(prev):next;if(!v)return null;return {...v,endAt:Date.now()+v.left*1000}})
 const [sound,setSound]=useState(true),[finishing,setFinishing]=useState(false)
 const [done_,setDone]=useState<{entries:SessionEntry[],minutes:number}|null>(null),[sharing,setSharing]=useState(''),[shareNote,setShareNote]=useState('')
 const [effort,setEffort]=useState(6),[pain,setPain]=useState(0),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const mode=modeOf(day.mode),cardio=mode!=='musculacao',info=trainingModes[mode]
 // Cronômetro geral do treino (todas as modalidades).
 const [startedAt]=useState(()=>saved&&Date.now()-saved.startedAt<6*3600000?saved.startedAt:Date.now()),[now,setNow]=useState(()=>Date.now())
 useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(t)},[])
 // Cronômetro do bloco: regressivo quando o item tem tempo (ex.: 10 min, 40s); progressivo quando não tem (ex.: 5 km).
 const [work,setWork]=useState<{start:number,total:number,pausedAt:number|null,paused:number}|null>(null)
 const it:Exercise|undefined=items[index]
 const target=it?.sets??(cardio?1:3)
 const done=logs[index]?.length??0
 // Prefill: repetições prescritas e carga sugerida (ou a da última série).
 useEffect(()=>{if(!it)return;setWork(null);const prev=logs[index][logs[index].length-1]
  if(cardio){setDraft({reps:prev?.reps??(it.dur||it.reps||''),load:prev?.load??(it.dist||it.load||'')});return}
  const sug=suggestLoad(sessions,it.name)
  setDraft({reps:prev?.reps??(it.reps.match(/\d+/)?.[0]??it.reps),load:prev?.load??(sug.nextKg!==null?`${sug.nextKg} kg`:it.load)})
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[index,done])
 // Mantém a tela acesa durante o treino, quando o navegador permite.
 // O navegador solta a trava quando o app sai da tela; ao voltar, pede de novo.
 useEffect(()=>{let lock:{release:()=>Promise<void>}|null=null,alive=true;const nav=navigator as unknown as {wakeLock?:{request:(t:'screen')=>Promise<{release:()=>Promise<void>}>}}
  const ask=()=>{if(document.visibilityState==='visible')nav.wakeLock?.request('screen').then(l=>{if(alive)lock=l;else void l.release().catch(()=>{})}).catch(()=>{})}
  ask();document.addEventListener('visibilitychange',ask);return()=>{alive=false;document.removeEventListener('visibilitychange',ask);void lock?.release().catch(()=>{})}},[])
 // Cronômetro de descanso.
 const soundRef=useRef(sound);soundRef.current=sound
 const nextLabel=useRef('');nextLabel.current=it?(done<target?`Hora da série ${done+1} de ${target} · ${it.name}`:`Próximo exercício: ${it.name}`):''
 useEffect(()=>{if(!rest||rest.paused)return
  const step=()=>{const left=Math.max(0,Math.ceil((rest.endAt-Date.now())/1000))
   if(left<=0){if(soundRef.current)alarm();else try{navigator.vibrate?.([500,150,500,150,800])}catch{/* sem vibração */}
    notifyRestEnd(nextLabel.current);setRestState(null);setRestDone(true);return}
   if(left!==rest.left){if(soundRef.current&&left<=3)tick321();setRestState(r=>r&&{...r,left})}}
  const t=setInterval(step,250);document.addEventListener('visibilitychange',step);return()=>{clearInterval(t);document.removeEventListener('visibilitychange',step)}},[rest])
 const workTotal=it?durationSeconds(it.dur||''):0
 const workElapsed=work?Math.floor(((work.pausedAt??now)-work.start-work.paused)/1000):0
 const workLeft=work&&work.total>0?Math.max(0,work.total-workElapsed):0
 const workRef=useRef<()=>void>(()=>{})
 useEffect(()=>{if(!work||work.pausedAt||work.total<=0)return
  const step=()=>{const el=Math.floor((Date.now()-work.start-work.paused)/1000),left=work.total-el
   if(left<=0){if(soundRef.current)alarm();else try{navigator.vibrate?.([500,150,500,150,800])}catch{/* sem vibração */}notifyRestEnd('Bloco concluído: '+(it?.name??''));workRef.current();return}
   if(soundRef.current&&left<=3)tick321()}
  const t=setInterval(step,1000);document.addEventListener('visibilitychange',step);return()=>{clearInterval(t);document.removeEventListener('visibilitychange',step)}},[work])
 function startWork(){unlockAudio();setRestDone(false);setWork({start:Date.now(),total:workTotal,pausedAt:null,paused:0})}
 function toggleWork(){setWork(w=>w&&(w.pausedAt?{...w,paused:w.paused+Date.now()-w.pausedAt,pausedAt:null}:{...w,pausedAt:Date.now()}))}
 function finishWork(){const el=work?Math.floor(((work.pausedAt??Date.now())-work.start-work.paused)/1000):0;setWork(null);completeSet(el>0?fmt(el):undefined)}
 workRef.current=finishWork
 // Aviso grande de "acabou o descanso" por alguns segundos.
 useEffect(()=>{if(!restDone)return;const t=setTimeout(()=>setRestDone(false),6000);return()=>clearTimeout(t)},[restDone])
 // Grava no aparelho a cada série, esforço ou observação.
 useEffect(()=>{if(logs.some(l=>l.length))writeSaved(plan,day.key,{v:1,date:todayInfo().iso,startedAt,index,logs,efforts,notes})},[plan,day.key,startedAt,index,logs,efforts,notes])
 const resolved=useMemo(()=>it?resolveExercise(it.name,library):null,[it,library])
 const totalSets=items.reduce((n,x)=>n+(x.sets??(cardio?1:3)),0),doneSets=logs.reduce((n,l)=>n+l.length,0)

 function completeSet(timeDone?:string){if(!it)return;unlockAudio();setRestDone(false);const next=[...logs];next[index]=[...next[index],{reps:(timeDone??draft.reps).trim(),load:draft.load.trim()}];setLogs(next)
  const nowDone=next[index].length
  if((nowDone<target||index<items.length-1)&&(!cardio||it.rest.trim()))setRest({left:parseRestSeconds(it.rest),total:parseRestSeconds(it.rest),paused:false})
  if(nowDone>=target){if(efforts[index]===null)setAsk(index);goNext()}}
 function undoSet(){setLogs(l=>l.map((x,i)=>i===index?x.slice(0,-1):x));setRest(null)}
 const setEffortOf=(i:number,v:number)=>{setEfforts(e=>e.map((x,j)=>j===i?v:x));setAsk(null)}
 function goNext(){if(index<items.length-1)setIndex(index+1);else{setRest(null);setFinishing(true)}}
 function skip(){setRest(null);goNext()}
 function entries():SessionEntry[]{return items.map((x,i)=>{const l=logs[i];if(!l.length)return{name:x.name,done:false,sets:null,reps:'',load:''}
  const best=l.reduce((a,b)=>(parseKg(b.load)??-1)>(parseKg(a.load)??-1)?b:a,l[0])
  const out:SessionEntry={name:x.name,done:true,sets:l.length,reps:l[l.length-1].reps.slice(0,20),load:best.load.slice(0,40),log:l.slice(0,30).map(v=>({reps:v.reps.slice(0,20),load:v.load.slice(0,40)}))}
  const ef=efforts[i];if(ef!==null)out.effort=ef;if(notes[i].trim())out.note=notes[i].trim().slice(0,200);return out})}
 async function save(){setBusy(true);setError('');try{const ents=entries();await saveRoutineSession({plan,day:day.key,date:todayInfo().iso,effort,pain,note,entries:ents});clearSaved(plan,day.key);setDone({entries:ents,minutes:Math.max(1,Math.round((Date.now()-startedAt)/60000))})}catch(err){setError(errorText(err,'Não foi possível salvar.'))}finally{setBusy(false)}}
 function leave(){if(doneSets===0){clearSaved(plan,day.key);onClose();return}
  if(window.confirm('Sair agora? O que você já fez fica guardado neste aparelho: abra o treino de novo hoje para continuar. Para mandar ao seu profissional, toque em "Finalizar treino" e salve.'))onClose()}
 function discard(){if(!window.confirm('Descartar este treino? As séries marcadas hoje serão apagadas deste aparelho.'))return;clearSaved(plan,day.key);onClose()}
 // Pergunta rápida do esforço do exercício que acabou de terminar.
 const askBox=ask!==null&&items[ask]?<div className={card+' space-y-2 border-[#33325a]'} role="group" aria-label={'Esforço em '+items[ask].name}>
   <p className="font-extrabold">Como foi o esforço em {items[ask].name}?</p>
   <div className="flex flex-wrap gap-2">{effortChoices.map(c=><Button key={c.v} type="button" variant="outline" onClick={()=>setEffortOf(ask,c.v)}>{c.l}</Button>)}
    <Button type="button" variant="ghost" onClick={()=>setAsk(null)}>Pular</Button></div></div>:null

 const header=<div className="flex items-center justify-between gap-2">
  <div><p className="text-xs font-bold uppercase tracking-wider text-[#6a8a27]">{cardio?`${info.emoji} ${info.label}`:'Treino guiado'} · {day.name}</p><p className="text-sm text-[#626274]">{doneSets} de {totalSets} {cardio?'etapas':'séries'} · <span className="font-bold tabular-nums text-[#33325a]" role="timer" aria-label="Tempo total do treino">⏱ {fmt(Math.floor((now-startedAt)/1000))}</span></p></div>
  <div className="flex gap-1"><Button type="button" variant="outline" aria-label={sound?'Desligar som':'Ligar som'} onClick={()=>setSound(v=>!v)}>{sound?<Volume2 aria-hidden="true" className="h-4 w-4"/>:<VolumeX aria-hidden="true" className="h-4 w-4"/>}</Button>
   <Button type="button" variant="outline" aria-label="Sair do treino" onClick={leave}><X aria-hidden="true" className="h-4 w-4"/></Button></div></div>
 const progress=<div className="h-2 overflow-hidden rounded-full bg-[#eeedf4]" role="progressbar" aria-valuemin={0} aria-valuemax={totalSets} aria-valuenow={doneSets}><div className="h-full bg-[#a5ce41] transition-all" style={{width:`${totalSets?doneSets/totalSets*100:0}%`}}/></div>

 // Treino salvo: cartão para os stories (gerado no aparelho, sem enviar nada a servidor).
 if(done_){const today=todayInfo().iso,ents=done_.entries
  const weekCount=1+new Set(sessions.filter(s=>s.done_on<=today&&Date.parse(s.done_on)>=Date.parse(today)-6*86400000&&!(s.plan_id===plan&&s.day_key===day.key&&s.done_on===today)).map(s=>s.plan_id+s.day_key+s.done_on)).size
  const recs=newRecords(sessions,ents,{plan,day:day.key,date:today})
  async function share(){setSharing('gerando');setShareNote('')
   try{const {workoutStoryImage,shareOrDownload}=await import('@/lib/shareImages')
    const [,m,d]=today.split('-')
    const blob=await workoutStoryImage({dayName:day.name,date:`${d}/${m}`,minutes:done_.minutes,doneSets:ents.reduce((n,e)=>n+(e.done?e.log?.length??e.sets??0:0),0),exercises:ents.filter(e=>e.done).length,volumeKg:sessionVolume(ents),
     records:recs.map(r=>({name:r.name,text:r.kind==='carga'?`${formatKg(r.value)} kg`:`volume ${formatKg(r.value)} kg`})),weekCount,coach,cardio})
    const how=await shareOrDownload(blob,`treino-369-${today}.png`,'Treino concluído no 369 WELLNESS 💪')
    setShareNote(how==='baixado'?'Imagem salva no aparelho. Abra o Instagram e poste nos stories.':how==='compartilhado'?'Pronto! 🔥':'')}
   catch(err){setShareNote(errorText(err,'Não foi possível gerar a imagem.'))}finally{setSharing('')}}
  return <section className={card+' space-y-4 border-[#a5ce41] text-center'} aria-label="Treino salvo">
   <p className="text-3xl">🎉</p><p className="text-xl font-extrabold">Treino salvo!{coach?` ${coach} já pode ver.`:''}</p>
   <p className="text-[#45445f]">Mostre para os amigos: gere o cartão do treino e poste nos stories.</p>
   <div className="flex flex-wrap justify-center gap-2"><Button type="button" className="!bg-[#a5ce41] !text-[#33325a]" disabled={!!sharing} onClick={()=>void share()}>{sharing?'Gerando…':'📸 Compartilhar nos stories'}</Button>
    <Button type="button" variant="outline" onClick={onSaved}>Concluir</Button></div>
   {shareNote&&<p role="status" className="text-sm">{shareNote}</p>}
  </section>}
 if(finishing){const ents=entries(),count=ents.filter(e=>e.done).length,volume=sessionVolume(ents),records=newRecords(sessions,ents,{plan,day:day.key,date:todayInfo().iso})
  return <section className={card+' space-y-4 border-[#a5ce41]'} aria-label="Treino concluído">{header}{progress}
   <p className="text-xl font-extrabold">{count===items.length?'Parabéns! Treino do dia concluído! 🔥':`Treino finalizado: ${count} de ${items.length} ${cardio?'etapas':'exercícios'}.`} <span className="block text-base font-semibold text-[#626274]">Tempo total: {fmt(Math.floor((now-startedAt)/1000))}</span></p>
   {askBox}
   {!cardio&&volume>0&&<p className="rounded-md bg-[#f7f6f2] p-2 text-sm"><b>Volume do treino:</b> {formatKg(volume)} kg <span className="text-[#626274]">(repetições × carga de todas as séries)</span></p>}
   {records.length>0&&<div className="rounded-md bg-[#eef6dc] p-3 text-sm" role="status"><p className="font-extrabold">🏆 {records.length===1?'Novo recorde!':'Novos recordes!'}</p>
    <ul className="mt-1 space-y-0.5">{records.map(r=><li key={r.name+r.kind}><b>{r.name}</b>: {r.kind==='carga'?'maior carga':'maior volume'}, {formatKg(r.value)} kg (antes {formatKg(r.before)} kg)</li>)}</ul></div>}
   <ul className="space-y-2 text-sm">{ents.map((e,i)=><li key={i}>{e.done?'✓':'—'} <b>{e.name}</b>{e.done?(cardio?` · ${e.reps||'feito'}${e.load?` · ${e.load}`:''}${(e.sets??1)>1?` (${e.sets}×)`:''}`:` · ${(e.log??[]).map(l=>`${l.reps||'?'}${l.load?` × ${l.load}`:''}`).join(' | ')}`):' · não fez'}
    {e.done&&<span className="mt-1 flex flex-wrap items-center gap-1 text-xs"><span className="text-[#626274]">Esforço:</span>{effortChoices.map(c=><button key={c.v} type="button" aria-pressed={efforts[i]===c.v} onClick={()=>setEffortOf(i,c.v)} className={'min-h-8 rounded-full border px-2 '+(efforts[i]===c.v?'border-[#33325a] bg-[#33325a] text-white':'border-[#dddee4] bg-white')}>{c.l}</button>)}</span>}
    {notes[i].trim()&&<span className="block text-xs text-[#626274]">Obs.: {notes[i]}</span>}</li>)}</ul>
   <label className="block font-semibold">Esforço do treino: {effort} de 10 · {effortLabel(effort)}<input type="range" min={1} max={10} value={effort} onChange={e=>setEffort(Number(e.target.value))} className="mt-2 block w-full accent-[#33325a]"/></label>
   <fieldset><legend className="font-semibold">Sentiu alguma dor?</legend><div className="mt-1 flex flex-wrap gap-2">{painLabels.map((l,i)=><Button key={l} type="button" variant={pain===i?'default':'outline'} aria-pressed={pain===i} onClick={()=>setPain(i)} className={pain===i&&i===2?'!bg-[#b42318] !text-white':''}>{l}</Button>)}</div></fieldset>
   <label className="block font-semibold">Recado para o profissional (opcional)<textarea className="mt-1 block w-full rounded-md border p-2 text-sm" rows={2} maxLength={500} value={note} onChange={e=>setNote(e.target.value)}/></label>
   {error&&<p role="alert">{error}</p>}
   <div className="flex flex-wrap gap-2"><Button type="button" disabled={busy||count===0} onClick={()=>void save()}>Salvar treino</Button><Button type="button" variant="outline" onClick={()=>{setFinishing(false);setIndex(items.length-1)}}>Voltar</Button><Button type="button" variant="ghost" onClick={discard}>Descartar treino</Button></div>
   {count===0&&<p className="text-sm">Marque pelo menos uma série para salvar.</p>}
  </section>}
 if(!it)return null
 return <section className={card+' space-y-4 border-[#a5ce41]'} aria-label="Treino guiado">{header}{progress}
  {resumed&&<p className="flex items-start justify-between gap-2 rounded-md bg-[#eef6dc] p-2 text-sm" role="status"><span>Continuando de onde você parou: {doneSets} {cardio?'etapa(s)':'série(s)'} já feita(s) hoje.</span><button type="button" className="font-bold underline" onClick={()=>setResumed(false)}>OK</button></p>}
  {askBox}
  <div><p className="text-sm text-[#626274]">Exercício {index+1} de {items.length}</p><h3 className="text-2xl font-extrabold">{it.name}</h3>
   <p>{itemSummary(mode,it)}</p>
   {it.notes&&<p className="text-sm text-[#626274]">{it.notes}</p>}</div>
  {rest?<div className="space-y-3 rounded-[12px_30px_12px_30px] bg-[#33325a] p-5 text-center text-[#f7f6f2]" role="timer" aria-live="polite">
    <p className="text-sm font-bold uppercase tracking-wider text-[#a5ce41]">Descanso</p><p className="text-6xl font-extrabold tabular-nums">{fmt(rest.left)}</p>
    <p className="text-sm">{done<target?`Próxima: série ${done+1} de ${target}`:`Próximo: ${it.name}`}</p>
    <div className="flex flex-wrap justify-center gap-2"><Button type="button" variant="outline" className="!bg-white !text-[#33325a]" onClick={()=>setRest(r=>r&&{...r,left:r.paused?r.left:Math.max(0,Math.ceil((r.endAt-Date.now())/1000)),paused:!r.paused})}>{rest.paused?<><Play aria-hidden="true" className="mr-1 h-4 w-4"/>Continuar</>:<><Pause aria-hidden="true" className="mr-1 h-4 w-4"/>Pausar</>}</Button>
     <Button type="button" variant="outline" className="!bg-white !text-[#33325a]" onClick={()=>setRest(r=>r&&{...r,left:Math.max(0,r.paused?r.left:Math.ceil((r.endAt-Date.now())/1000))+15,total:r.total+15})}>+15 s</Button>
     <Button type="button" variant="outline" className="!bg-white !text-[#33325a]" onClick={()=>setRest(r=>r&&{...r,left:Math.max(1,(r.paused?r.left:Math.ceil((r.endAt-Date.now())/1000))-15)})}>−15 s</Button>
     <Button type="button" className="!bg-[#a5ce41] !text-[#33325a]" onClick={()=>setRest(null)}><SkipForward aria-hidden="true" className="mr-1 h-4 w-4"/>Pular descanso</Button></div></div>
  :<>
   {restDone&&<div role="alert" className="animate-pulse rounded-[12px_30px_12px_30px] bg-[#a5ce41] p-5 text-center text-[#33325a]"><p className="text-3xl font-extrabold">⏱️ Acabou o descanso!</p><p className="text-lg font-bold">{done<target?`Vamos para a série ${done+1} de ${target}`:'Vamos para o próximo exercício'}</p></div>}
   {!cardio&&<SuggestionBox sessions={sessions} name={it.name}/>}
   {cardio?<div className={card+' space-y-3'}><p className="font-extrabold">{target>1?`${info.fields.sets?.label||'Repetição'} ${Math.min(done+1,target)} de ${target}`:'Em andamento'}</p>
    {work?<div className="space-y-3 rounded-[12px_30px_12px_30px] bg-[#a5ce41] p-5 text-center text-[#33325a]" role="timer" aria-live="polite">
      <p className="text-sm font-bold uppercase tracking-wider">{work.total>0?'Falta':'Tempo do bloco'}</p><p className="text-6xl font-extrabold tabular-nums">{fmt(work.total>0?workLeft:workElapsed)}</p>
      {it.intensity&&<p className="font-bold">{info.fields.intensity?.label.split(' /')[0]}: {it.intensity}</p>}
      <div className="flex flex-wrap justify-center gap-2"><Button type="button" variant="outline" className="!bg-white !text-[#33325a]" onClick={toggleWork}>{work.pausedAt?<><Play aria-hidden="true" className="mr-1 h-4 w-4"/>Continuar</>:<><Pause aria-hidden="true" className="mr-1 h-4 w-4"/>Pausar</>}</Button>
       <Button type="button" className="!bg-[#33325a] !text-white" onClick={finishWork}><CheckCircle2 aria-hidden="true" className="mr-1 h-4 w-4"/>{work.total>0?'Terminar agora':'Concluí'}</Button></div></div>
     :<><Button type="button" className="w-full !bg-[#a5ce41] !py-6 text-lg !text-[#33325a]" onClick={startWork}><Play aria-hidden="true" className="mr-2 h-5 w-5"/>{workTotal>0?`Iniciar ${fmt(workTotal)}`:'Iniciar cronômetro'}</Button>
      <div className="grid grid-cols-2 gap-2"><label className="text-sm font-semibold">Tempo feito<Input maxLength={20} value={draft.reps} placeholder="ex.: 20 min" onChange={e=>setDraft(d=>({...d,reps:e.target.value}))}/></label>
       <label className="text-sm font-semibold">{mode==='funcional'?'Carga':'Distância feita'}<Input maxLength={40} value={draft.load} placeholder={mode==='funcional'?'ex.: 12 kg':'ex.: 5 km'} onChange={e=>setDraft(d=>({...d,load:e.target.value}))}/></label></div>
      <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" onClick={()=>completeSet()}>Marcar como feito sem cronômetro</Button><Button type="button" variant="outline" onClick={skip}>Pular</Button></div></>}
    {logs[index].length>0&&<p className="text-sm text-[#626274]">Feitas: {logs[index].map((l,i)=>`${i+1}ª ${l.reps||'✓'}${l.load?` · ${l.load}`:''}`).join(' | ')} <button type="button" className="font-bold underline" onClick={undoSet}>Desfazer a última</button></p>}
    <label className="block text-sm font-semibold">Observação deste exercício (opcional)<Input maxLength={200} value={notes[index]} placeholder="Ex.: senti o ombro na 3ª série" onChange={e=>{const v=e.target.value;setNotes(n=>n.map((x,j)=>j===index?v:x))}}/></label>
   </div>
   :<div className={card+' space-y-3'}><p className="font-extrabold">Série {Math.min(done+1,target)} de {target}</p>
    <div className="grid grid-cols-2 gap-2"><label className="text-sm font-semibold">Repetições feitas<Input inputMode="numeric" maxLength={20} value={draft.reps} onChange={e=>setDraft(d=>({...d,reps:e.target.value}))}/></label>
     <label className="text-sm font-semibold">Carga<Input maxLength={40} value={draft.load} placeholder="ex.: 12 kg" onChange={e=>setDraft(d=>({...d,load:e.target.value}))}/></label></div>
    <div className="flex flex-wrap gap-2"><Button type="button" className="!bg-[#a5ce41] !text-[#33325a]" onClick={()=>completeSet()}><CheckCircle2 aria-hidden="true" className="mr-2 h-5 w-5"/>Série feita</Button>
     <Button type="button" variant="outline" onClick={skip}>Pular exercício</Button></div>
    {logs[index].length>0&&<p className="text-sm text-[#626274]">Feitas: {logs[index].map((l,i)=>`${i+1}ª ${l.reps||'?'} rep${l.load?` · ${l.load}`:''}`).join(' | ')} <button type="button" className="font-bold underline" onClick={undoSet}>Desfazer a última</button></p>}
    <label className="block text-sm font-semibold">Observação deste exercício (opcional)<Input maxLength={200} value={notes[index]} placeholder="Ex.: senti o ombro na 3ª série" onChange={e=>{const v=e.target.value;setNotes(n=>n.map((x,j)=>j===index?v:x))}}/></label>
   </div>}</>}
  {resolved&&(resolved.animation||resolved.entry?.video||it.video)?<div className="grid max-w-3xl gap-3 md:grid-cols-2">{resolved.animation&&<ExerciseAnimationView exercise={resolved.animation}/>}{(it.video||resolved.entry?.video)&&<YoutubePlayer id={(it.video||resolved.entry?.video)!} title={it.name}/>}</div>:null}
  <div className="flex flex-wrap gap-2">{index>0&&<Button type="button" variant="outline" onClick={()=>{setRest(null);setIndex(index-1)}}>← Exercício anterior</Button>}
   {index<items.length-1?<Button type="button" variant="outline" onClick={()=>{setRest(null);setIndex(index+1)}}>Próximo exercício →</Button>:<Button type="button" variant="outline" onClick={()=>{setRest(null);setFinishing(true)}}>Finalizar treino</Button>}</div>
 </section>
}
