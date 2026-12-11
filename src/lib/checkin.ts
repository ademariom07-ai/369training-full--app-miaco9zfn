// Check-in automático e mensalidade (SQL 74): regras do lado do app, iguais às do banco.
export type QuestionType='escala'|'sim_nao'|'numero'|'texto'
export type Question={id:string,label:string,type:QuestionType,unit?:string|null}
export type Every='semanal'|'quinzenal'|'mensal'
export type Answers=Record<string,number|boolean|string>

export const QUESTION_TYPES:{id:QuestionType,label:string}[]=[
 {id:'escala',label:'Nota de 0 a 10'},{id:'sim_nao',label:'Sim ou não'},{id:'numero',label:'Número'},{id:'texto',label:'Texto livre'}]
export const EVERY:{id:Every,label:string}[]=[{id:'semanal',label:'Toda semana'},{id:'quinzenal',label:'A cada 15 dias'},{id:'mensal',label:'Todo mês'}]
export const WEEKDAYS=['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado']

// Modelos prontos para o profissional começar (pode editar tudo).
export const TEMPLATES:{title:string,every:Every,questions:Question[]}[]=[
 {title:'Check-in semanal',every:'semanal',questions:[
  {id:'peso',label:'Seu peso hoje (em jejum)',type:'numero',unit:'kg'},
  {id:'treinos',label:'Quantos treinos você fez nesta semana?',type:'numero'},
  {id:'dieta',label:'Quanto você seguiu a dieta? (0 a 10)',type:'escala'},
  {id:'sono',label:'Como foi o seu sono? (0 a 10)',type:'escala'},
  {id:'energia',label:'Sua energia nos treinos (0 a 10)',type:'escala'},
  {id:'dor',label:'Sentiu alguma dor ou desconforto?',type:'sim_nao'},
  {id:'obs',label:'Conte como foi a semana (dificuldades, dúvidas)',type:'texto'}]},
 {title:'Avaliação mensal',every:'mensal',questions:[
  {id:'peso',label:'Peso',type:'numero',unit:'kg'},
  {id:'cintura',label:'Cintura',type:'numero',unit:'cm'},
  {id:'satisfacao',label:'Satisfação com os resultados (0 a 10)',type:'escala'},
  {id:'fotos',label:'Enviou as fotos do mês em "Medidas e fotos"?',type:'sim_nao'},
  {id:'meta',label:'Qual a sua meta para o próximo mês?',type:'texto'}]},
 {title:'Bem-estar rápido',every:'semanal',questions:[
  {id:'humor',label:'Seu humor nesta semana (0 a 10)',type:'escala'},
  {id:'estresse',label:'Nível de estresse (0 a 10)',type:'escala'},
  {id:'agua',label:'Bebeu água o suficiente?',type:'sim_nao'}]},
]

export const newQuestionId=(qs:Question[])=>{let n=qs.length+1;while(qs.some(q=>q.id==='p'+n))n++;return 'p'+n}

// Mesma regra de wellness_private.checkin_period: início do período atual ou null (ainda não abriu).
export function checkinPeriod(every:Every,weekday:number,monthday:number,starts:string,today:string):string|null{
 const d=(s:string)=>new Date(s+'T12:00:00Z'),iso=(x:Date)=>x.toISOString().slice(0,10),add=(x:Date,n:number)=>new Date(x.getTime()+n*86400000)
 if(every==='mensal'){
  const s=d(starts),t=d(today)
  let f=new Date(Date.UTC(s.getUTCFullYear(),s.getUTCMonth(),monthday,12));if(f<s)f=new Date(Date.UTC(s.getUTCFullYear(),s.getUTCMonth()+1,monthday,12))
  let c=new Date(Date.UTC(t.getUTCFullYear(),t.getUTCMonth(),monthday,12));if(c>t)c=new Date(Date.UTC(t.getUTCFullYear(),t.getUTCMonth()-1,monthday,12))
  return c<f?null:iso(c)
 }
 const step=every==='quinzenal'?14:7,s=d(starts),f=add(s,(weekday-s.getUTCDay()+7)%7),t=d(today)
 if(t<f)return null
 return iso(add(f,step*Math.floor(Math.round((t.getTime()-f.getTime())/86400000)/step)))
}
export function scheduleText(every:Every,weekday:number,monthday:number){
 return every==='mensal'?`Todo dia ${monthday} do mês`:`${every==='quinzenal'?'A cada 15 dias':'Toda semana'}, ${WEEKDAYS[weekday].toLowerCase()}`
}

// Confere e limpa as respostas antes de enviar (o banco confere de novo).
export function cleanAnswers(questions:Question[],raw:Record<string,string|boolean|undefined>):{answers:Answers}|{error:string}{
 const out:Answers={}
 for(const q of questions){
  const v=raw[q.id]
  if(v===undefined||v===''||v===null)continue
  if(q.type==='sim_nao'){if(typeof v!=='boolean')return {error:`Responda sim ou não em "${q.label}".`};out[q.id]=v;continue}
  if(q.type==='texto'){const t=String(v).trim();if(t.length>500)return {error:`Texto até 500 letras em "${q.label}".`};if(t)out[q.id]=t;continue}
  const n=Number(String(v).replace(',','.'))
  if(!Number.isFinite(n))return {error:`Número inválido em "${q.label}".`}
  if(q.type==='escala'&&(!Number.isInteger(n)||n<0||n>10))return {error:`Nota de 0 a 10 em "${q.label}".`}
  if(q.type==='numero'&&(n<-9999||n>99999))return {error:`Número inválido em "${q.label}".`}
  out[q.id]=n
 }
 if(!Object.keys(out).length)return {error:'Responda pelo menos uma pergunta.'}
 return {answers:out}
}
export function answerText(q:Question,v:unknown){
 if(v===undefined||v===null||v==='')return '—'
 if(q.type==='sim_nao')return v===true?'Sim':'Não'
 if(q.type==='escala')return `${v}/10`
 if(q.type==='numero')return `${String(v).replace('.',',')}${q.unit?' '+q.unit:''}`
 return String(v)
}
// Variação entre a resposta mais recente e a anterior (números e notas), para o profissional bater o olho.
export function trend(q:Question,now:unknown,before:unknown){
 if((q.type!=='numero'&&q.type!=='escala')||typeof now!=='number'||typeof before!=='number')return ''
 const d=Math.round((now-before)*10)/10
 return d===0?'=':`${d>0?'+':''}${String(d).replace('.',',')}${q.type==='numero'&&q.unit?' '+q.unit:''}`
}

export const brl=(cents:number)=>(cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
export const parseBrl=(text:string)=>{const t=text.replace(/[^\d,.]/g,'');if(!t)return NaN;const n=Number(t.includes(',')?t.replace(/\./g,'').replace(',','.'):t);return Math.round(n*100)}
export const dm=(iso:string)=>iso.slice(0,10).split('-').reverse().slice(0,2).join('/')
export const monthLabel=(iso:string)=>new Date(iso.slice(0,10)+'T12:00:00Z').toLocaleDateString('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'})
// Primeira cobrança: mesma regra do banco (vencimento no mês em que o dia ainda não passou desde o início).
export function firstDue(dueDay:number,start:string){
 const s=new Date(start+'T12:00:00Z');let f=new Date(Date.UTC(s.getUTCFullYear(),s.getUTCMonth(),dueDay,12))
 if(f<s)f=new Date(Date.UTC(s.getUTCFullYear(),s.getUTCMonth()+1,dueDay,12))
 return f.toISOString().slice(0,10)
}
