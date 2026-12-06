// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot,type Root} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
const api=vi.hoisted(()=>({appts:vi.fn(),opts:vi.fn(),full:vi.fn(),dep:vi.fn(),stmt:vi.fn(),book:vi.fn()}))
vi.mock('@/lib/supabase/agenda',async orig=>({...(await orig() as object),myAppointments:api.appts}))
vi.mock('@/lib/supabase/payments',async orig=>({...(await orig() as object),myPaymentOptions:api.opts,payClass:api.full,payDeposit:api.dep,payBooking:api.book,myPaymentStatement:api.stmt,takeReturnFlag:()=>null}))
import {MyAppointments,Statement} from './Agenda'

let host:HTMLDivElement,root:Root
beforeEach(()=>{Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});for(const f of Object.values(api))f.mockReset()
 host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(async()=>{await act(async()=>root.unmount());host.remove()})
const norm=(t:string|null)=>(t||'').replace(/\s/g,' ')
const future=(h:number)=>new Date(Date.now()+h*3600e3).toISOString()
const base={professional_id:'p',professional_name:'Paula',mode:'presencial',note:null,cancel_reason:null,cancel_hours:24,payment_info:null}

it('aluno paga a aula inteira, o restante depois do sinal, e vê aula paga',async()=>{
 api.appts.mockResolvedValue([
  {...base,appointment_id:'a1',service_name:'Treino',starts_at:future(48),ends_at:future(49),price_cents:15000,deposit_cents:7500,status:'aguardando_sinal'},
  {...base,appointment_id:'a2',service_name:'Avaliação',starts_at:future(72),ends_at:future(73),price_cents:10000,deposit_cents:5000,status:'confirmado'},
  {...base,appointment_id:'a3',service_name:'Yoga',starts_at:future(96),ends_at:future(97),price_cents:8000,deposit_cents:0,status:'confirmado'}])
 api.opts.mockResolvedValue({
  a1:{appointment_id:'a1',can_pay_online:true,paid:false,pending_url:null,can_pay_full:true,full_cents:15000,paid_cents:0},
  a2:{appointment_id:'a2',can_pay_online:false,paid:true,pending_url:null,can_pay_full:true,full_cents:5000,paid_cents:5000},
  a3:{appointment_id:'a3',can_pay_online:false,paid:false,pending_url:null,can_pay_full:false,full_cents:0,paid_cents:8000}})
 api.full.mockResolvedValue(undefined)
 await act(async()=>root.render(<MyAppointments owner="u"/>))
 const t=norm(host.textContent)
 expect(t).toContain('Pagar sinal de R$ 75,00');expect(t).toContain('Pagar a aula inteira: R$ 150,00');expect(t).toContain('✓ Sinal pago (R$ 50,00)');expect(t).toContain('Pagar o restante: R$ 50,00');expect(t).toContain('✓ Aula paga')
 await act(async()=>Array.from(host.querySelectorAll('button')).find(b=>norm(b.textContent).startsWith('Pagar o restante'))!.click())
 expect(api.full).toHaveBeenCalledWith('a2');expect(api.dep).not.toHaveBeenCalled()
})
it('parceiro sem Mercado Pago: aluno paga o sinal inteiro pelo app (via 369)',async()=>{
 api.appts.mockResolvedValue([{...base,appointment_id:'b1',service_name:'Treino',starts_at:future(48),ends_at:future(49),price_cents:10000,deposit_cents:3000,status:'aguardando_sinal',payment_info:'PIX: chave@x.com'}])
 api.opts.mockResolvedValue({b1:{appointment_id:'b1',can_pay_online:false,paid:false,pending_url:null,can_pay_full:false,full_cents:10000,paid_cents:0,booking_fee_cents:100,booking_due:true,partner_online:false,advance_cents:3000}})
 api.book.mockResolvedValue(undefined)
 await act(async()=>root.render(<MyAppointments owner="u"/>))
 const t=norm(host.textContent)
 expect(t).toContain('Falta o sinal de R$ 30,00');expect(t).toContain('+1 ponto');expect(t).not.toContain('PIX: chave@x.com')
 await act(async()=>Array.from(host.querySelectorAll('button')).find(b=>norm(b.textContent).startsWith('Pagar sinal de R$ 30'))!.click())
 expect(api.book).toHaveBeenCalledWith('b1');expect(api.dep).not.toHaveBeenCalled()
})
it('parceiro vê o extrato com taxa da 369 e líquido',async()=>{
 api.stmt.mockResolvedValue([
  {payment_id:'1',paid_at:'2026-12-02T15:00:00Z',student_name:'Ana',service_name:'Treino',starts_at:'2026-12-03T10:00:00Z',kind:'aula',status:'pago',amount_cents:15000,fee_cents:200,net_cents:14800},
  {payment_id:'2',paid_at:'2026-12-01T15:00:00Z',student_name:'Bia',service_name:'Treino',starts_at:'2026-12-03T10:00:00Z',kind:'sinal',status:'pago',amount_cents:5000,fee_cents:200,net_cents:4800},
  {payment_id:'3',paid_at:'2026-12-01T12:00:00Z',student_name:'Caio',service_name:'Treino',starts_at:'2026-12-03T10:00:00Z',kind:'sinal',status:'estornado',amount_cents:5000,fee_cents:200,net_cents:4800}])
 await act(async()=>root.render(<Statement/>))
 const t=norm(host.textContent)
 expect(t).toContain('Alunos pagaramR$ 200,00');expect(t).toContain('Taxa 369− R$ 4,00');expect(t).toContain('Você recebeuR$ 196,00');expect(t).toContain('Treino · aula');expect(t).toContain('(estornado)')
 expect(api.stmt).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-01$/))
})
