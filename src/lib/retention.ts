import type {Session} from './supabase/routines'
import {formatKg,newRecords} from './evolution'

// Painel de retenção do profissional: quem precisa de atenção (dor, parado, nunca treinou, frequência caindo)
// e quem merece um elogio (recorde na semana), cada um com uma mensagem pronta para o chat do app.
export type RetentionReason='dor'|'parado'|'nunca'|'caindo'|'recorde'
export type RetentionItem={student_id:string,name:string,reason:RetentionReason,detail:string,message:string,priority:number}
export type RetentionStudent={student_id:string,name:string|null,accepted_at:string|null}

const DAY=86400000
const days=(from:string,to:string)=>Math.round((Date.parse(to+'T12:00:00Z')-Date.parse(from.slice(0,10)+'T12:00:00Z'))/DAY)
const br=(iso:string)=>{const [,m,d]=iso.split('-');return `${d}/${m}`}

export function retentionList(students:RetentionStudent[],sessions:Session[],today:string):RetentionItem[]{
 const out:RetentionItem[]=[]
 for(const st of students){
  const name=(st.name||'Aluno').trim(),first=name.split(' ')[0]
  const mine=sessions.filter(s=>s.student_id===st.student_id).sort((a,b)=>b.done_on.localeCompare(a.done_on))
  const base={student_id:st.student_id,name}
  const pain=mine.find(s=>s.pain>0&&days(s.done_on,today)<=13)
  if(pain){out.push({...base,reason:'dor',priority:pain.pain===2?0:1,detail:`Marcou ${pain.pain===2?'dor forte':'dor leve'} no treino de ${br(pain.done_on)}${pain.note?`: “${pain.note.slice(0,80)}”`:''}`,
   message:`Oi, ${first}! Vi que você marcou dor no treino de ${br(pain.done_on)}. Como está hoje? Me conta onde doeu e em qual exercício, que eu ajusto o seu treino.`});continue}
  if(!mine.length){const since=st.accepted_at?days(st.accepted_at,today):0
   if(since>=3)out.push({...base,reason:'nunca',priority:2,detail:`Ainda não registrou nenhum treino (acompanhando há ${since} dias)`,
    message:`Oi, ${first}! Seu treino já está no app. Que tal começar hoje? É só tocar em "Começar treino guiado". Qualquer dúvida, me chama aqui.`})
   continue}
  const since=days(mine[0].done_on,today)
  if(since>=7){out.push({...base,reason:'parado',priority:since>=14?1:2,detail:`Último treino há ${since} dias (${br(mine[0].done_on)})`,
   message:`Oi, ${first}! Senti sua falta nos treinos. Está tudo bem? Se a rotina apertou, me fala que eu ajusto o treino para caber no seu dia.`});continue}
  const last7=mine.filter(s=>days(s.done_on,today)<=6).length,prev21=mine.filter(s=>{const d=days(s.done_on,today);return d>=7&&d<=27}).length
  if(prev21>=4&&last7<prev21/3*0.5){out.push({...base,reason:'caindo',priority:3,detail:`${last7} treino(s) nesta semana; antes a média era ${(prev21/3).toFixed(1).replace('.',',')}`,
   message:`Oi, ${first}! Notei que a semana está mais corrida. Quer que eu deixe o treino mais curto por uns dias para você não perder o ritmo?`});continue}
  const recentRecords=mine.filter(s=>days(s.done_on,today)<=6).flatMap(s=>newRecords(mine.filter(h=>h.done_on<s.done_on),s.entries).filter(r=>r.kind==='carga'))
  if(recentRecords.length){const r=recentRecords[0];out.push({...base,reason:'recorde',priority:5,detail:`Recorde: ${r.name} com ${formatKg(r.value)} kg (antes ${formatKg(r.before)} kg)`,
   message:`Parabéns, ${first}! 🏆 Novo recorde no ${r.name}: ${formatKg(r.value)} kg. Esse é o resultado da sua constância. Bora pra cima!`})}
 }
 return out.sort((a,b)=>a.priority-b.priority||a.name.localeCompare(b.name))
}
export const reasonLabels:Record<RetentionReason,string>={dor:'Dor',parado:'Parado',nunca:'Não começou',caindo:'Frequência caindo',recorde:'Para elogiar'}
