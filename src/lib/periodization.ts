import type {TrainingDay} from '@/lib/supabase/routines'
import {modeOf} from '@/lib/trainingModes'

// Periodização em semanas (SQL 72). O plano guarda as semanas; os exercícios continuam nas fichas.
export type PeriodModel='linear'|'ondulatoria'|'blocos'|'reversa'|'livre'
export type Week={phase:string,sets:number,reps:string,load:string,note:string,vol?:number}
export type Weeks={start:string,model:PeriodModel,list:Week[]}
export const PERIOD_MODELS:{key:PeriodModel,label:string,hint:string}[]=[
 {key:'linear',label:'Linear',hint:'Começa com mais repetições e carga leve; a cada semana menos repetições e mais carga. Recuperação a cada 4 semanas.'},
 {key:'ondulatoria',label:'Ondulatória',hint:'Alterna semanas de volume, força e intensidade moderada. Boa para intermediários e avançados.'},
 {key:'blocos',label:'Em blocos',hint:'Blocos de acúmulo (volume), intensificação (carga) e realização, com recuperação no fim.'},
 {key:'reversa',label:'Reversa',hint:'Começa com carga mais pesada e vai para mais repetições e descanso curto. Boa para emagrecimento e resistência.'},
 {key:'livre',label:'Livre',hint:'Você escreve cada semana do seu jeito.'},
]

// PERIODIZACAO:INICIO (mesmo texto em supabase/functions/routine-ai/index.ts; um teste confere)
function buildWeeks(model: string, total: number): { phase: string; sets: number; reps: string; load: string; note: string }[] {
  const n = Math.max(1, Math.min(16, Math.round(total) || 1))
  // Recuperação a cada 4 semanas (nunca na última). As demais avançam de 0 a 1 ("f") pelo modelo.
  const deload = (i: number) => n >= 4 && (i + 1) % 4 === 0 && i < n - 1
  const trained = Array.from({ length: n }, (_, i) => i).filter((i) => !deload(i))
  const rest = { phase: 'Recuperação', sets: -1, reps: '10-12', load: 'leve', note: 'Semana mais leve para recuperar.' }
  const pick = (f: number, steps: (string | number)[][]) => steps[Math.min(steps.length - 1, Math.floor(f * steps.length))]
  const out: { phase: string; sets: number; reps: string; load: string; note: string }[] = []
  for (let i = 0; i < n; i++) {
    if (model === 'livre') { out.push({ phase: `Semana ${i + 1}`, sets: 0, reps: '', load: '', note: '' }); continue }
    if (deload(i)) { out.push({ ...rest }); continue }
    const k = trained.indexOf(i), f = trained.length === 1 ? 0 : k / (trained.length - 1)
    let s: (string | number)[]
    if (model === 'linear') s = k === 0 && trained.length > 2 ? ['Adaptação', 0, '12-15', 'leve'] : pick(trained.length > 2 ? (k - 1) / (trained.length - 2) : f, [['Volume', 0, '10-12', 'moderada'], ['Volume', 1, '8-10', 'moderada a pesada'], ['Intensificação', 1, '6-8', 'pesada'], ['Força', 0, '4-6', 'muito pesada']])
    else if (model === 'ondulatoria') s = [['Volume', 1, '12-15', 'moderada'], ['Força', 0, '5-8', 'pesada'], ['Intensidade', 0, '8-10', 'moderada a pesada']][k % 3]
    else if (model === 'blocos') s = pick(f, [['Acúmulo', 1, '10-12', 'moderada'], ['Intensificação', 0, '6-8', 'pesada'], ['Realização', -1, '3-5', 'muito pesada']])
    else s = pick(f, [['Força', 0, '6-8', 'pesada'], ['Hipertrofia', 0, '10-12', 'moderada'], ['Resistência', 1, '15-20', 'leve']])
    const note = k === 0 ? 'Foco na técnica.' : model === 'linear' ? 'Aumente um pouco a carga se fez todas as repetições.' : s[0] === 'Resistência' ? 'Descanso curto (30 a 45s).' : ''
    out.push({ phase: s[0] as string, sets: s[1] as number, reps: s[2] as string, load: s[3] as string, note })
  }
  return out
}
// PERIODIZACAO:FIM
export function makeWeeks(model:PeriodModel,total:number,start:string):Weeks{return {start,model,list:buildWeeks(model,total)}}

const dayMs=86400000,parseIso=(iso:string)=>Date.parse(iso+'T12:00:00Z')
export const isoAdd=(iso:string,days:number)=>new Date(parseIso(iso)+days*dayMs).toISOString().slice(0,10)
// Próxima segunda (ou hoje, se já é segunda): início natural da semana 1.
export function nextMonday(today:string){const wd=new Date(parseIso(today)).getUTCDay();return isoAdd(today,wd===1?0:(8-wd)%7)}
// Semana atual: index (0…), situação e datas. Antes do início vale a semana 1; depois do fim, a última.
export function currentWeek(w:Weeks,today:string){
 const diff=Math.floor((parseIso(today)-parseIso(w.start))/dayMs),raw=Math.floor(diff/7)
 const state:'antes'|'em_andamento'|'terminou'=diff<0?'antes':raw>=w.list.length?'terminou':'em_andamento'
 const index=Math.max(0,Math.min(w.list.length-1,raw))
 return {index,state,week:w.list[index],from:isoAdd(w.start,index*7),to:isoAdd(w.start,index*7+6),total:w.list.length}
}
// Aplica a semana nas fichas de musculação: séries ± e repetições da semana. Outras modalidades ficam como estão.
export function applyWeek(day:TrainingDay,week:Week|undefined):TrainingDay{
 if(!week)return day
 // Corrida, bike, natação…: "vol" (%) escala distância e tempo do bloco principal (e o número de tiros).
 if(modeOf(day.mode)!=='musculacao'){const v=week.vol;if(!v||v===100||modeOf(day.mode)==='funcional')return day
  return {...day,items:day.items.map(it=>/^(aquecimento|desaquecimento|volta à calma)/i.test(it.name)?it
   :it.sets&&it.sets>1?{...it,sets:Math.max(2,Math.min(30,Math.round(it.sets*v/100)))}:{...it,dist:scaleAmount(it.dist,v),dur:scaleAmount(it.dur,v)})}}
 return {...day,items:day.items.map(it=>({...it,sets:it.sets===null?null:Math.max(1,Math.min(10,it.sets+(week.sets||0))),reps:week.reps||it.reps}))}
}
export function weekSummary(w:Week){return [w.vol&&w.vol!==100?`volume ${w.vol}%`:'',w.sets?`${w.sets>0?'+':''}${w.sets} série${Math.abs(w.sets)>1?'s':''} por exercício`:'',w.reps&&`${w.reps} repetições`,w.load&&`carga ${w.load}`].filter(Boolean).join(' · ')}
export function cleanWeeks(w:Weeks|null|undefined):Weeks|undefined{
 if(!w||!w.list?.length)return undefined
 if(!/^\d{4}-\d{2}-\d{2}$/.test(w.start)||Number.isNaN(parseIso(w.start)))throw Error('Escolha a data de início da periodização.')
 const list=w.list.slice(0,16).map((x,i)=>({phase:(x.phase||'').trim().slice(0,30)||`Semana ${i+1}`,sets:Math.max(-3,Math.min(3,Math.trunc(Number(x.sets)||0))),reps:(x.reps||'').trim().slice(0,20),load:(x.load||'').trim().slice(0,40),note:(x.note||'').trim().slice(0,200),...(Number.isInteger(x.vol)&&x.vol!>=40&&x.vol!<=160?{vol:x.vol}:{})}))
 return {start:w.start,model:PERIOD_MODELS.some(m=>m.key===w.model)?w.model:'livre',list}
}

// "8 km" × 110% → "9 km"; "800 m" → "900 m"; "40 min" → "45 min". Texto que não dá para ler fica igual.
export function scaleAmount(text:string|undefined,vol:number){
 if(!text)return text
 const m=text.match(/^\s*(\d+(?:[.,]\d+)?)\s*(km|m|min|s|h)\b(.*)$/i);if(!m)return text
 const n=Number(m[1].replace(',','.'))*vol/100,u=m[2].toLowerCase()
 const step=u==='km'?0.5:u==='m'?100:u==='min'?5:u==='s'?10:0.25,v=Math.max(step,Math.round(n/step)*step)
 return `${String(Math.round(v*100)/100).replace('.',',')} ${m[2]}${m[3]}`
}
