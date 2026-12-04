// Ditado de exercícios: transforma a frase falada pelo parceiro em campos do treino.
// Ex.: "agachamento livre 4 séries de 12 descanso 60 segundos carga 20 quilos observação desça até 90 graus"
//  → {name:'Agachamento livre', sets:4, reps:'12', rest:'60s', load:'20 kg', notes:'Desça até 90 graus'}
// Vários exercícios na mesma fala: separe com "próximo" (ou "depois").
export type SpokenExercise={name:string,sets:number|null,reps:string,rest:string,load:string,notes:string}

const units:Record<string,number>={um:1,uma:1,dois:2,duas:2,'três':3,tres:3,quatro:4,cinco:5,seis:6,sete:7,oito:8,nove:9,dez:10,onze:11,doze:12,treze:13,quatorze:14,catorze:14,quinze:15,dezesseis:16,dezessete:17,dezoito:18,dezenove:19}
const tens:Record<string,number>={vinte:20,trinta:30,quarenta:40,cinquenta:50,sessenta:60,setenta:70,oitenta:80,noventa:90,cem:100,cento:100}

// "vinte e cinco" → 25, "doze" → 12, "cento e vinte" → 120. Só números isolados (palavras inteiras).
export function wordsToDigits(text:string,keepArticles=false){
 const W='[a-zà-ú]+'
 let out=text.replace(new RegExp(`\\b(cento|cem)\\s+e\\s+(${W})(?:\\s+e\\s+(${W}))?\\b`,'gi'),(m,_c,a:string,b?:string)=>{
  const x=tens[a.toLowerCase()]??units[a.toLowerCase()];if(x===undefined)return m;const y=b?units[b.toLowerCase()]:0;if(b&&y===undefined)return m;return String(100+x+(y??0))})
 out=out.replace(new RegExp(`\\b(${Object.keys(tens).join('|')})\\s+e\\s+(${W})\\b`,'gi'),(m,a:string,b:string)=>{const y=units[b.toLowerCase()];return y===undefined?m:String(tens[a.toLowerCase()]+y)})
 out=out.replace(new RegExp(`\\b(${[...Object.keys(tens),...Object.keys(units)].filter(w=>!keepArticles||(w!=='um'&&w!=='uma')).join('|')})\\b`,'gi'),m=>String(tens[m.toLowerCase()]??units[m.toLowerCase()]))
 return out
}

const cap=(s:string)=>s?s[0].toUpperCase()+s.slice(1):s
const clean=(s:string)=>s.replace(/\s+/g,' ').replace(/^[\s,.;:-]+|[\s,.;:-]+$/g,'').trim()

export function parseSpokenExercise(said:string):SpokenExercise|null{
 let t=' '+wordsToDigits(said.toLowerCase()).replace(/[,;]/g,' ').replace(/\s+/g,' ')+' '
 const take=(re:RegExp)=>{const m=t.match(re);if(m)t=t.replace(m[0],' ');return m}
 let notes=''
 const obs=take(/\s(?:observaç(?:ão|ões)|observacao|obs|dica)\s*:?\s+(.+)$/)
 if(obs)notes=cap(clean(obs[1]))
 let rest=''
 const r1=take(/\s(?:descanso|intervalo|descansar)\s+(?:de\s+)?(\d+)\s*(segundos?|seg|s|minutos?|min)\b(?:\s+e\s+(meio|30(?:\s+segundos?)?))?/)
 if(r1){const n=Number(r1[1]),min=r1[2].startsWith('m');rest=min?(r1[3]?`${n*60+30}s`:`${n} min`):`${n}s`}
 let load=''
 const l1=take(/\s(?:carga|peso)\s+(?:de\s+)?(\d+(?:[.,]\d+)?)\s*(?:quilos?|kilos?|kg|quilogramas?)?(\s+(?:cada\s+lado|de\s+cada\s+lado|por\s+lado))?/)
 if(l1)load=`${l1[1].replace('.',',')} kg${l1[2]?' cada lado':''}`
 else{const l2=take(/\s(\d+(?:[.,]\d+)?)\s*(?:quilos?|kilos?|kg)\b/);if(l2)load=`${l2[1].replace('.',',')} kg`
  else{const l3=take(/\s(?:carga|peso)\s+(leve|moderada|média|media|pesada|livre|corporal|do\s+corpo)\b/);if(l3)load=l3[1]}}
 let sets:number|null=null,reps=''
 const range='(\\d+(?:\\s*(?:a|até|-)\\s*\\d+)?)'
 const fix=(s:string)=>s.replace(/\s*(?:a|até|-)\s*/,'-')
 const sx=take(new RegExp(`\\s(\\d+)\\s*(?:x|vezes|por)\\s*${range}(?:\\s*(?:repetições|repetição|repeticoes|reps?))?\\b`))
 if(sx){sets=Number(sx[1]);reps=fix(sx[2])}
 else{
  const sd=take(new RegExp(`\\s(\\d+)\\s*s[ée]ries?\\s+de\\s+${range}(?:\\s*(?:repetições|repetição|repeticoes|reps?|segundos?))?\\b`))
  if(sd){sets=Number(sd[1]);reps=fix(sd[2])+(/segundo/.test(sd[0])?'s':'')}
  else{
   const s1=take(/\s(\d+)\s*s[ée]ries?\b/);if(s1)sets=Number(s1[1])
   const r=take(new RegExp(`\\s${range}\\s*(?:repetições|repetição|repeticoes|reps?)\\b`));if(r)reps=fix(r[1])
   if(!reps){const s=take(/\s(\d+)\s*segundos?\b/);if(s)reps=`${s[1]}s`}
  }
 }
 if(sets!==null&&(sets<1||sets>10))sets=null
 t=t.replace(/^\s*(?:exercício|exercicio|adicionar|adiciona|incluir)\s+/,' ')
 const name=cap(clean(t.replace(/\s(?:com|de|e|fazer|faça)\s*$/,' ')))
 if(!name&&sets===null&&!reps)return null
 return {name:name.slice(0,80),sets,reps:reps.slice(0,20),rest:rest.slice(0,20),load:load.slice(0,40),notes:notes.slice(0,300)}
}

export function parseSpokenExercises(said:string):SpokenExercise[]{
 return said.split(/\b(?:próximo exercício|proximo exercicio|próximo|proximo|depois)\b/i).map(parseSpokenExercise).filter((x):x is SpokenExercise=>!!x&&!!x.name)
}

// Texto livre ditado: números falados viram algarismos ("três séries" → "3 séries"), mas "um/uma" continuam palavras
// ("use um banco"), exceto em compostos ("vinte e um" → 21).
export const spokenNumbers=(said:string)=>wordsToDigits(said,true)

// Campos isolados do exercício, ditados um a um.
export function spokenSets(said:string){const m=wordsToDigits(said.toLowerCase()).match(/\d+/);const n=m?Number(m[0]):NaN;return n>=1&&n<=10?n:null}
export function spokenReps(said:string){const t=wordsToDigits(said.toLowerCase()),m=t.match(/(\d+)(?:\s*(?:a|até|-)\s*(\d+))?/);if(!m)return clean(said).slice(0,20)
 return ((m[2]?`${m[1]}-${m[2]}`:m[1])+(/segundo/.test(t)?'s':'')).slice(0,20)}
export function spokenRest(said:string){const r=parseSpokenExercise('x descanso '+said)?.rest;if(r)return r;const t=wordsToDigits(said.toLowerCase())
 if(/minuto\s+e\s+meio/.test(t))return '90s';const m=t.match(/\d+/);return m?`${m[0]}s`:clean(said).slice(0,20)}
export function spokenLoad(said:string){const l=parseSpokenExercise('x carga '+said)?.load;return (l||clean(spokenNumbers(said))).slice(0,40)}
