// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot,type Root} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
const api=vi.hoisted(()=>({publish:vi.fn(),apps:vi.fn(),checkins:vi.fn(),charges:vi.fn()}))
vi.mock('@/lib/supabase/routines',async orig=>({...(await orig() as object),publishRoutine:api.publish,hasWorkoutDraft:()=>false}))
vi.mock('@/lib/supabase/agenda',async orig=>({...(await orig() as object),myAppointments:api.apps}))
vi.mock('@/lib/supabase/routineAutomation',async orig=>({...(await orig() as object),myPendingCheckins:api.checkins,listCoachingCharges:api.charges}))
import {CoachingSummary,MyPlans,OriginBadge,TodayCard,nextTrainingDay} from './StudentTraining'
import type {Routine} from '@/lib/supabase/routines'

const plan=(o:Partial<Routine>):Routine=>({plan_id:'p1',student_id:'s',student_name:'Ana',author_id:'pro',author_name:'Lais Trevizam',kind:'treino',source:'profissional',status:'publicado',title:'Peito e tríceps',notes:null,
 structure:{days:[{key:'ter',name:'Treino A',items:[{name:'Supino',sets:3,reps:'10',rest:'60s',load:'',video:null,notes:''},{name:'Tríceps',sets:3,reps:'12',rest:'60s',load:'',video:null,notes:''}]},{key:'qui',name:'Treino B',items:[]}]},
 updated_at:'2026-12-01',published_at:'2026-12-01',mine:false,can_review:false,...o})
let host:HTMLDivElement,root:Root
beforeEach(()=>{Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date('2026-12-22T15:00:00Z'))
 Object.values(api).forEach(f=>f.mockReset());host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.useRealTimers()})
const btn=(t:string)=>Array.from(host.querySelectorAll('button')).find(b=>(b.textContent||'').includes(t))!
const flush=async()=>{for(let i=0;i<3;i++)await act(async()=>{await Promise.resolve()})}

it('selo mostra de onde vem o plano',async()=>{
 await act(async()=>root.render(<><OriginBadge routine={plan({source:'ia_profissional'})}/><OriginBadge routine={plan({source:'ia_aluno'})}/></>))
 expect(host.textContent).toContain('Do seu profissional · Lais Trevizam (com apoio de IA)');expect(host.textContent).toContain('Feito por você com a Ísis')
})
it('card Hoje traz o treino do dia com o botão no topo; no descanso mostra o próximo',async()=>{
 const onStart=vi.fn()
 await act(async()=>root.render(<TodayCard routine={plan({})} logs={[]} onStart={onStart}/>))
 expect(host.textContent).toContain('Hoje · Ter');expect(host.textContent).toContain('Treino A');expect(host.textContent).toContain('2 exercícios')
 await act(async()=>btn('Começar treino de hoje').click());expect(onStart.mock.calls[0][0].name).toBe('Treino A')
 await act(async()=>root.render(<TodayCard routine={plan({})} logs={[{day_key:'ter',done_on:'2026-12-22'}]} onStart={onStart}/>))
 expect(host.textContent).toContain('Você já treinou hoje')
 const p=plan({structure:{days:[{key:'qui',name:'Treino B',items:[]}]}})
 await act(async()=>root.render(<TodayCard routine={p} logs={[]} onStart={onStart}/>))
 expect(host.textContent).toContain('dia de descanso');expect(host.textContent).toContain('Quinta · Treino B')
 expect(nextTrainingDay([{key:'seg',name:'A',items:[]}],'sab')?.key).toBe('seg')
})
it('meus planos: rascunho da Ísis vai para revisão do profissional',async()=>{
 api.publish.mockResolvedValue('revisao');const onChanged=vi.fn(),onIsis=vi.fn()
 const rows=[plan({}),plan({plan_id:'p2',source:'ia_aluno',status:'rascunho',mine:true,title:'Treino da Ísis'}),plan({plan_id:'p3',source:'ia_aluno',status:'revisao',mine:true,title:'Outro'})]
 await act(async()=>root.render(<MyPlans rows={rows} kind="treino" active={rows[0]} onChanged={onChanged} onIsis={onIsis} onForm={()=>undefined}/>))
 expect(host.textContent).toContain('Em uso: Peito e tríceps');expect(host.textContent).toContain('com o seu profissional para revisão');expect(host.textContent).toContain('rascunho, ainda não usado')
 await act(async()=>btn('Usar este').click());await flush()
 expect(api.publish).toHaveBeenCalledWith('p2');expect(host.textContent).toContain('foi para o seu profissional revisar');expect(onChanged).toHaveBeenCalled()
 await act(async()=>btn('Pedir treino à Ísis').click());expect(onIsis).toHaveBeenCalled()
})
it('meu acompanhamento junta aula, check-in e mensalidade',async()=>{
 api.apps.mockResolvedValue([{appointment_id:'a',professional_id:'pro',professional_name:'Lais',service_name:'Aula individual',mode:'presencial',starts_at:'2026-12-23T10:00:00Z',ends_at:'2026-12-23T11:00:00Z',price_cents:10000,deposit_cents:0,status:'confirmado',note:null,cancel_reason:null,cancel_hours:24,payment_info:null}])
 api.checkins.mockResolvedValue([{form_id:'f',title:'Check-in semanal',questions:[],period_start:'2026-12-21',professional_name:'Lais'}])
 api.charges.mockResolvedValue([{id:'c',student_id:'s',professional_id:'pro',professional_name:'Lais',month:'2026-12-01',due_on:'2026-12-28',amount_cents:25000,status:'aberta',paid_via:null}])
 const onOpen=vi.fn()
 await act(async()=>root.render(<CoachingSummary proName="Lais Trevizam" onOpen={onOpen}/>));await flush()
 expect(host.textContent).toContain('Meu acompanhamento · Lais Trevizam');expect(host.textContent).toContain('07:00');expect(host.textContent).toContain('Check-in semanal');expect((host.textContent||'').replace(/\s/g,' ')).toContain('R$ 250,00')
 await act(async()=>btn('Responder').click());expect(onOpen).toHaveBeenCalledWith('checkin')
 api.apps.mockResolvedValue([]);api.checkins.mockResolvedValue([]);api.charges.mockResolvedValue([])
 await act(async()=>root.unmount());root=createRoot(host)
 await act(async()=>root.render(<CoachingSummary proName={null} onOpen={onOpen}/>));await flush()
 await act(async()=>btn('Encontrar profissionais').click());expect(onOpen).toHaveBeenCalledWith('profissionais')
})
