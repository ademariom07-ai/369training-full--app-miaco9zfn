// @vitest-environment jsdom
// Etapa 6: check-in automático e mensalidade recorrente.
import React,{act} from 'react'
import {createRoot,type Root} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
const api=vi.hoisted(()=>({forms:vi.fn(),overview:vi.fn(),saveForm:vi.fn(),answers:vi.fn(),pending:vi.fn(),answer:vi.fn(),fees:vi.fn(),saveFee:vi.fn(),charges:vi.fn(),setCharge:vi.fn(),pay:vi.fn()}))
vi.mock('@/lib/supabase/routineAutomation',async orig=>({...(await orig() as object),myCheckinForms:api.forms,checkinOverview:api.overview,saveCheckinForm:api.saveForm,listCheckinAnswers:api.answers,
 myPendingCheckins:api.pending,answerCheckin:api.answer,proCoachingFees:api.fees,saveCoachingFee:api.saveFee,listCoachingCharges:api.charges,setCoachingCharge:api.setCharge}))
vi.mock('@/lib/supabase/payments',async orig=>({...(await orig() as object),payCoachingFee:api.pay,takeMpReturn:()=>null,takeReturnFlag:()=>null}))
import ProRoutineAutomation,{StudentRoutineAutomation,summaryPrompt} from './RoutineAutomation'

const ST='22222222-2222-4222-8222-222222222222',PRO='33333333-3333-4333-8333-333333333333',CH='44444444-4444-4444-8444-444444444444',FORM='55555555-5555-4555-8555-555555555555'
let host:HTMLDivElement,root:Root
beforeEach(()=>{Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});Object.values(api).forEach(f=>f.mockReset())
 host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(async()=>{await act(async()=>root.unmount());host.remove()})
const norm=(t:string|null)=>(t||'').replace(/\s/g,' ')
const btn=(label:string)=>Array.from(host.querySelectorAll('button')).find(b=>norm(b.textContent).trim()===label)!
const flush=async()=>{for(let i=0;i<4;i++)await act(async()=>{await new Promise(r=>setTimeout(r,0))})}
const typeIn=async(el:HTMLInputElement|HTMLTextAreaElement,value:string)=>act(async()=>{Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value')!.set!.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}))})
const choose=async(el:HTMLSelectElement,value:string)=>act(async()=>{el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}))})
const links=[{student_id:ST,participant_name:'Sara',state:'active'}] as never
const charge={id:CH,student_id:ST,professional_id:PRO,professional_name:'Ana',month:'2026-12-01',due_on:'2026-12-15',amount_cents:25000,status:'aberta',paid_via:null,paid_at:null,late:false,can_pay_online:true,mine:false}

it('profissional cria o check-in semanal a partir do modelo e pede o resumo à Ísis',async()=>{
 api.forms.mockResolvedValue([]);api.overview.mockResolvedValueOnce([]).mockResolvedValue([{student_id:ST,student_name:'Sara',form_id:FORM,title:'Check-in semanal',period_start:'2026-12-14',answered:true,last_answer_at:'2026-12-14T12:00:00Z',unseen:1}])
 api.saveForm.mockResolvedValue(FORM)
 api.answers.mockResolvedValue([
  {id:'a2',student_id:ST,professional_name:'Ana',title:'Check-in semanal',questions:[{id:'peso',label:'Peso',type:'numero',unit:'kg'}],answers:{peso:71},period_start:'2026-12-14',created_at:'',seen:false},
  {id:'a1',student_id:ST,professional_name:'Ana',title:'Check-in semanal',questions:[{id:'peso',label:'Peso',type:'numero',unit:'kg'}],answers:{peso:72.5},period_start:'2026-12-07',created_at:'',seen:true}])
 const onIsis=vi.fn()
 await act(async()=>root.render(<ProRoutineAutomation links={links} onIsis={onIsis}/>));await flush()
 await act(async()=>btn('Check-in semanal').click())
 await choose(Array.from(host.querySelectorAll('select')).find(s=>s.querySelector('option[value="6"]'))!,'5')
 await act(async()=>btn('Salvar check-in').click());await flush()
 const sent=api.saveForm.mock.calls[0][0]
 expect(sent).toMatchObject({id:null,title:'Check-in semanal',every:'semanal',weekday:5,students:[ST],active:true})
 expect(sent.questions.length).toBe(7)
 expect(norm(host.textContent)).toContain('1 nova')
 await act(async()=>Array.from(host.querySelectorAll('button')).find(b=>norm(b.textContent).includes('Sara'))!.click());await flush()
 expect(norm(host.textContent)).toContain('71 kg(-1,5 kg)')
 await act(async()=>btn('Pedir resumo à Ísis').click())
 expect(onIsis).toHaveBeenCalledWith(summaryPrompt('Sara'))
})

it('profissional define a mensalidade e marca uma cobrança como recebida',async()=>{
 const fee={fee_id:'f',student_id:ST,student_name:'Sara',amount_cents:25000,due_day:10,starts_on:'2026-12-01',active:true,note:null,open_cents:25000,late_count:0,paid_month_cents:0,receives_online:false}
 api.forms.mockResolvedValue([]);api.overview.mockResolvedValue([]);api.fees.mockResolvedValueOnce([]).mockResolvedValue([fee]);api.saveFee.mockResolvedValue('f');api.charges.mockResolvedValue([{...charge,mine:true}]);api.setCharge.mockResolvedValue(undefined)
 await act(async()=>root.render(<ProRoutineAutomation links={links}/>));await flush()
 await act(async()=>btn('Mensalidades').click());await flush()
 await choose(Array.from(host.querySelectorAll('select')).find(s=>s.querySelector(`option[value="${ST}"]`))!,ST)
 await typeIn(host.querySelector('input[inputmode="decimal"]') as HTMLInputElement,'250,00')
 expect(norm(host.textContent)).toContain('R$ 250,00')
 await act(async()=>btn('Salvar mensalidade').click());await flush()
 expect(api.saveFee.mock.calls[0][0]).toMatchObject({student:ST,amountCents:25000,active:true})
 expect(norm(host.textContent)).toContain('Conectar Mercado Pago')
 await act(async()=>btn('Cobranças').click());await flush()
 await act(async()=>btn('Recebido').click());await flush()
 expect(api.setCharge).toHaveBeenCalledWith(CH,'recebido')
})

it('aluno responde o check-in na tela inicial e abre o pagamento da mensalidade',async()=>{
 api.pending.mockResolvedValueOnce([{form_id:FORM,title:'Check-in semanal',period_start:'2026-12-14',professional_name:'Ana',questions:[{id:'sono',label:'Sono',type:'escala'},{id:'dor',label:'Dor?',type:'sim_nao'}]}]).mockResolvedValue([])
 api.charges.mockResolvedValue([charge]);api.answer.mockResolvedValue('id');api.pay.mockRejectedValue(Error('Mercado Pago fora do ar.'))
 await act(async()=>root.render(<StudentRoutineAutomation compact/>));await flush()
 await act(async()=>btn('Responder agora').click())
 await act(async()=>btn('Enviar check-in').click())
 expect(norm(host.textContent)).toContain('Responda pelo menos uma pergunta.')
 await act(async()=>btn('8').click());await act(async()=>btn('Não').click())
 await act(async()=>btn('Enviar check-in').click());await flush()
 expect(api.answer).toHaveBeenCalledWith(FORM,{sono:8,dor:false})
 expect(norm(host.textContent)).toContain('Check-in enviado')
 expect(norm(host.textContent)).toContain('R$ 250,00 · Ana · vence em 15/12')
 await act(async()=>btn('Pagar pelo app (Pix ou cartão)').click());await flush()
 expect(api.pay).toHaveBeenCalledWith(CH)
 expect(norm(host.textContent)).toContain('Mercado Pago fora do ar.')
})

it('aluno sem nada pendente: a tela inicial não mostra nada',async()=>{
 api.pending.mockResolvedValue([]);api.charges.mockResolvedValue([])
 await act(async()=>root.render(<StudentRoutineAutomation compact/>));await flush()
 expect(host.textContent).toBe('')
})
