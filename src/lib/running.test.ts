import {describe,expect,it} from 'vitest'
import {buildRunPlan,calcTest,formatTime,pace,parseTime,predictTime,zones,zonePace} from './running'
import {applyWeek,scaleAmount} from './periodization'
import {normalizeStructure} from '@/lib/supabase/routines'

describe('testes de corrida (mesmos números do banco, supabase/tests/corrida_testes.sql)',()=>{
 it('Cooper, prova (VDOT), teste por tempo e esteira',()=>{
  expect(calcTest('cooper',2800,720,null)).toEqual({vo2:51.3,vam:14.7})
  expect(calcTest('prova',5000,1200,null)).toEqual({vo2:49.8,vam:14.2})
  expect(calcTest('tempo',1500,360,null)).toEqual({vo2:52.5,vam:15})
  expect(calcTest('esteira',null,null,16)).toEqual({vo2:56,vam:16})
  expect(calcTest('prova',5000,300,null)).toEqual({error:'Resultado fora do esperado: confira a distância e o tempo.'})
  expect(calcTest('tempo',1500,1200,null)).toHaveProperty('error')
 })
 it('lê e escreve tempos e ritmos',()=>{
  expect([parseTime('25:30'),parseTime('1:45:00'),parseTime('25'),parseTime('5:75'),parseTime('')]).toEqual([1530,6300,1500,null,null])
  expect(formatTime(6300)).toBe('1:45:00');expect(formatTime(1530)).toBe('25:30')
  expect(pace(12)).toBe('5:00');expect(pace(14.7)).toBe('4:05')
 })
 it('zonas pela VAM e tempo previsto pela fórmula de Daniels',()=>{
  const z=zones(15)
  expect(z.map(x=>x.key)).toEqual(['Z1','Z2','Z3','Z4','Z5'])
  expect(z[1].text).toBe('5:43–5:00/km') // 70% e 80% de 15 km/h
  expect(zonePace(15,'Z5')).toBe('4:00')
  expect(Math.abs(predictTime(49.8,5000)-1200)).toBeLessThan(10) // volta ao tempo do teste
  expect(predictTime(49.8,10000)).toBeGreaterThan(2*1200)
 })
})

describe('plano de corrida',()=>{
 const base={vam:14.2,vo2:49.8,race:'10k' as const,days:['ter','qui','sab'] as ('ter'|'qui'|'sab')[],weeks:10,level:'Intermediário' as const,weeklyKm:25,start:'2026-12-14',testDate:'2026-12-08'}
 it('monta tiros, rodagem e longão no último dia, com ritmos da VAM e semanas até a prova',()=>{
  const p=buildRunPlan(base)
  expect(p.title).toBe('Corrida — 10 km em 10 semanas')
  expect(p.days.map(d=>[d.key,d.name,d.mode])).toEqual([['ter','Tiros','corrida'],['qui','Rodagem','corrida'],['sab','Longão','corrida']])
  const tiros=p.days[0].items[1]
  expect(tiros).toMatchObject({name:'Tiros',dist:'800 m',intensity:`Z5 · ${zonePace(14.2,'Z5')}/km`,rest:'2 min trote'})
  expect(p.days[0].items[0].name).toBe('Aquecimento (trote)');expect(p.days[0].items[2].name).toBe('Desaquecimento')
  expect(p.days[2].items[0].intensity).toBe(`Z2 · ${zonePace(14.2,'Z2')}/km`)
  expect(p.weeks.list).toHaveLength(10);expect(p.weeks.list[9]).toMatchObject({phase:'Prova',vol:50});expect(p.weeks.list[8]).toMatchObject({phase:'Polimento',vol:70})
  expect(p.weeks.list[3]).toMatchObject({phase:'Recuperação',vol:75});expect(p.notes).toContain('VAM 14,2 km/h')
  // Passa nas mesmas regras do banco (normalizeStructure espelha valid_routine).
  expect(()=>normalizeStructure('treino',{days:p.days,weeks:p.weeks})).not.toThrow()
 })
 it('iniciante faz fartlek; maratona tem ritmo de prova; 1 a 6 dias funcionam',()=>{
  expect(buildRunPlan({...base,level:'Iniciante'}).days[0].name).toBe('Fartlek')
  const m=buildRunPlan({...base,race:'42k',days:['seg','ter','qua','qui','sex','sab'],weeks:16,weeklyKm:60})
  expect(m.days.map(d=>d.name)).toEqual(['Tiros','Regenerativo','Ritmo (limiar)','Rodagem','Regenerativo','Longão'])
  expect(m.days[2].items[1].name).toBe('Ritmo de prova')
  for(const n of [1,2,4,5,7]){const d=(['seg','ter','qua','qui','sex','sab','dom'] as const).slice(0,n);const p=buildRunPlan({...base,days:[...d]})
   expect(p.days).toHaveLength(n);expect(p.days[n-1].name).toBe('Longão');expect(()=>normalizeStructure('treino',{days:p.days,weeks:p.weeks})).not.toThrow()}
 })
 it('o volume da semana escala distância, tempo e número de tiros (não o aquecimento)',()=>{
  expect([scaleAmount('8 km',110),scaleAmount('800 m',125),scaleAmount('40 min',110),scaleAmount('leve',50),scaleAmount('7,5 km',100)]).toEqual(['9 km','1000 m','45 min','leve','7,5 km'])
  const p=buildRunPlan(base),w={phase:'Prova',sets:0,reps:'',load:'',note:'',vol:50}
  const tiros=applyWeek(p.days[0],w),longao=applyWeek(p.days[2],w)
  expect(tiros.items[0]).toEqual(p.days[0].items[0]);expect(tiros.items[1].sets).toBe(Math.max(2,Math.round(p.days[0].items[1].sets!*0.5)))
  expect(longao.items[0].dist).toBe(scaleAmount(p.days[2].items[0].dist,50))
  expect(applyWeek(p.days[2],{...w,vol:undefined})).toBe(p.days[2])
 })
})
