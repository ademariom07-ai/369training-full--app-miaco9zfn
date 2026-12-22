// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot,type Root} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
const api=vi.hoisted(()=>({overview:vi.fn(),close:vi.fn(),set:vi.fn()}))
vi.mock('@/lib/supabase/coaching',async orig=>({...(await orig() as object),proCoachingOverview:api.overview,proSessionsToClose:api.close}))
vi.mock('@/lib/supabase/agenda',async orig=>({...(await orig() as object),proSetAppointment:api.set}))
import {CoachingBoard,SessionsToClose} from './Coaching'

const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222',S='33333333-3333-4333-8333-333333333333'
let host:HTMLDivElement,root:Root
beforeEach(()=>{Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});Object.values(api).forEach(f=>f.mockReset());host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(async()=>{await act(async()=>root.unmount());host.remove()})
const btns=(t:string)=>Array.from(host.querySelectorAll('button')).filter(b=>(b.textContent||'').includes(t))
const flush=async()=>{for(let i=0;i<3;i++)await act(async()=>{await Promise.resolve()})}
const sessions=[
 {appointment_id:A,student_id:S,student_name:'Ana Lima',service_name:'Aula individual',starts_at:'2026-12-20T10:00:00Z',status:'confirmado',review_happened:false,review_rating:null,review_comment:'Ela não apareceu'},
 {appointment_id:B,student_id:S,student_name:'Ana Lima',service_name:'Aula online',starts_at:'2026-12-19T10:00:00Z',status:'confirmado',review_happened:true,review_rating:5,review_comment:null},
 {appointment_id:S,student_id:S,student_name:'Bia',service_name:'Aula',starts_at:'2026-12-18T10:00:00Z',status:'concluido',review_happened:null,review_rating:null,review_comment:null}]

it('aulas para fechar: mostra o que o aluno disse e marca concluída',async()=>{
 api.close.mockResolvedValue(sessions);api.set.mockResolvedValue(undefined)
 await act(async()=>root.render(<SessionsToClose/>));await flush()
 expect(host.textContent).toContain('2 aulas para fechar');expect(host.textContent).toContain('O aluno disse que a aula não aconteceu: “Ela não apareceu”');expect(host.textContent).toContain('★★★★★')
 expect(host.textContent).toContain('1 concluída esperando a avaliação do aluno')
 api.close.mockResolvedValue(sessions.slice(2))
 await act(async()=>btns('Concluída')[1].click());await flush()
 expect(api.set).toHaveBeenCalledWith(B,'concluido');expect(host.textContent).toContain('Nenhuma aula esperando por você')
})
it('compacto: some quando não há aula para fechar',async()=>{
 api.close.mockResolvedValue(sessions.slice(2))
 await act(async()=>root.render(<SessionsToClose compact/>));await flush()
 expect(host.textContent).toBe('')
})
it('painel por aluno: pacote, aulas do mês, avaliações e avisos',async()=>{
 api.close.mockResolvedValue([]);const onStudent=vi.fn()
 api.overview.mockResolvedValue([
  {student_id:S,student_name:'Ana Lima',package_id:A,package_name:'Personal 2x',modality:'semipresencial',sessions_month:8,sessions_done:3,sessions_reviewed:2,to_close:1,awaiting_review:1,missed_reported:1,month_rating:null,month_review_due:true,late_charges:1,last_rating:4},
  {student_id:B,student_name:'Bia',package_id:null,package_name:null,modality:null,sessions_month:null,sessions_done:0,sessions_reviewed:0,to_close:0,awaiting_review:0,missed_reported:0,month_rating:null,month_review_due:false,late_charges:0,last_rating:null}])
 await act(async()=>root.render(<CoachingBoard onStudent={onStudent}/>));await flush()
 const t=host.textContent||''
 for(const x of ['2alunos ativos','3aulas concluídas no mês','2avaliadas','1sem pacote','🔁 Personal 2x','3 de 8','Acompanhamento do mês: ainda não avaliado','1 para fechar','1 “não aconteceu”','mensalidade atrasada','Sem pacote'])expect(t).toContain(x)
 await act(async()=>btns('Escolher pacote')[0].click());expect(onStudent).toHaveBeenCalledWith(B)
})
