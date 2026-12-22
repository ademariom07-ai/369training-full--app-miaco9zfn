// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot,type Root} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
const api=vi.hoisted(()=>({pending:vi.fn(),session:vi.fn(),month:vi.fn(),pkg:vi.fn(),save:vi.fn(),list:vi.fn(),assign:vi.fn(),of:vi.fn()}))
vi.mock('@/lib/supabase/coaching',async orig=>({...(await orig() as object),myPendingReviews:api.pending,reviewSession:api.session,reviewCoachingMonth:api.month,coachingPackage:api.pkg,saveProPackage:api.save,listMyPackages:api.list,assignCoachingPackage:api.assign,packagesOf:api.of}))
import {PackageEditor,PendingReviews,ProPackages,ShowcasePackages,packageLine} from './Coaching'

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
const K='44444444-4444-4444-8444-444444444444'
const pk={package_id:K,name:'Personal 2x por semana',modality:'presencial' as const,price_cents:39000,sessions_month:8,description:'Treino ajustado toda semana',active:true,students:1}
const base={professional_id:P,professional_name:'Lais',student_id:S,modality:null,sessions_month:null,note:null,sessions_done:3,sessions_reviewed:2,month_rating:null,month_review_open:false,package_id:null,package_name:null,price_cents:null}
const setVal=async(el:HTMLInputElement|HTMLTextAreaElement,v:string)=>{const proto=el instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype
 await act(async()=>{Object.getOwnPropertyDescriptor(proto,'value')!.set!.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}))})}
it('profissional cria o próprio pacote com nome e preço',async()=>{
 api.list.mockResolvedValue([]);api.save.mockResolvedValue(K)
 await act(async()=>root.render(<ProPackages/>));await flush()
 expect(host.textContent).toContain('Você ainda não tem pacotes')
 await act(async()=>btn('Novo pacote').click())
 const inputs=host.querySelectorAll('input')
 await setVal(inputs[0],'Consultoria online');await act(async()=>btn('💻 Online').click())
 await setVal(host.querySelectorAll('input')[1],'199,90');await setVal(host.querySelectorAll('input')[2],'4')
 api.list.mockResolvedValue([{...pk,name:'Consultoria online',modality:'online',price_cents:19990,sessions_month:4}])
 await act(async()=>btn('Salvar pacote').click());await flush()
 expect(api.save).toHaveBeenCalledWith({id:null,name:'Consultoria online',modality:'online',price_cents:19990,sessions:4,description:'',active:true})
 expect(host.textContent).toContain('Pacote criado');expect(host.textContent).toContain('Consultoria online');expect((host.textContent||'').replace(/\s/g,' ')).toContain('R$ 199,90/mês')
})
it('vitrine mostra os pacotes do profissional',async()=>{
 api.of.mockResolvedValue([pk,{...pk,package_id:P,name:'Só planilha',modality:'offline',price_cents:null,sessions_month:null,description:null}])
 await act(async()=>root.render(<ShowcasePackages pro={P}/>));await flush()
 expect(host.textContent).toContain('Personal 2x por semana');expect(host.textContent).toContain('8 aulas por mês');expect(host.textContent).toContain('Valor a combinar');expect(host.textContent).toContain('sem aulas')
})
it('na ficha, escolhe um dos pacotes e liga a mensalidade',async()=>{
 api.pkg.mockResolvedValue(base);api.list.mockResolvedValue([pk]);api.assign.mockResolvedValue(undefined)
 await act(async()=>root.render(<PackageEditor studentId={S} name="Ana Lima"/>));await flush()
 expect(host.textContent).toContain('Pacote de Ana');expect(host.textContent).toContain('3 aulas concluídas, 2 avaliadas por Ana')
 await act(async()=>btn('Personal 2x por semana').click())
 const box=host.querySelector('input[type=checkbox]') as HTMLInputElement;await act(async()=>box.click())
 api.pkg.mockResolvedValue({...base,modality:'presencial',sessions_month:8,package_id:K,package_name:'Personal 2x por semana',price_cents:39000})
 await act(async()=>btn('Salvar pacote').click());await flush()
 expect(api.assign).toHaveBeenCalledWith({student:S,package:K,note:'',feeDueDay:10});expect(host.textContent).toContain('mensalidade ligada')
 expect(host.textContent).toContain('Atual: 🏋️ Personal 2x por semana · 3 de 8 aulas neste mês')
 expect(packageLine({...base,modality:'offline',sessions_done:0})).toBe('📋 Pacote offline')
})
it('sem pacotes criados, a ficha leva para Meus pacotes',async()=>{
 api.pkg.mockResolvedValue(base);api.list.mockResolvedValue([]);const onPackages=vi.fn()
 await act(async()=>root.render(<PackageEditor studentId={S} name="Ana" onPackages={onPackages}/>));await flush()
 await act(async()=>btn('Abrir Meus pacotes').click());expect(onPackages).toHaveBeenCalled()
})
