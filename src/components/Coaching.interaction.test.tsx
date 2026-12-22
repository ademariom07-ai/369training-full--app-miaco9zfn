// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot,type Root} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
const api=vi.hoisted(()=>({pending:vi.fn(),session:vi.fn(),month:vi.fn(),pkg:vi.fn(),save:vi.fn()}))
vi.mock('@/lib/supabase/coaching',async orig=>({...(await orig() as object),myPendingReviews:api.pending,reviewSession:api.session,reviewCoachingMonth:api.month,coachingPackage:api.pkg,saveCoachingPackage:api.save}))
import {PackageEditor,PendingReviews,packageLine} from './Coaching'

const A='11111111-1111-4111-8111-111111111111',P='22222222-2222-4222-8222-222222222222',S='33333333-3333-4333-8333-333333333333'
let host:HTMLDivElement,root:Root
beforeEach(()=>{Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});Object.values(api).forEach(f=>f.mockReset());host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(async()=>{await act(async()=>root.unmount());host.remove()})
const btn=(t:string)=>Array.from(host.querySelectorAll('button')).find(b=>(b.textContent||'').includes(t)||b.getAttribute('aria-label')===t)!
const flush=async()=>{for(let i=0;i<3;i++)await act(async()=>{await Promise.resolve()})}

it('aluno avalia a aula com estrelas e o card some',async()=>{
 api.pending.mockResolvedValue([{kind:'aula',ref:A,professional_id:P,professional_name:'Lais Trevizam',title:'Aula individual',starts_at:'2026-12-22T10:00:00Z',month:null}])
 api.session.mockResolvedValue(undefined)
 await act(async()=>root.render(<PendingReviews/>));await flush()
 expect(host.textContent).toContain('Como foi a aula com Lais?')
 expect(btn('Enviar avaliação').disabled).toBe(true)
 await act(async()=>btn('5 estrelas').click());expect(host.textContent).toContain('Excelente')
 await act(async()=>btn('Enviar avaliação').click());await flush()
 expect(api.session).toHaveBeenCalledWith(A,true,5,'');expect(host.textContent).toContain('conta pontos para você e para Lais');expect(host.textContent).not.toContain('Como foi a aula')
})
it('aula que não aconteceu e avaliação do mês',async()=>{
 api.pending.mockResolvedValue([{kind:'aula',ref:A,professional_id:P,professional_name:'Lais',title:'Aula',starts_at:'2026-12-22T10:00:00Z',month:null},{kind:'mes',ref:P,professional_id:P,professional_name:'Lais',title:'Acompanhamento do mês',starts_at:null,month:'2026-12-01'}])
 api.session.mockResolvedValue(undefined);api.month.mockResolvedValue(undefined)
 await act(async()=>root.render(<PendingReviews/>));await flush()
 await act(async()=>btn('A aula não aconteceu').click());await act(async()=>btn('Confirmar: não aconteceu').click());await flush()
 expect(api.session).toHaveBeenCalledWith(A,false,null,'');expect(host.textContent).toContain('Avisamos Lais que a aula não aconteceu')
 expect(host.textContent).toContain('acompanhamento com Lais neste mês')
 await act(async()=>btn('4 estrelas').click());await act(async()=>btn('Enviar avaliação').click());await flush()
 expect(api.month).toHaveBeenCalledWith(P,4,'')
})
it('nada pendente: não mostra nada',async()=>{
 api.pending.mockResolvedValue([])
 await act(async()=>root.render(<PendingReviews/>));await flush()
 expect(host.textContent).toBe('')
})
it('profissional define o pacote do aluno',async()=>{
 const base={professional_id:P,professional_name:'Lais',student_id:S,modality:null,sessions_month:null,note:null,sessions_done:3,sessions_reviewed:2,month_rating:null,month_review_open:false}
 api.pkg.mockResolvedValue(base);api.save.mockResolvedValue(undefined)
 await act(async()=>root.render(<PackageEditor studentId={S} name="Ana Lima"/>));await flush()
 expect(host.textContent).toContain('Pacote de Ana');expect(host.textContent).toContain('3 aulas concluídas, 2 avaliadas por Ana')
 await act(async()=>btn('Semipresencial').click())
 const inputs=host.querySelectorAll('input');const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!
 await act(async()=>{set.call(inputs[0],'8');inputs[0].dispatchEvent(new Event('input',{bubbles:true}))})
 api.pkg.mockResolvedValue({...base,modality:'semipresencial',sessions_month:8})
 await act(async()=>btn('Salvar pacote').click());await flush()
 expect(api.save).toHaveBeenCalledWith({student:S,modality:'semipresencial',sessions:8,note:''});expect(host.textContent).toContain('Pacote salvo')
 expect(packageLine({...base,modality:'semipresencial',sessions_month:8})).toBe('🔁 Pacote semipresencial · 3 de 8 aulas neste mês')
 expect(packageLine({...base,modality:'offline',sessions_done:0})).toBe('📋 Pacote offline')
})
