import {readFileSync} from 'node:fs'
import {describe,expect,it} from 'vitest'
import {applyWeek,cleanWeeks,currentWeek,makeWeeks,nextMonday,weekSummary} from './periodization'

const block=(file:string)=>{const s=readFileSync(new URL(file,import.meta.url),'utf8');return s.slice(s.indexOf('function buildWeeks'),s.indexOf('// PERIODIZACAO:FIM'))}
describe('periodização em semanas',()=>{
 it('a função da IA usa exatamente o mesmo gerador de semanas do app',()=>{
  expect(block('../../supabase/functions/routine-ai/index.ts')).toBe(block('./periodization.ts'))
 })
 it('a função da IA manda divisão, ênfase e periodização para a IA',()=>{
  const fn=readFileSync(new URL('../../supabase/functions/routine-ai/index.ts',import.meta.url),'utf8')
  for(const t of ['`Divisão: ${','`Ênfase muscular: ${','`Periodização: ${','weeks = { start: nextMonday()'])expect(fn).toContain(t)
 })
 it('linear: menos repetições e mais carga, com recuperação a cada 4 semanas',()=>{
  const w=makeWeeks('linear',8,'2026-12-14').list
  expect(w.map(x=>`${x.phase} ${x.reps}`)).toEqual(['Adaptação 12-15','Volume 10-12','Volume 10-12','Recuperação 10-12','Volume 8-10','Intensificação 6-8','Força 4-6','Força 4-6'])
  expect(w[0]).toMatchObject({load:'leve',sets:0,note:'Foco na técnica.'});expect(w[3]).toMatchObject({sets:-1,load:'leve'})
  expect(makeWeeks('blocos',12,'2026-12-14').list.map(x=>x.phase).join()).toBe('Acúmulo,Acúmulo,Acúmulo,Recuperação,Intensificação,Intensificação,Intensificação,Recuperação,Realização,Realização,Realização,Realização')
 })
 it('outros modelos têm o tamanho pedido e limites do banco',()=>{
  for(const m of ['ondulatoria','blocos','reversa','livre'] as const)for(const n of [1,4,12,16]){const w=makeWeeks(m,n,'2026-12-14').list
   expect(w).toHaveLength(n);for(const x of w){expect(x.phase.length).toBeGreaterThan(0);expect(x.phase.length).toBeLessThanOrEqual(30);expect(Math.abs(x.sets)).toBeLessThanOrEqual(3)}}
  expect(makeWeeks('ondulatoria',4,'2026-12-14').list.map(x=>x.phase)).toEqual(['Volume','Força','Intensidade','Volume'])
  expect(makeWeeks('linear',40,'2026-12-14').list).toHaveLength(16)
 })
 it('semana atual: antes do início, em andamento e terminada',()=>{
  const w=makeWeeks('linear',4,'2026-12-14')
  expect(currentWeek(w,'2026-12-10')).toMatchObject({index:0,state:'antes'})
  expect(currentWeek(w,'2026-12-27')).toMatchObject({index:1,state:'em_andamento',from:'2026-12-21',to:'2026-12-27'})
  expect(currentWeek(w,'2027-01-20')).toMatchObject({index:3,state:'terminou'})
  expect([nextMonday('2026-12-10'),nextMonday('2026-12-14'),nextMonday('2026-12-13')]).toEqual(['2026-12-14','2026-12-14','2026-12-14'])
 })
 it('aplica séries e repetições da semana só na musculação',()=>{
  const day={key:'seg' as const,name:'A',items:[{name:'Supino',sets:3,reps:'10',rest:'60s',load:'20 kg',video:null,notes:''},{name:'Prancha',sets:null,reps:'30s',rest:'',load:'',video:null,notes:''}]}
  const out=applyWeek(day,{phase:'Força',sets:1,reps:'5-8',load:'pesada',note:''})
  expect(out.items[0]).toMatchObject({sets:4,reps:'5-8',load:'20 kg'});expect(out.items[1].sets).toBeNull()
  expect(applyWeek(day,{phase:'Recuperação',sets:-3,reps:'',load:'',note:''}).items[0]).toMatchObject({sets:1,reps:'10'})
  expect(applyWeek({...day,mode:'corrida'},{phase:'x',sets:2,reps:'1',load:'',note:''})).toEqual({...day,mode:'corrida'})
  expect(weekSummary({phase:'x',sets:-1,reps:'10-12',load:'leve',note:''})).toBe('-1 série por exercício · 10-12 repetições · carga leve')
 })
 it('limpa antes de salvar',()=>{
  expect(cleanWeeks(null)).toBeUndefined()
  expect(cleanWeeks({start:'2026-12-14',model:'linear',list:[{phase:' ',sets:9,reps:'x'.repeat(30),load:'',note:''}]})).toEqual({start:'2026-12-14',model:'linear',list:[{phase:'Semana 1',sets:3,reps:'x'.repeat(20),load:'',note:''}]})
  expect(()=>cleanWeeks({start:'',model:'linear',list:[{phase:'a',sets:0,reps:'',load:'',note:''}]})).toThrow('data de início')
 })
})
