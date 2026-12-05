// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot,type Root} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
const api=vi.hoisted(()=>({myPlan:vi.fn(),listPlans:vi.fn(),myOrders:vi.fn(),choose:vi.fn(),subscribe:vi.fn(),buy:vi.fn()}))
vi.mock('@/lib/supabase/plans',async orig=>({...(await orig() as object),myPlan:api.myPlan,listPlans:api.listPlans,myOrders:api.myOrders,choosePartnerPlan:api.choose,subscribe:api.subscribe,buyCredits:api.buy,forgetPlan:vi.fn()}))
vi.mock('@/lib/supabase/payments',()=>({takeReturnFlag:()=>null,takeMpReturn:()=>null,confirmMpReturn:async()=>{}}))
import MyPlanView,{PlanGate} from './Plans'
import {daysLeft,parseCents} from '@/lib/supabase/plans'
const owner='11111111-1111-4111-8111-111111111111'
const base={audience:'aluno',tier:'basico',name:'Básico',source:'assinatura',valid_until:'2027-01-01T00:00:00Z',trial_ends_at:null,coefficient:1,ai_quota:10,ai_used:4,ai_credits:2,features:['conteudos_compra'],fee_per_service_cents:0,chosen_tier:null,can_change:true,credit_cents:100}
const plan=(tier:string,o:object={})=>({audience:'aluno',tier,name:tier,description:'',coefficient:1,price_month_cents:1000,price_year_cents:10000,fee_per_service_cents:0,fixed_services:null,ai_quota:10,features:[],active:true,sort:1,...o})
let host:HTMLDivElement,root:Root
beforeEach(()=>{Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});for(const f of Object.values(api))f.mockReset();api.myOrders.mockResolvedValue([]);host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(async()=>{await act(async()=>root.unmount());host.remove()})
const button=(label:string)=>Array.from(host.querySelectorAll('button')).find(x=>x.textContent?.includes(label))!

it('aluno vê uso de IA e assina um plano',async()=>{
 api.myPlan.mockResolvedValue(base);api.listPlans.mockResolvedValue([plan('gratis',{price_month_cents:0}),plan('basico'),plan('pro',{price_month_cents:2000})])
 await act(async()=>root.render(<MyPlanView owner={owner}/>))
 expect(host.textContent).toContain('Usos de IA neste mês: 4 de 10');expect(host.textContent).toContain('2 extra(s)');expect(host.textContent).not.toContain('gratis')
 // Depois de abrir o pagamento a página sai do app, então os botões ficam travados.
 await act(async()=>button('5 por').click());expect(api.buy).toHaveBeenCalledWith(5);expect(button('1 por').disabled).toBe(true)
 await act(async()=>root.render(<MyPlanView key="2" owner={owner}/>))
 await act(async()=>Array.from(host.querySelectorAll('article')).find(a=>a.textContent?.includes('pro'))!.querySelector('button')!.click())
 expect(api.subscribe).toHaveBeenCalledWith('pro','mensal')
})
it('parceiro escolhe plano por serviço; troca bloqueada fora dos dias 1 a 3',async()=>{
 vi.spyOn(window,'confirm').mockReturnValue(true)
 api.myPlan.mockResolvedValue({...base,audience:'parceiro',tier:'pro',source:'escolhido',chosen_tier:'pro',can_change:false})
 api.listPlans.mockResolvedValue([plan('basico',{audience:'parceiro',price_month_cents:0,fee_per_service_cents:100}),plan('pro',{audience:'parceiro',price_month_cents:0,fee_per_service_cents:200})])
 await act(async()=>root.render(<MyPlanView owner={owner}/>))
 expect(button('Escolher este plano').disabled).toBe(true);expect(host.textContent).toContain('Trocas de plano do dia 1 ao dia 3')
 expect(button('Plano atual').disabled).toBe(true)
})
it('bloqueia recurso fora do plano e libera quando o plano tem',async()=>{
 const up=vi.fn()
 api.myPlan.mockResolvedValue(base)
 await act(async()=>root.render(<PlanGate feature="agenda" onUpgrade={up}><p>agenda aberta</p></PlanGate>))
 expect(host.textContent).not.toContain('agenda aberta');await act(async()=>button('Ver planos').click());expect(up).toHaveBeenCalled()
 api.myPlan.mockResolvedValue({...base,features:['agenda']})
 await act(async()=>root.render(<PlanGate key="2" feature="agenda" onUpgrade={up}><p>agenda aberta</p></PlanGate>))
 expect(host.textContent).toContain('agenda aberta')
})
it('valores e dias',()=>{
 expect(parseCents('10,00')).toBe(1000);expect(parseCents('1.500')).toBe(150000);expect(parseCents('abc')).toBeNull()
 expect(daysLeft('2026-12-10T00:00:00Z',Date.parse('2026-12-02T00:00:00Z'))).toBe(8);expect(daysLeft(null)).toBeNull()
})
