import React,{useState} from 'react'
import {CalendarRange} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {PERIOD_MODELS,currentWeek,makeWeeks,nextMonday,weekSummary,type PeriodModel,type Week,type Weeks} from '@/lib/periodization'
import {todayInfo} from '@/lib/supabase/routines'

const card='rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4'
const field='mt-1 block w-full rounded-md border p-2 text-sm'
const br=(iso:string)=>{const [,m,d]=iso.split('-');return `${d}/${m}`}

// Profissional: divide o treino em semanas (modelo pronto e ajuste semana a semana).
export function WeeksEditor({value,onChange}:{value:Weeks|null,onChange:(w:Weeks|null)=>void}){
 const [model,setModel]=useState<PeriodModel>(value?.model||'linear'),[total,setTotal]=useState(value?.list.length||8),[start,setStart]=useState(value?.start||nextMonday(todayInfo().iso))
 const upd=(i:number,patch:Partial<Week>)=>value&&onChange({...value,list:value.list.map((w,j)=>j===i?{...w,...patch}:w)})
 const now=value?currentWeek(value,todayInfo().iso):null
 return <fieldset className={card+' space-y-3 bg-[#f9f9fb]'}><legend className="flex items-center gap-2 px-1 font-extrabold"><CalendarRange aria-hidden="true" className="h-5 w-5 text-[#6a8a27]"/>Periodização em semanas <span className="font-normal text-[#626274]">(opcional)</span></legend>
  <p className="text-sm text-[#626274]">Os exercícios ficam os mesmos; cada semana muda séries, repetições e carga (musculação) ou o volume (corrida, bike, natação). O aluno vê a semana atual no treino.</p>
  <div className="grid gap-2 sm:grid-cols-4">
   <label className="text-sm font-semibold">Modelo<select className={field} value={model} onChange={e=>setModel(e.target.value as PeriodModel)}>{PERIOD_MODELS.map(m=><option key={m.key} value={m.key}>{m.label}</option>)}</select></label>
   <label className="text-sm font-semibold">Semanas<Input type="number" min={1} max={16} value={total} onChange={e=>setTotal(Math.max(1,Math.min(16,Number(e.target.value)||1)))}/></label>
   <label className="text-sm font-semibold">Começa em<Input type="date" value={start} onChange={e=>{setStart(e.target.value);if(value&&e.target.value)onChange({...value,start:e.target.value})}}/></label>
   <Button type="button" variant="outline" className="self-end" onClick={()=>{if(value&&!window.confirm('Trocar as semanas atuais pelo modelo escolhido?'))return;onChange(makeWeeks(model,total,start))}}>{value?'Refazer semanas':'Gerar semanas'}</Button>
  </div>
  <p className="text-xs text-[#626274]">{PERIOD_MODELS.find(m=>m.key===model)?.hint}</p>
  {value&&<><div className="space-y-2">{value.list.map((w,i)=><div key={i} className={'grid gap-2 rounded-lg border bg-white p-2 sm:grid-cols-12'+(now?.index===i&&now.state==='em_andamento'?' border-[#a5ce41]':'')}>
   <p className="text-sm font-extrabold sm:col-span-12">Semana {i+1} <span className="font-normal text-[#626274]">· {br(addWeek(value.start,i))}{now?.index===i&&now.state==='em_andamento'?' · atual':''}</span></p>
   <label className="text-xs sm:col-span-3">Fase<Input maxLength={30} value={w.phase} onChange={e=>upd(i,{phase:e.target.value})}/></label>
   <label className="text-xs sm:col-span-2">Séries (±)<select className={field} value={w.sets} onChange={e=>upd(i,{sets:Number(e.target.value)})}>{[-3,-2,-1,0,1,2,3].map(n=><option key={n} value={n}>{n>0?'+'+n:n===0?'igual':n}</option>)}</select></label>
   <label className="text-xs sm:col-span-2">Repetições<Input maxLength={20} value={w.reps} placeholder="da ficha" onChange={e=>upd(i,{reps:e.target.value})}/></label>
   <label className="text-xs sm:col-span-2">Carga<Input maxLength={40} value={w.load} placeholder="leve, +5%…" onChange={e=>upd(i,{load:e.target.value})}/></label>
   <label className="text-xs sm:col-span-3">Volume (corrida, bike…)<select className={field} value={w.vol??''} onChange={e=>upd(i,{vol:e.target.value?Number(e.target.value):undefined})}><option value="">igual</option>{[40,50,60,70,75,80,90,100,110,120,130,140,150,160].map(n=><option key={n} value={n}>{n}%</option>)}</select></label>
   <label className="text-xs sm:col-span-12">Observação<Input maxLength={200} value={w.note} onChange={e=>upd(i,{note:e.target.value})}/></label>
  </div>)}</div>
  <div className="flex flex-wrap gap-2">{value.list.length<16&&<Button type="button" variant="outline" onClick={()=>onChange({...value,list:[...value.list,{...value.list[value.list.length-1]}]})}>+ Semana</Button>}
   {value.list.length>1&&<Button type="button" variant="outline" onClick={()=>onChange({...value,list:value.list.slice(0,-1)})}>− Última semana</Button>}
   <Button type="button" variant="outline" onClick={()=>{if(window.confirm('Tirar a periodização deste treino?'))onChange(null)}}>Sem periodização</Button></div></>}
 </fieldset>
}
const addWeek=(iso:string,i:number)=>new Date(Date.parse(iso+'T12:00:00Z')+i*7*86400000).toISOString().slice(0,10)

// Aluno: faixa com a semana atual e a lista de todas as semanas.
export function WeekBanner({weeks}:{weeks:Weeks}){
 const now=currentWeek(weeks,todayInfo().iso),w=now.week
 return <section className={card+' space-y-2 border-[#a5ce41] bg-[#f3f9e6]'} aria-label="Semana do treino">
  <p className="text-lg font-extrabold">📅 Semana {now.index+1} de {now.total} · {w.phase}</p>
  {now.state==='antes'&&<p className="text-sm font-semibold">Começa em {br(weeks.start)}.</p>}
  {now.state==='terminou'&&<p className="text-sm font-semibold">A periodização terminou. Fale com o seu profissional sobre a próxima fase.</p>}
  {weekSummary(w)&&<p className="text-sm">{weekSummary(w)}{now.state==='em_andamento'&&` · de ${br(now.from)} a ${br(now.to)}`}</p>}
  {w.note&&<p className="text-sm text-[#45445f]">{w.note}</p>}
  {(w.sets!==0||!!w.reps||(!!w.vol&&w.vol!==100))&&<p className="text-xs text-[#626274]">Os treinos abaixo já estão ajustados para esta semana.</p>}
  <details><summary className="min-h-11 cursor-pointer py-2 text-sm font-bold">Ver todas as semanas</summary>
   <ol className="space-y-1 text-sm">{weeks.list.map((x,i)=><li key={i} className={i===now.index?'font-bold':''}>Semana {i+1} ({br(addWeek(weeks.start,i))}) — {x.phase}{weekSummary(x)?`: ${weekSummary(x)}`:''}</li>)}</ol></details>
 </section>
}
