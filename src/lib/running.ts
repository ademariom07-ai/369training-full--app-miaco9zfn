import type {DayKey,Exercise,TrainingDay} from '@/lib/supabase/routines'
import {dayLabels} from '@/lib/supabase/routines'
import type {Weeks} from '@/lib/periodization'

// Corrida (SQL 73): testes → VO2 máximo e VAM → zonas de ritmo → plano com ritmos. Tudo calculado, sem IA.
export type RunKind='distancia'|'cooper'|'tempo'|'esteira'|'prova'
export const RUN_KINDS:{key:RunKind,label:string,hint:string}[]=[
 {key:'distancia',label:'Pista: distância fixa',hint:'Corre uma distância (ex.: 1.000, 2.400 ou 3.000 m) o mais rápido possível. Informe o tempo.'},
 {key:'cooper',label:'Cooper (12 minutos)',hint:'Corre o máximo possível em 12 minutos. Informe a distância.'},
 {key:'tempo',label:'Teste por tempo (3 a 15 min)',hint:'Corre o máximo possível num tempo fixo (o de 6 minutos é o mais usado para a VAM). Informe tempo e distância.'},
 {key:'esteira',label:'Esteira (progressivo)',hint:'Aumenta a velocidade até não aguentar. Informe a última velocidade mantida (km/h).'},
 {key:'prova',label:'Resultado de prova',hint:'Tempo de uma prova recente (5 km, 10 km, meia, maratona…).'},
]
export const RACES=[{key:'5k',label:'5 km',m:5000},{key:'10k',label:'10 km',m:10000},{key:'21k',label:'Meia maratona (21 km)',m:21097},{key:'42k',label:'Maratona (42 km)',m:42195}] as const
export type RaceKey=typeof RACES[number]['key']

// Mesmas fórmulas do banco (wellness_private.run_test_calc). Daniels e Gilbert para distância/prova.
const pctMax=(min:number)=>0.8+0.1894393*Math.exp(-0.012778*min)+0.2989558*Math.exp(-0.1932605*min)
const vo2At=(mPerMin:number)=>-4.6+0.182258*mPerMin+0.000104*mPerMin*mPerMin
const r1=(n:number)=>Math.round(n*10)/10
export function calcTest(kind:RunKind,distance:number|null,seconds:number|null,speed:number|null):{vo2:number,vam:number}|{error:string}{
 let vo2:number,vam:number
 if(kind==='cooper'){if(!distance)return {error:'Informe a distância percorrida em 12 minutos.'};vo2=(distance-504.9)/44.73;vam=vo2/3.5}
 else if(kind==='tempo'){if(!distance||!seconds||seconds<180||seconds>900)return {error:'Teste por tempo: de 3 a 15 minutos, com a distância percorrida.'};vam=distance/seconds*3.6;vo2=vam*3.5}
 else if(kind==='esteira'){if(!speed)return {error:'Informe a velocidade final da esteira (km/h).'};vam=speed;vo2=speed*3.5}
 else{if(!distance||distance<800||!seconds||seconds<150)return {error:'Informe a distância (a partir de 800 m) e o tempo.'};const t=seconds/60;vo2=vo2At(distance/t)/pctMax(t);vam=vo2/3.5}
 if(!(vo2>=10&&vo2<=95&&vam>=3&&vam<=30))return {error:'Resultado fora do esperado: confira a distância e o tempo.'}
 return {vo2:r1(vo2),vam:r1(vam)}
}

// "25:30", "1:45:00", "25" (minutos) → segundos.
export function parseTime(text:string):number|null{
 const t=text.trim().replace(',','.');if(!t)return null
 if(/^\d+(\.\d+)?$/.test(t))return Math.round(Number(t)*60)
 const p=t.split(':').map(Number);if(p.some(n=>!Number.isFinite(n)||n<0)||p.length>3||p.slice(1).some(n=>n>=60))return null
 return p.length===2?p[0]*60+p[1]:p[0]*3600+p[1]*60+p[2]
}
export function formatTime(sec:number){const s=Math.round(sec),h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=s%60
 return h?`${h}:${String(m).padStart(2,'0')}:${String(x).padStart(2,'0')}`:`${m}:${String(x).padStart(2,'0')}`}
// km/h → "5:30" (min/km).
export function pace(kmh:number){const s=Math.round(3600/kmh);return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`}

// Zonas por % da VAM (o ritmo mais lento primeiro).
export const ZONES=[
 {key:'Z1',label:'Regenerativo',min:60,max:70,use:'Trote leve, aquecimento e recuperação.'},
 {key:'Z2',label:'Leve (aeróbio)',min:70,max:80,use:'Rodagens e longões; dá para conversar.'},
 {key:'Z3',label:'Moderado',min:80,max:87,use:'Ritmo de meia e maratona.'},
 {key:'Z4',label:'Limiar',min:87,max:93,use:'Treino de ritmo (tempo run); "confortavelmente difícil".'},
 {key:'Z5',label:'VO2 máx / VAM',min:95,max:105,use:'Tiros curtos (400 a 1.000 m) com recuperação.'},
] as const
export type ZoneKey=typeof ZONES[number]['key']
export function zones(vam:number){return ZONES.map(z=>({...z,slow:pace(vam*z.min/100),fast:pace(vam*z.max/100),text:`${pace(vam*z.min/100)}–${pace(vam*z.max/100)}/km`}))}
export function zonePace(vam:number,key:ZoneKey){const z=ZONES.find(x=>x.key===key)!;return pace(vam*(z.min+z.max)/200)}

// Tempo previsto numa prova pelo VO2 (VDOT): resolve a fórmula de Daniels e Gilbert.
export function predictTime(vo2:number,meters:number){
 let lo=1,hi=600
 for(let i=0;i<60;i++){const mid=(lo+hi)/2,v=vo2At(meters/mid)/pctMax(mid);if(v>vo2)lo=mid;else hi=mid}
 return Math.round((lo+hi)/2*60)
}

// ----- Plano de corrida -----
export type RunLevel='Iniciante'|'Intermediário'|'Avançado'
export type RunPlanInput={vam:number,vo2:number,race:RaceKey,days:DayKey[],weeks:number,level:RunLevel,weeklyKm:number,start:string,testDate?:string}
type Kind='tiros'|'limiar'|'rodagem'|'regenerativo'|'longao'
const layout:Record<number,Kind[]>={1:['longao'],2:['tiros','longao'],3:['tiros','rodagem','longao'],4:['tiros','rodagem','limiar','longao'],
 5:['tiros','regenerativo','limiar','rodagem','longao'],6:['tiros','regenerativo','limiar','rodagem','regenerativo','longao'],7:['tiros','regenerativo','limiar','rodagem','regenerativo','rodagem','longao']}
const km=(n:number)=>`${Math.max(1,Math.round(n*2)/2).toString().replace('.',',')} km`
const blank=(name:string):Exercise=>({name,sets:1,reps:'',rest:'',load:'',video:null,notes:'',dur:'',dist:'',intensity:''})
export function buildRunPlan(p:RunPlanInput):{title:string,notes:string,days:TrainingDay[],weeks:Weeks}{
 const days=[...new Set(p.days)].slice(0,7),kinds=layout[days.length]||layout[3],race=RACES.find(r=>r.key===p.race)!
 const W=Math.max(5,Math.min(150,p.weeklyKm)),zp=(z:ZoneKey)=>`${z} · ${zonePace(p.vam,z)}/km`
 const longCap={'5k':10,'10k':14,'21k':20,'42k':30}[p.race],longKm=Math.min(longCap,Math.max(4,W*0.32))
 const warm=():Exercise=>({...blank('Aquecimento (trote)'),dur:'10 min',intensity:zp('Z1'),notes:'Termine com 4 educativos (skipping, anfersen) e 2 acelerações curtas.'})
 const cool=():Exercise=>({...blank('Desaquecimento'),dur:'5 min',intensity:zp('Z1'),notes:'Trote bem leve e alongamento.'})
 const begin=p.level==='Iniciante'
 const qualityKm=p.race==='5k'||p.race==='10k'?0.8:p.race==='21k'?2:3
 const nRuns=kinds.filter(k=>k==='rodagem').length,nRegen=kinds.filter(k=>k==='regenerativo').length
 const used=longKm+(kinds.includes('tiros')?6:0)+(kinds.includes('limiar')?6:0)+nRegen*5
 const easyKm=nRuns?Math.max(3,(W-used)/nRuns):0
 const session=(k:Kind):{name:string,items:Exercise[]}=>{
  if(k==='longao')return {name:'Longão',items:[{...blank('Longão'),dist:km(longKm),intensity:zp('Z2'),notes:p.race==='42k'||p.race==='21k'?'Nos últimos 20 minutos, pode ir para o ritmo de prova (Z3) se estiver bem.':'Ritmo de conversa. Hidrate a cada 20 a 30 minutos.'}]}
  if(k==='rodagem')return {name:'Rodagem',items:[{...blank('Rodagem'),dist:km(easyKm),intensity:zp('Z2'),notes:'Ritmo confortável, constante.'}]}
  if(k==='regenerativo')return {name:'Regenerativo',items:[{...blank('Regenerativo'),dur:'30 min',intensity:zp('Z1'),notes:'Bem leve: serve para recuperar.'}]}
  if(k==='limiar'){const min=p.race==='5k'?20:p.race==='10k'?25:30
   return {name:'Ritmo (limiar)',items:[warm(),p.race==='42k'?{...blank('Ritmo de prova'),dist:km(Math.min(12,W*0.2)),intensity:zp('Z3'),notes:'Ritmo alvo da maratona.'}
    :{...blank('Corrida contínua no limiar'),dur:`${begin?Math.round(min*0.6):min} min`,intensity:zp('Z4'),notes:'"Confortavelmente difícil": dá para falar poucas palavras.'},cool()]}}
  // Tiros: iniciante faz fartlek; meia e maratona fazem tiros longos no limiar.
  if(begin)return {name:'Fartlek',items:[warm(),{...blank('Fartlek'),sets:6,dur:'1 min',intensity:zp('Z4'),rest:'2 min trote',notes:'1 minuto forte e 2 minutos de trote leve.'},cool()]}
  const reps=Math.max(3,Math.min(qualityKm<1?10:qualityKm<3?5:4,Math.round(W*(qualityKm<1?0.06:0.12)/qualityKm)))
  return {name:'Tiros',items:[warm(),{...blank('Tiros'),sets:reps,dist:qualityKm<1?'800 m':`${qualityKm} km`.replace('.',','),intensity:zp(qualityKm<1?'Z5':'Z4'),rest:qualityKm<1?'2 min trote':'3 min trote',notes:'Mesmo ritmo do primeiro ao último tiro.'},cool()]}
 }
 const outDays:TrainingDay[]=days.map((key,i)=>{const s=session(kinds[i]);return {key,name:s.name,items:s.items,mode:'corrida'}})
 // Semanas: base → construção → específico, recuperação a cada 4, polimento e semana da prova no fim.
 const n=Math.max(4,Math.min(16,Math.round(p.weeks))),list:Weeks['list']=[]
 for(let i=0;i<n;i++){const last=i===n-1,taper=n>=6&&i===n-2,deload=(i+1)%4===0&&!last&&!taper,f=i/(n-1)
  if(last)list.push({phase:'Prova',sets:0,reps:'',load:'',note:`Semana da prova (${race.label}): treinos curtos e leves; descanse 1 a 2 dias antes.`,vol:50})
  else if(taper)list.push({phase:'Polimento',sets:0,reps:'',load:'',note:'Menos volume, mantenha um pouco de ritmo.',vol:70})
  else if(deload)list.push({phase:'Recuperação',sets:0,reps:'',load:'',note:'Semana mais leve para absorver o treino.',vol:75})
  else list.push({phase:f<0.34?'Base':f<0.67?'Construção':'Específico',sets:0,reps:'',load:'',note:'',vol:Math.round((90+f*30)/5)*5})}
 const zText=zones(p.vam).map(z=>`${z.key} ${z.label}: ${z.text}`).join('; ')
 const notes=`Ritmos calculados do teste${p.testDate?` de ${p.testDate.split('-').reverse().slice(0,2).join('/')}`:''}: VO2 máx ${String(p.vo2).replace('.',',')} e VAM ${String(p.vam).replace('.',',')} km/h. Zonas — ${zText}. Volume da semana 1: cerca de ${Math.round(W)} km (o app ajusta semana a semana). Pare se sentir dor, tontura ou falta de ar.`
 return {title:`Corrida — ${race.label} em ${n} semanas`.slice(0,120),notes:notes.slice(0,2000),days:outDays,weeks:{start:p.start,model:'linear',list}}
}
export const planDaysText=(d:TrainingDay[])=>d.map(x=>`${dayLabels[x.key]}: ${x.name}`).join(' · ')
