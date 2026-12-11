// Planner do aluno (SQL 77): calendário do mês, contagem por dia, lembretes no app e arquivo de calendário (.ics).
export type PlannerSource='compromisso'|'atendimento'|'treino'
export type PlannerCategory='treino'|'consulta'|'alimentacao'|'saude'|'pessoal'|'outro'
export type PlannerRepeat='nao'|'diario'|'semanal'|'mensal'
export type PlannerSound='sino'|'suave'|'alerta'|'nenhum'
export type PlannerItem={ref:string,source:PlannerSource,day:string,start_time:string|null,duration_min:number|null,title:string,category:PlannerCategory,notes:string|null,done:boolean,
 reminders:number[],repeat:PlannerRepeat,repeat_until:string|null,base_day:string|null,detail:string|null}
export const CATEGORIES:Record<PlannerCategory,{label:string,emoji:string,color:string}>={
 treino:{label:'Treino',emoji:'🏋️',color:'#a5ce41'},consulta:{label:'Consulta / atendimento',emoji:'🩺',color:'#3b82f6'},alimentacao:{label:'Alimentação',emoji:'🥗',color:'#f59e0b'},
 saude:{label:'Saúde',emoji:'💊',color:'#ef4444'},pessoal:{label:'Pessoal',emoji:'⭐',color:'#8b5cf6'},outro:{label:'Outro',emoji:'📌',color:'#64748b'}}
export const REMINDERS:{min:number,label:string}[]=[{min:120,label:'2 h antes'},{min:60,label:'1 h antes'},{min:30,label:'30 min antes'},{min:15,label:'15 min antes'},{min:0,label:'Na hora'}]
export const REPEATS:Record<PlannerRepeat,string>={nao:'Não repete',diario:'Todo dia',semanal:'Toda semana',mensal:'Todo mês'}
export const SOUNDS:Record<PlannerSound,string>={sino:'Sino',suave:'Suave',alerta:'Alerta',nenhum:'Sem som'}
export const MONTHS=['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro']
export const WEEKDAYS=['D','S','T','Q','Q','S','S']

const pad=(n:number)=>String(n).padStart(2,'0')
export const isoOf=(y:number,m:number,d:number)=>`${y}-${pad(m+1)}-${pad(d)}`
// 6 semanas (42 dias) começando no domingo, com os dias de fora do mês marcados.
export function monthGrid(year:number,month:number){
 const first=new Date(Date.UTC(year,month,1)),start=new Date(first);start.setUTCDate(1-first.getUTCDay())
 return Array.from({length:42},(_,i)=>{const d=new Date(start);d.setUTCDate(start.getUTCDate()+i);return {iso:d.toISOString().slice(0,10),day:d.getUTCDate(),inMonth:d.getUTCMonth()===month}})
}
export const gridRange=(year:number,month:number)=>{const g=monthGrid(year,month);return {from:g[0].iso,to:g[41].iso}}
// Quantos compromissos tem e quantos faltam por dia.
export function countsByDay(items:PlannerItem[]){
 const out=new Map<string,{total:number,pending:number}>()
 for(const it of items){const c=out.get(it.day)||{total:0,pending:0};c.total++;if(!it.done)c.pending++;out.set(it.day,c)}
 return out
}
export const sortDay=(items:PlannerItem[])=>[...items].sort((a,b)=>(a.start_time??'').localeCompare(b.start_time??'')||a.title.localeCompare(b.title))
// Início em milissegundos (horário de Brasília, UTC-3 o ano todo).
export const startsAt=(it:Pick<PlannerItem,'day'|'start_time'>)=>it.start_time?Date.parse(`${it.day}T${it.start_time}:00-03:00`):null
// Lembretes que vencem entre "desde" e "agora" (para tocar o som com o app aberto).
export function dueReminders(items:PlannerItem[],since:number,now:number){
 const out:{key:string,item:PlannerItem,min:number}[]=[]
 for(const it of items){const t=startsAt(it);if(t===null||it.done)continue
  for(const min of it.reminders){const at=t-min*60000;if(at>since&&at<=now&&now<=t+60000)out.push({key:`${it.ref}|${it.day}|${min}`,item:it,min})}}
 return out
}
export const reminderText=(min:number)=>min===0?'Agora':min===120?'Em 2 horas':min===60?'Em 1 hora':`Em ${min} minutos`
// Atendimento: "Nome do profissional|status|modo".
export function apptDetail(detail:string|null){const [pro='',status='',mode='']=(detail||'').split('|');return {pro,status,mode}}

// Arquivo .ics para pôr no calendário do celular (Google Agenda, Apple), com os alarmes escolhidos.
const icsText=(s:string)=>s.replace(/\\/g,'\\\\').replace(/\n/g,'\\n').replace(/([,;])/g,'\\$1')
const utc=(ms:number)=>new Date(ms).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'')
export function plannerIcs(it:PlannerItem,now=Date.now()){
 const day=it.base_day||it.day,start=startsAt({day,start_time:it.start_time}),lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//369 WELLNESS//Planner//PT-BR','BEGIN:VEVENT',
  `UID:${it.ref}-${day}@369wellness.app`,`DTSTAMP:${utc(now)}`]
 if(start===null){const next=new Date(day+'T12:00:00Z');next.setUTCDate(next.getUTCDate()+1);lines.push(`DTSTART;VALUE=DATE:${day.replace(/-/g,'')}`,`DTEND;VALUE=DATE:${next.toISOString().slice(0,10).replace(/-/g,'')}`)}
 else lines.push(`DTSTART:${utc(start)}`,`DTEND:${utc(start+(it.duration_min||60)*60000)}`)
 if(it.source==='compromisso'&&it.repeat!=='nao')lines.push(`RRULE:FREQ=${{diario:'DAILY',semanal:'WEEKLY',mensal:'MONTHLY'}[it.repeat]}${it.repeat_until?`;UNTIL=${it.repeat_until.replace(/-/g,'')}T235959Z`:''}`)
 lines.push(`SUMMARY:${icsText(it.title)}`)
 if(it.notes)lines.push(`DESCRIPTION:${icsText(it.notes)}`)
 if(start!==null)for(const m of it.reminders)lines.push('BEGIN:VALARM','ACTION:DISPLAY',`DESCRIPTION:${icsText(it.title)}`,`TRIGGER:${m===0?'PT0M':`-PT${m}M`}`,'END:VALARM')
 lines.push('END:VEVENT','END:VCALENDAR')
 return lines.join('\r\n')+'\r\n'
}

// Som do lembrete (gerado no aparelho, sem arquivo).
export function playSound(sound:PlannerSound){
 if(sound==='nenhum'||typeof window==='undefined')return
 const Ctx=window.AudioContext||(window as unknown as {webkitAudioContext?:typeof AudioContext}).webkitAudioContext
 if(!Ctx)return
 try{
  const ctx=new Ctx(),notes:Record<Exclude<PlannerSound,'nenhum'>,{f:number,t:number,type:OscillatorType}[]>={
   sino:[{f:880,t:0,type:'sine'},{f:1320,t:0.25,type:'sine'},{f:880,t:0.9,type:'sine'},{f:1320,t:1.15,type:'sine'}],
   suave:[{f:523,t:0,type:'triangle'},{f:659,t:0.3,type:'triangle'},{f:784,t:0.6,type:'triangle'}],
   alerta:[{f:988,t:0,type:'square'},{f:988,t:0.3,type:'square'},{f:988,t:0.6,type:'square'},{f:1319,t:0.9,type:'square'}]}
  for(const n of notes[sound]){const o=ctx.createOscillator(),g=ctx.createGain();o.type=n.type;o.frequency.value=n.f;o.connect(g);g.connect(ctx.destination)
   const at=ctx.currentTime+n.t,vol=n.type==='square'?0.08:0.25;g.gain.setValueAtTime(0.0001,at);g.gain.exponentialRampToValueAtTime(vol,at+0.02);g.gain.exponentialRampToValueAtTime(0.0001,at+0.6);o.start(at);o.stop(at+0.65)}
  setTimeout(()=>void ctx.close().catch(()=>{}),2500)
 }catch{/* aparelho sem áudio */}
 try{navigator.vibrate?.([200,100,200])}catch{/* sem vibração */}
}
