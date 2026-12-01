import {describe,it,expect} from 'vitest'
import {busyHours,depositOf,lateCancel,parseMoney,addDays} from '@/lib/supabase/agenda'
import {menuFor} from './RoleHome'
import {parseIsisResponse} from '@/lib/supabase/isis'
describe('agenda',()=>{
 it('valores, sinal e horas ocupadas',()=>{
  expect(parseMoney('150')).toBe(15000);expect(parseMoney('150,5')).toBe(15050);expect(parseMoney('1.500,00')).toBe(150000);expect(parseMoney('R$ 80,00')).toBe(8000);expect(parseMoney('abc')).toBeNull()
  expect(depositOf(15000,50)).toBe(7500);expect(depositOf(9999,33)).toBe(3300)
  // 10:00Z = 07h em Brasília; 90 min ocupa 07h e 08h.
  expect([...busyHours([{starts_at:'2026-12-03T10:00:00Z',ends_at:'2026-12-03T11:30:00Z',status:'confirmado'},{starts_at:'2026-12-03T15:00:00Z',ends_at:'2026-12-03T16:00:00Z',status:'cancelado'}],'2026-12-03')]).toEqual([7,8])
  expect(lateCancel('2026-12-03T10:00:00Z',24,Date.parse('2026-12-02T12:00:00Z'))).toBe(true)
  expect(lateCancel('2026-12-03T10:00:00Z',24,Date.parse('2026-12-01T12:00:00Z'))).toBe(false)
  expect(addDays('2026-12-31',1)).toBe('2027-01-01')
 })
 it('menu do parceiro muda com a área',()=>{
  const ids=(s?:string)=>menuFor('parceiro',s).map(m=>m.id)
  expect(ids('psicologia')).not.toContain('treinos');expect(ids('psicologia')).not.toContain('ia');expect(ids('psicologia')).toContain('agenda')
  expect(menuFor('parceiro','nutricao').find(m=>m.id==='treinos')?.label).toBe('Dietas');expect(ids('nutricao')).not.toContain('meus-exercicios')
  expect(ids('educacao_fisica')).toContain('meus-exercicios');expect(ids()).toContain('treinos')
 })
 it('Ísis devolve ações de agenda',()=>{
  const r=parseIsisResponse({reply:'Feito',results:[{type:'liberar_dia',student_id:null,student_name:'Agenda',plan_id:null,status:'agenda',summary:'sáb 06/12: livres 08h–12h'},{type:'agendar',student_id:'11111111-1111-1111-1111-111111111111',student_name:'Célia',plan_id:null,status:'agendado',summary:'qui 04/12 às 07h · Aula'},{type:'xx'}]})
  expect(r.results.map(x=>x.type)).toEqual(['liberar_dia','agendar']);expect(r.results[0].student_id).toBeNull()
 })
})
import {playlistUrl} from './Brand369'
describe('vídeos em sequência',()=>{
 it('monta a playlist do YouTube',()=>{
  expect(playlistUrl(['aaaaaaaaaaa'])).toBe('https://www.youtube-nocookie.com/embed/aaaaaaaaaaa?autoplay=1&mute=1&rel=0&playsinline=1')
  expect(playlistUrl(['aaaaaaaaaaa','bbbbbbbbbbb','ccccccccccc'])).toContain('/embed/aaaaaaaaaaa?')
  expect(playlistUrl(['aaaaaaaaaaa','bbbbbbbbbbb','ccccccccccc'])).toContain('&playlist=bbbbbbbbbbb,ccccccccccc')
 })
})
