import {describe,expect,it} from 'vitest'
import {countsByDay,dueReminders,gridRange,monthGrid,plannerIcs,sortDay,startsAt,type PlannerItem} from './planner'

const it0=(p:Partial<PlannerItem>):PlannerItem=>({ref:'00000000-0000-4000-8000-000000000001',source:'compromisso',day:'2026-12-11',start_time:'10:00',duration_min:60,title:'Dentista',category:'saude',notes:null,done:false,
 reminders:[30],repeat:'nao',repeat_until:null,base_day:'2026-12-11',detail:null,...p})

describe('planner',()=>{
 it('monta 6 semanas começando no domingo',()=>{
  const g=monthGrid(2026,11)
  expect(g).toHaveLength(42);expect(g[0].iso).toBe('2026-11-29');expect(g[2]).toEqual({iso:'2026-12-01',day:1,inMonth:true});expect(g[41].iso).toBe('2027-01-09')
  expect(gridRange(2026,11)).toEqual({from:'2026-11-29',to:'2027-01-09'})
 })
 it('conta o que falta por dia e ordena pelo horário',()=>{
  const c=countsByDay([it0({}),it0({ref:'b',done:true}),it0({ref:'c',day:'2026-12-12'})])
  expect(c.get('2026-12-11')).toEqual({total:2,pending:1});expect(c.get('2026-12-12')).toEqual({total:1,pending:1})
  expect(sortDay([it0({title:'B',start_time:'09:00'}),it0({title:'A',start_time:null}),it0({title:'C',start_time:'08:00'})]).map(i=>i.title)).toEqual(['A','C','B'])
 })
 it('lembrete vence no horário de Brasília e não toca feito',()=>{
  const t=startsAt(it0({}))!;expect(new Date(t).toISOString()).toBe('2026-12-11T13:00:00.000Z')
  const at=t-30*60000
  expect(dueReminders([it0({})],at-20000,at+1000).map(d=>d.key)).toEqual(['00000000-0000-4000-8000-000000000001|2026-12-11|30'])
  expect(dueReminders([it0({})],at+1000,at+20000)).toEqual([])
  expect(dueReminders([it0({done:true})],at-20000,at+1000)).toEqual([])
 })
 it('arquivo de calendário com alarmes e repetição',()=>{
  const ics=plannerIcs(it0({repeat:'semanal',repeat_until:'2027-01-31',reminders:[60,0],notes:'Levar, exames'}),Date.UTC(2026,11,1))
  expect(ics).toContain('DTSTART:20261211T130000Z');expect(ics).toContain('DTEND:20261211T140000Z');expect(ics).toContain('RRULE:FREQ=WEEKLY;UNTIL=20270131T235959Z')
  expect(ics).toContain('TRIGGER:-PT60M');expect(ics).toContain('TRIGGER:PT0M');expect(ics).toContain('DESCRIPTION:Levar\\, exames');expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
  expect(plannerIcs(it0({start_time:null,reminders:[]}))).toContain('DTSTART;VALUE=DATE:20261211')
 })
})
