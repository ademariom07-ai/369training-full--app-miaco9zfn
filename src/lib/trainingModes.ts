// Modalidades de treino (uma por dia do plano). Cada uma mostra só os campos que fazem sentido e com os nomes certos.
export type TrainingMode='musculacao'|'funcional'|'aerobico'|'corrida'|'bike'|'natacao'
export type ModeField='sets'|'reps'|'dur'|'dist'|'intensity'|'rest'|'load'
export type ModeInfo={label:string,emoji:string,item:string,itemPlaceholder:string,fields:Partial<Record<ModeField,{label:string,placeholder:string}>>,maxSets:number,voiceHint:string,examples:string[]}
export const trainingModes:Record<TrainingMode,ModeInfo>={
 musculacao:{label:'Musculação',emoji:'🏋️',item:'Exercício',itemPlaceholder:'Digite e escolha da biblioteca',maxSets:10,
  fields:{sets:{label:'Séries',placeholder:'3'},reps:{label:'Repetições',placeholder:'8-12'},rest:{label:'Descanso',placeholder:'60s'},load:{label:'Carga',placeholder:'20 kg / leve'}},
  voiceHint:'“supino reto, 4 séries de 10, descanso 60 segundos, carga 20 quilos”',examples:[]},
 funcional:{label:'Funcional / circuito',emoji:'🤸',item:'Exercício',itemPlaceholder:'Burpee, kettlebell swing…',maxSets:30,
  fields:{sets:{label:'Voltas',placeholder:'3'},reps:{label:'Repetições',placeholder:'15'},dur:{label:'Tempo (em vez de repetições)',placeholder:'40s'},rest:{label:'Descanso',placeholder:'20s'},load:{label:'Carga',placeholder:'kettlebell 12 kg'}},
  voiceHint:'“burpee, 3 voltas de 40 segundos, descanso 20 segundos”',examples:['Burpee','Polichinelo','Kettlebell swing','Prancha','Agachamento com salto']},
 aerobico:{label:'Aeróbico',emoji:'❤️',item:'Atividade / bloco',itemPlaceholder:'Esteira, elíptico, escada, pular corda…',maxSets:30,
  fields:{dur:{label:'Tempo',placeholder:'20 min'},intensity:{label:'Intensidade',placeholder:'zona 2 / FC 130-140 / moderado'},sets:{label:'Repetições do bloco',placeholder:'1'},rest:{label:'Descanso entre blocos',placeholder:'1 min'}},
  voiceHint:'“esteira, 20 minutos, zona 2” ou “escada, 4 vezes de 3 minutos, intensidade forte, descanso 1 minuto”',examples:['Aquecimento','Esteira','Elíptico','Escada','Pular corda','Desaquecimento']},
 corrida:{label:'Corrida',emoji:'🏃',item:'Bloco',itemPlaceholder:'Aquecimento, tiros, rodagem…',maxSets:30,
  fields:{sets:{label:'Tiros / repetições',placeholder:'1'},dist:{label:'Distância',placeholder:'400 m / 5 km'},dur:{label:'Tempo',placeholder:'10 min'},intensity:{label:'Pace / ritmo',placeholder:'5:30 /km / leve'},rest:{label:'Recuperação',placeholder:'90s trote'}},
  voiceHint:'“tiros, 8 vezes de 400 metros, pace 4 e 30, descanso 90 segundos”',examples:['Aquecimento (trote)','Tiros','Rodagem','Fartlek','Desaquecimento']},
 bike:{label:'Bike / ciclismo',emoji:'🚴',item:'Bloco',itemPlaceholder:'Aquecimento, subida, sprint…',maxSets:30,
  fields:{sets:{label:'Repetições',placeholder:'1'},dur:{label:'Tempo',placeholder:'15 min'},dist:{label:'Distância',placeholder:'10 km'},intensity:{label:'Cadência / zona / carga',placeholder:'90 rpm / zona 3'},rest:{label:'Recuperação',placeholder:'2 min leve'}},
  voiceHint:'“sprint, 6 vezes de 30 segundos, cadência 110, descanso 90 segundos”',examples:['Aquecimento','Subida','Sprint','Ritmo constante','Desaquecimento']},
 natacao:{label:'Natação',emoji:'🏊',item:'Série',itemPlaceholder:'Crawl, costas, pernada…',maxSets:30,
  fields:{sets:{label:'Repetições',placeholder:'4'},dist:{label:'Distância',placeholder:'100 m'},dur:{label:'Tempo',placeholder:'opcional'},intensity:{label:'Ritmo / estilo',placeholder:'moderado / educativo'},rest:{label:'Descanso',placeholder:'30s'}},
  voiceHint:'“crawl, 4 vezes de 100 metros, ritmo moderado, descanso 30 segundos”',examples:['Aquecimento','Crawl','Costas','Peito','Pernada','Educativo']},
}
export const modeKeys=Object.keys(trainingModes) as TrainingMode[]
export const modeOf=(m:string|undefined|null):TrainingMode=>m&&m in trainingModes?m as TrainingMode:'musculacao'
export const isCardio=(m:TrainingMode)=>m!=='musculacao'

// "10 min", "40s", "1:30", "1 h", "1h30" → segundos (0 se não der para ler).
export function durationSeconds(text:string){const t=(text||'').trim().toLowerCase().replace(',','.');if(!t)return 0
 const mmss=t.match(/^(\d{1,3}):(\d{2})$/);if(mmss)return Number(mmss[1])*60+Number(mmss[2])
 const h=t.match(/(\d+(?:\.\d+)?)\s*h(?:ora)?s?\s*(\d+)?/),m=t.match(/(\d+(?:\.\d+)?)\s*(?:min|m\b|minutos?|')/),s=t.match(/(\d+)\s*(?:s\b|seg|segundos?|")/)
 let total=0;if(h)total+=Number(h[1])*3600+(h[2]?Number(h[2])*60:0);if(m&&!h)total+=Number(m[1])*60;if(s)total+=Number(s[1])
 if(!h&&!m&&!s&&/^\d+$/.test(t))total=Number(t)*60
 return Math.round(total)}

// Resumo de um item conforme a modalidade.
export function itemSummary(mode:TrainingMode,i:{sets:number|null,reps:string,rest:string,load:string,dur?:string,dist?:string,intensity?:string}){
 const f=trainingModes[mode].fields,parts:string[]=[]
 if(mode==='musculacao')return [i.sets?`${i.sets} séries`:'',i.reps?`${i.reps} repetições`:'',i.rest?`descanso ${i.rest}`:'',i.load?`carga ${i.load}`:''].filter(Boolean).join(' · ')
 if(i.sets&&i.sets>1)parts.push(`${i.sets}× ${f.sets?.label.toLowerCase()==='voltas'?'voltas':''}`.trim())
 if(i.dist)parts.push(i.dist);if(i.dur)parts.push(i.dur);if(i.reps)parts.push(`${i.reps} rep.`)
 if(i.intensity)parts.push(`${f.intensity?.label.split(' /')[0].toLowerCase()||'intensidade'} ${i.intensity}`)
 if(i.rest)parts.push(`${f.rest?.label.toLowerCase()||'descanso'} ${i.rest}`);if(i.load)parts.push(`carga ${i.load}`)
 return parts.join(' · ')}
