import {describe,expect,it} from 'vitest'
import {TEMPLATES,answerText,checkinPeriod,cleanAnswers,firstDue,newQuestionId,parseBrl,scheduleText,trend,type Question} from './checkin'

describe('check-in', ()=>{
 it('período igual ao do banco (SQL 74)',()=>{
  expect(checkinPeriod('semanal',1,1,'2026-12-09','2026-12-20')).toBe('2026-12-14')
  expect(checkinPeriod('semanal',1,1,'2026-12-09','2026-12-10')).toBeNull()
  expect(checkinPeriod('quinzenal',1,1,'2026-12-09','2026-12-27')).toBe('2026-12-14')
  expect(checkinPeriod('quinzenal',1,1,'2026-12-09','2026-12-28')).toBe('2026-12-28')
  expect(checkinPeriod('mensal',1,5,'2026-12-09','2026-12-20')).toBeNull()
  expect(checkinPeriod('mensal',1,5,'2026-12-09','2027-01-10')).toBe('2027-01-05')
  expect(checkinPeriod('semanal',4,1,'2026-12-10','2026-12-10')).toBe('2026-12-10')
 })
 it('confere as respostas',()=>{
  const qs:Question[]=[{id:'peso',label:'Peso',type:'numero',unit:'kg'},{id:'sono',label:'Sono',type:'escala'},{id:'dor',label:'Dor',type:'sim_nao'},{id:'obs',label:'Obs',type:'texto'}]
  expect(cleanAnswers(qs,{peso:'72,5',sono:'7',dor:false,obs:'  ok '})).toEqual({answers:{peso:72.5,sono:7,dor:false,obs:'ok'}})
  expect(cleanAnswers(qs,{sono:'11'})).toEqual({error:'Nota de 0 a 10 em "Sono".'})
  expect(cleanAnswers(qs,{})).toEqual({error:'Responda pelo menos uma pergunta.'})
  expect(answerText(qs[0],72.5)).toBe('72,5 kg')
  expect(answerText(qs[2],true)).toBe('Sim')
  expect(trend(qs[0],71,72.5)).toBe('-1,5 kg')
  expect(trend(qs[1],8,6)).toBe('+2')
  expect(trend(qs[3],'a','b')).toBe('')
 })
 it('modelos válidos e ids novos',()=>{
  for(const t of TEMPLATES){expect(t.questions.length).toBeLessThanOrEqual(12);expect(new Set(t.questions.map(q=>q.id)).size).toBe(t.questions.length);t.questions.forEach(q=>expect(q.id).toMatch(/^[a-z0-9_]{1,12}$/))}
  expect(newQuestionId([{id:'p2',label:'',type:'escala'}])).toBe('p3')
  expect(scheduleText('semanal',1,1)).toBe('Toda semana, segunda')
  expect(scheduleText('mensal',1,10)).toBe('Todo dia 10 do mês')
 })
 it('mensalidade: valor e primeira cobrança',()=>{
  expect(parseBrl('250,00')).toBe(25000)
  expect(parseBrl('R$ 1.234,56')).toBe(123456)
  expect(parseBrl('99.9')).toBe(9990)
  expect(Number.isNaN(parseBrl(''))).toBe(true)
  expect(firstDue(10,'2026-12-11')).toBe('2027-01-10')
  expect(firstDue(15,'2026-12-11')).toBe('2026-12-15')
 })
})
