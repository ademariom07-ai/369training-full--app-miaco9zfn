import React,{useCallback,useEffect,useMemo,useState} from 'react'
import {Footprints,Trash2} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {RACES,RUN_KINDS,buildRunPlan,calcTest,formatTime,pace,parseTime,planDaysText,predictTime,zones,type RaceKey,type RunKind,type RunLevel} from '@/lib/running'
import {deleteRunTest,listRunTests,saveRunTest,type RunTest} from '@/lib/supabase/runTests'
import {dayKeys,dayShort,todayInfo,type DayKey,type Structure} from '@/lib/supabase/routines'
import {nextMonday} from '@/lib/periodization'

const errorText=(err:unknown,fallback:string)=>err instanceof Error&&err.message?err.message:fallback
const card='rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4'
const field='mt-1 block w-full rounded-md border p-2 text-sm'
const br=(iso:string)=>iso.split('-').reverse().join('/')
const num=(n:number)=>String(n).replace('.',',')
const PRESETS=[1000,1600,2400,3000,5000]
const kindLabel=(k:RunKind)=>RUN_KINDS.find(x=>x.key===k)?.label||k
export function testText(t:Pick<RunTest,'kind'|'distance_m'|'seconds'|'speed'>){
 if(t.kind==='esteira')return `esteira até ${num(t.speed??0)} km/h`
 if(t.kind==='cooper')return `Cooper: ${t.distance_m} m em 12 min`
 return `${(t.distance_m??0)>=1000?num((t.distance_m??0)/1000)+' km':(t.distance_m??0)+' m'} em ${formatTime(t.seconds??0)}`
}

// Corrida: registrar teste, ver VO2/VAM/zonas e (profissional) montar o plano com os ritmos.
export default function RunTests({student,canPlan=false,onPlan}:{student:string|null,canPlan?:boolean,onPlan?:(p:{title:string,notes:string,structure:Structure})=>void}){
 const [rows,setRows]=useState<RunTest[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const load=useCallback(async()=>{setLoading(true);setError('');try{setRows(await listRunTests(student))}catch(err){setError(errorText(err,'Não foi possível carregar.'))}finally{setLoading(false)}},[student])
 useEffect(()=>{void load()},[load])
 const latest=rows[0]
 // Formulário do teste.
 const [kind,setKind]=useState<RunKind>('cooper'),[distance,setDistance]=useState(''),[preset,setPreset]=useState('3000'),[time,setTime]=useState(''),[speed,setSpeed]=useState(''),[date,setDate]=useState(todayInfo().iso),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[open,setOpen]=useState(false)
 const meters=kind==='distancia'?(preset==='outra'?Number(distance)||null:Number(preset)):kind==='esteira'?null:(Number(distance)||null)
 const seconds=kind==='cooper'||kind==='esteira'?null:parseTime(time)
 const preview=useMemo(()=>calcTest(kind,meters,kind==='cooper'?720:seconds,kind==='esteira'?Number(speed.replace(',','.'))||null:null),[kind,meters,seconds,speed])
 async function save(){setBusy(true);setError('');setNotice('')
  try{await saveRunTest({student,kind,distance:meters,seconds,speed:kind==='esteira'?Number(speed.replace(',','.'))||null:null,date,note});setNotice('Teste salvo.');setOpen(false);setDistance('');setTime('');setSpeed('');setNote('');await load()}
  catch(err){setError(errorText(err,'Não foi possível salvar.'))}finally{setBusy(false)}}
 async function remove(t:RunTest){if(!window.confirm('Apagar este teste?'))return;try{await deleteRunTest(t.id);await load()}catch(err){setError(errorText(err,'Não foi possível apagar.'))}}
 // Plano de corrida (profissional).
 const [race,setRace]=useState<RaceKey>('10k'),[days,setDays]=useState<DayKey[]>(['ter','qui','sab']),[weeks,setWeeks]=useState(10),[level,setLevel]=useState<RunLevel>('Intermediário'),[km,setKm]=useState(20),[start,setStart]=useState(nextMonday(todayInfo().iso))
 const canDelete=(t:RunTest)=>t.mine||student===null
 return <section className="space-y-4" aria-label="Corrida: testes e zonas">
  <div><h3 className="flex items-center gap-2 text-xl font-extrabold"><Footprints aria-hidden="true" className="h-5 w-5 text-[#6a8a27]"/>Corrida: testes, zonas e ritmos</h3>
   <p className="text-sm text-[#626274]">Registre um teste e o app calcula o VO2 máximo, a VAM (velocidade aeróbia máxima) e o ritmo de cada zona de treino.</p></div>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status" className="font-semibold text-[#4f6b1d]">{notice}</p>}
  {loading?<p role="status">Carregando…</p>:latest?<div className={card+' space-y-3 border-[#a5ce41]'}>
   <p className="text-sm text-[#626274]">Último teste: {br(latest.done_on)} · {testText(latest)}</p>
   <div className="flex flex-wrap gap-6"><p><span className="block text-3xl font-extrabold">{num(latest.vo2)}</span><span className="text-sm">VO2 máx (ml/kg/min)</span></p>
    <p><span className="block text-3xl font-extrabold">{num(latest.vam)} km/h</span><span className="text-sm">VAM · ritmo {pace(latest.vam)}/km</span></p></div>
   <div className="overflow-x-auto"><table className="w-full min-w-[420px] text-left text-sm"><caption className="sr-only">Zonas de treino</caption>
    <thead><tr className="border-b"><th className="py-1 pr-2">Zona</th><th className="py-1 pr-2">Ritmo</th><th className="py-1">Para quê</th></tr></thead>
    <tbody>{zones(latest.vam).map(z=><tr key={z.key} className="border-b last:border-0"><td className="py-1.5 pr-2 font-bold">{z.key} · {z.label}</td><td className="py-1.5 pr-2 font-semibold whitespace-nowrap">{z.text}</td><td className="py-1.5 text-[#45445f]">{z.use}</td></tr>)}</tbody></table></div>
   <p className="text-sm"><b>Tempo previsto:</b> {RACES.map(r=>`${r.label.replace(/ \(.*\)/,'')} ${formatTime(predictTime(latest.vo2,r.m))}`).join(' · ')}</p>
   <p className="text-xs text-[#626274]">Estimativas pelas fórmulas de Cooper e de Daniels e Gilbert (VDOT); VAM = VO2 ÷ 3,5. Refaça o teste a cada 6 a 8 semanas.</p>
  </div>:<p className={card}>Nenhum teste ainda. Registre o primeiro para ver as zonas e os ritmos.</p>}

  {open?<form className={card+' space-y-3'} onSubmit={e=>{e.preventDefault();void save()}} aria-label="Registrar teste">
   <label className="block text-sm font-semibold">Tipo de teste<select className={field} value={kind} onChange={e=>{setKind(e.target.value as RunKind);setDistance('');setTime('')}}>{RUN_KINDS.map(k=><option key={k.key} value={k.key}>{k.label}</option>)}</select>
    <span className="mt-1 block text-xs font-normal text-[#626274]">{RUN_KINDS.find(k=>k.key===kind)?.hint}</span></label>
   <div className="grid gap-3 sm:grid-cols-3">
    {kind==='distancia'&&<label className="text-sm font-semibold">Distância<select className={field} value={preset} onChange={e=>setPreset(e.target.value)}>{PRESETS.map(m=><option key={m} value={m}>{m.toLocaleString('pt-BR')} m</option>)}<option value="outra">Outra</option></select></label>}
    {(kind==='distancia'&&preset==='outra'||kind==='cooper'||kind==='tempo')&&<label className="text-sm font-semibold">Distância (metros)<Input inputMode="numeric" value={distance} onChange={e=>setDistance(e.target.value.replace(/\D/g,''))} placeholder={kind==='cooper'?'Ex.: 2600':'Ex.: 1500'}/></label>}
    {kind==='prova'&&<label className="text-sm font-semibold">Distância da prova<select className={field} value={distance} onChange={e=>setDistance(e.target.value)}><option value="">Escolha</option>{RACES.map(r=><option key={r.key} value={String(r.m)}>{r.label}</option>)}<option value="3000">3 km</option><option value="15000">15 km</option></select></label>}
    {kind!=='cooper'&&kind!=='esteira'&&<label className="text-sm font-semibold">Tempo<Input value={time} onChange={e=>setTime(e.target.value)} placeholder={kind==='tempo'?'6:00':'mm:ss ou h:mm:ss'}/></label>}
    {kind==='esteira'&&<label className="text-sm font-semibold">Velocidade final (km/h)<Input inputMode="decimal" value={speed} onChange={e=>setSpeed(e.target.value)} placeholder="Ex.: 15,5"/></label>}
    <label className="text-sm font-semibold">Data<Input type="date" max={todayInfo().iso} value={date} onChange={e=>setDate(e.target.value)}/></label>
   </div>
   <label className="block text-sm font-semibold">Observação (opcional)<Input maxLength={200} value={note} onChange={e=>setNote(e.target.value)} placeholder="Ex.: pista de 400 m, calor"/></label>
   <p role="status" className="rounded-md bg-[#f5f5f8] p-2 text-sm">{'error' in preview?preview.error:<>Resultado: <b>VO2 máx {num(preview.vo2)}</b> · <b>VAM {num(preview.vam)} km/h</b></>}</p>
   <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy||'error' in preview}>{busy?'Salvando…':'Salvar teste'}</Button><Button type="button" variant="outline" onClick={()=>setOpen(false)}>Cancelar</Button></div>
  </form>:<Button type="button" onClick={()=>{setOpen(true);setNotice('')}}>+ Registrar teste</Button>}

  {canPlan&&latest&&onPlan&&<div className={card+' space-y-3 bg-[#f9f9fb]'} aria-label="Plano de corrida">
   <h4 className="text-lg font-extrabold">Montar plano de corrida</h4>
   <p className="text-sm text-[#626274]">Usa a VAM de {num(latest.vam)} km/h ({br(latest.done_on)}) para calcular os ritmos de cada treino. Sai como rascunho para você revisar antes de enviar.</p>
   <div className="grid gap-3 sm:grid-cols-3">
    <label className="text-sm font-semibold">Prova alvo<select className={field} value={race} onChange={e=>{const r=e.target.value as RaceKey;setRace(r);setWeeks({'5k':8,'10k':10,'21k':12,'42k':16}[r])}}>{RACES.map(r=><option key={r.key} value={r.key}>{r.label}</option>)}</select></label>
    <label className="text-sm font-semibold">Semanas<Input type="number" min={4} max={16} value={weeks} onChange={e=>setWeeks(Math.max(4,Math.min(16,Number(e.target.value)||4)))}/></label>
    <label className="text-sm font-semibold">Nível<select className={field} value={level} onChange={e=>setLevel(e.target.value as RunLevel)}>{(['Iniciante','Intermediário','Avançado'] as const).map(l=><option key={l}>{l}</option>)}</select></label>
    <label className="text-sm font-semibold">Volume atual (km por semana)<Input type="number" min={5} max={150} value={km} onChange={e=>setKm(Math.max(5,Math.min(150,Number(e.target.value)||5)))}/></label>
    <label className="text-sm font-semibold">Começa em<Input type="date" value={start} onChange={e=>setStart(e.target.value)}/></label>
   </div>
   <fieldset><legend className="text-sm font-semibold">Dias de corrida</legend><div className="mt-1 flex flex-wrap gap-2">{dayKeys.map(d=><button key={d} type="button" aria-pressed={days.includes(d)} onClick={()=>setDays(x=>x.includes(d)?x.filter(y=>y!==d):[...x,d].sort((a,b)=>dayKeys.indexOf(a)-dayKeys.indexOf(b)))} className={'min-h-11 min-w-14 rounded-[8px_16px_8px_16px] border px-3 text-sm font-bold '+(days.includes(d)?'border-[#a5ce41] bg-[#a5ce41] text-[#33325a]':'bg-white')}>{dayShort[d]}</button>)}</div></fieldset>
   {days.length>0&&<p className="text-xs text-[#626274]">{planDaysText(buildRunPlan({vam:latest.vam,vo2:latest.vo2,race,days,weeks,level,weeklyKm:km,start}).days)}. O longão fica no último dia escolhido.</p>}
   <Button type="button" disabled={!days.length||!start} onClick={()=>{const p=buildRunPlan({vam:latest.vam,vo2:latest.vo2,race,days,weeks,level,weeklyKm:km,start,testDate:latest.done_on});onPlan({title:p.title,notes:p.notes,structure:{days:p.days,weeks:p.weeks}})}}>Montar plano e revisar</Button>
  </div>}

  {rows.length>0&&<details className={card}><summary className="min-h-11 cursor-pointer py-2 font-bold">Histórico de testes ({rows.length})</summary>
   <ul className="mt-2 space-y-2">{rows.map(t=><li key={t.id} className="flex items-start justify-between gap-2 border-b pb-2 text-sm last:border-0">
    <span><b>{br(t.done_on)}</b> · {kindLabel(t.kind)} · {testText(t)}<span className="block">VO2 {num(t.vo2)} · VAM {num(t.vam)} km/h{t.author_name?` · por ${t.author_name}`:''}{t.note?` · ${t.note}`:''}</span></span>
    {canDelete(t)&&<button type="button" aria-label="Apagar teste" className="grid h-9 w-9 shrink-0 place-items-center rounded-md border" onClick={()=>void remove(t)}><Trash2 aria-hidden="true" className="h-4 w-4"/></button>}</li>)}</ul></details>}
 </section>
}
