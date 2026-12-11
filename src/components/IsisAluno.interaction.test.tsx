// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot,type Root} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
const api=vi.hoisted(()=>({prefs:vi.fn(),match:vi.fn(),health:vi.fn(),saveHealth:vi.fn(),weekly:vi.fn(),ask:vi.fn(),plan:vi.fn(),delEvent:vi.fn(),book:vi.fn(),payOpts:vi.fn()}))
vi.mock('@/lib/supabase/isisAluno',async orig=>({...(await orig() as object),myMatchPreferences:api.prefs,matchProfessionals:api.match,myHealthCheck:api.health,
 saveHealthCheck:api.saveHealth,myWeeklyRoutines:api.weekly,askStudentIsis:api.ask}))
vi.mock('@/lib/supabase/plans',async orig=>({...(await orig() as object),myPlan:api.plan}))
vi.mock('@/lib/supabase/agenda',async orig=>({...(await orig() as object),bookAppointment:api.book}))
vi.mock('@/lib/supabase/payments',async orig=>({...(await orig() as object),myPaymentOptions:api.payOpts}))
vi.mock('@/lib/supabase/planner',async orig=>({...(await orig() as object),deletePlannerEvent:api.delEvent}))
import IsisAluno from './IsisAluno'
import {parseStudentResponse,parseWeekly} from '@/lib/supabase/isisAluno'
import {roleMenu} from './RoleHome'
import {readFileSync} from 'node:fs'
import ts from 'typescript'

type EdgeFns={normalizeEvent:(raw:unknown,today:string)=>{title:string,category:string,day:string,time:string,duration:number|null,repeat:string,until:string|null,reminders:number[],notes:string},
 bookingText:(pro:string|null,svcs:unknown[]|null)=>string,pickBooking:(raw:unknown,svcs:unknown[])=>{error?:string,day?:string,hour?:number},
 agendaText:(rows:{source:string,day:string,start_time:string|null,title:string,category:string,done:boolean,repeat:string}[])=>string}
function loadEdge():EdgeFns{
 const src=readFileSync('supabase/functions/isis-aluno/index.ts','utf8').replace(/^import .*$/gm,'')
 const code=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
 const module={exports:{} as EdgeFns}
 new Function('module','exports','Deno',code)(module,module.exports,{env:{get:()=>''},serve:()=>undefined})
 return module.exports
}

const owner='11111111-1111-4111-8111-111111111111'
const plan=(o:object)=>({audience:'aluno',tier:'basico',name:'Básico',source:'assinatura',valid_until:null,trial_ends_at:null,coefficient:1,ai_quota:10,ai_used:2,ai_credits:0,
 features:['conteudos_compra'],fee_per_service_cents:0,chosen_tier:null,can_change:false,credit_cents:100,...o})
const props={owner,canRequest:true,onRequest:vi.fn(),onChat:vi.fn(),onUpgrade:vi.fn(),onOpenTraining:vi.fn()}
let host:HTMLDivElement,root:Root
beforeEach(()=>{Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});for(const f of Object.values(api))f.mockReset();sessionStorage.clear()
 api.prefs.mockResolvedValue({city:'São Paulo',modality:null,goal:'',shift:null,mode:null});api.weekly.mockResolvedValue([]);api.health.mockResolvedValue('liberado')
 host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(async()=>{await act(async()=>root.unmount());host.remove()})
const button=(label:string)=>Array.from(host.querySelectorAll('button')).find(x=>x.textContent?.startsWith(label))!

it('aparece no menu do aluno e não no do parceiro',()=>{
 expect(roleMenu({role:'aluno',approved:false}).some(v=>v.id==='isis-aluno')).toBe(true)
 expect(roleMenu({role:'profissional',approved:true}).some(v=>v.id==='isis-aluno')).toBe(false)
})
it('no grátis mostra só a busca por compatibilidade, com nota e motivos',async()=>{
 api.plan.mockResolvedValue(plan({tier:'gratis',name:'Grátis',ai_quota:0}))
 api.match.mockResolvedValue([{professional_id:'p1',display_name:'Paula Personal',headline:'Emagrecimento',modalities:['educacao_fisica'],modes:['presencial'],city:'São Paulo',uf:'SP',
  score:88,reasons:['Atende na sua cidade','Tem horários de manhã'],rating:4.8,reviews:5,link_state:null}])
 await act(async()=>root.render(<IsisAluno {...props}/>))
 expect(host.querySelector('textarea')).toBeNull();expect(host.textContent).toContain('Conhecer os planos')
 await act(async()=>button('Manhã').click())
 await act(async()=>button('Ver quem combina comigo').click())
 expect(api.match).toHaveBeenCalledWith(expect.objectContaining({city:'São Paulo',shift:'manha'}))
 expect(host.textContent).toContain('88% compatível');expect(host.textContent).toContain('✓ Tem horários de manhã');expect(host.textContent).toContain('★ 4,8 (5)')
})
it('no Básico pede o questionário de saúde e conversa com a Ísis',async()=>{
 api.plan.mockResolvedValue(plan({}));api.health.mockResolvedValue('pendente');api.saveHealth.mockResolvedValue(undefined)
 api.ask.mockResolvedValue({reply:'Montei seu treino!',results:[{type:'treino',plan_id:'22222222-2222-4222-8222-222222222222',status:'rascunho',kind:'treino',title:'Treino A/B'}]})
 await act(async()=>root.render(<IsisAluno {...props}/>))
 expect(host.textContent).toContain('Usos de IA neste mês: 2 de 10');expect(host.textContent).not.toContain('Monta uma dieta')
 const group=host.querySelector('[aria-label="Questionário de saúde"]')!
 for(const b of Array.from(group.querySelectorAll('button')).filter(b=>b.textContent==='Não'))await act(async()=>b.click())
 await act(async()=>button('Salvar respostas').click())
 expect(api.saveHealth).toHaveBeenCalledWith(Array(7).fill(false));expect(host.querySelector('[aria-label="Questionário de saúde"]')).toBeNull()
 await act(async()=>button('Monta meu treino da semana').click())
 expect(host.textContent).toContain('Montei seu treino!');expect(host.textContent).toContain('Usar este treino')
})
it('lê só respostas no formato e rotina válida',()=>{
 const r=parseStudentResponse({reply:'ok',results:[{type:'rotina',status:'rotina',week_start:'2026-12-07',routine:{summary:'Semana boa',days:[{key:'seg',focus:'Força',training:'A',meals:'',habits:'água'},{key:'xx'}],radar:[{title:'Sono',tip:'Durma 8h'}]}},
  {type:'apagar'},{type:'dieta',plan_id:'x',status:'erro',error:'A dieta pela Ísis faz parte dos planos Pro e Premium.'}]})
 expect(r.results).toHaveLength(2);expect(r.results[0].routine?.days).toHaveLength(1);expect(r.results[1].plan_id).toBeNull()
 expect(parseWeekly({days:[]})).toBeNull()
})

it('a Ísis marca compromisso no planner e o aluno pode desfazer',async()=>{
 api.plan.mockResolvedValue(plan({}));api.delEvent.mockResolvedValue(undefined)
 api.ask.mockResolvedValue({reply:'Marquei!',results:[{type:'compromisso',plan_id:'33333333-3333-4333-8333-333333333333',status:'agendado',title:'Dentista',day:'2026-12-18',time:'15:00',reminders:[60]}]})
 await act(async()=>root.render(<IsisAluno {...props}/>))
 await act(async()=>button('Marca no meu planner').click())
 expect(host.textContent).toContain('📅 Na sua agenda: Dentista');expect(host.textContent).toContain('18/12 às 15:00 · lembrete 1 h antes')
 await act(async()=>button('Desfazer').click())
 expect(api.delEvent).toHaveBeenCalledWith('33333333-3333-4333-8333-333333333333');expect(host.textContent).toContain('Desfeito: Dentista')
})
it('lê o compromisso e a função limpa o que a IA devolve',()=>{
 const r=parseStudentResponse({reply:'ok',results:[{type:'compromisso',plan_id:'33333333-3333-4333-8333-333333333333',status:'agendado',title:'Água',day:'2026-12-12',time:'10:00',reminders:[30,99]},
  {type:'compromisso',status:'erro',error:'Faltou o dia.'}]})
 expect(r.results[0]).toMatchObject({type:'compromisso',day:'2026-12-12',time:'10:00',reminders:[30]});expect(r.results[1].status).toBe('erro')
 const {normalizeEvent,agendaText}=loadEdge()
 expect(normalizeEvent({title:' Dentista ',category:'consulta',day:'2026-12-18',time:'15:00',duration:60,repeat:'nao',until:'',reminders:[60,60,7],notes:''},'2026-12-11'))
  .toMatchObject({title:'Dentista',category:'consulta',day:'2026-12-18',time:'15:00',duration:60,until:null,reminders:[60]})
 const bad=normalizeEvent({title:'X',category:'festa',day:'2026-12-01',time:'25:00',duration:0,repeat:'anual',reminders:[30]},'2026-12-11')
 expect(bad).toMatchObject({category:'outro',day:'',time:'',duration:null,repeat:'nao',reminders:[]})
 expect(agendaText([])).toContain('nada marcado')
 expect(agendaText([{source:'atendimento',day:'2026-12-15',start_time:'09:00',title:'Avaliação',category:'consulta',done:false,repeat:'nao'}])).toContain('2026-12-15 09:00 · Avaliação (atendimento com o profissional)')
})

const PRO='44444444-4444-4444-8444-444444444444',SVC='55555555-5555-4555-8555-555555555555'
it('a Ísis propõe atendimento e só agenda quando o aluno confirma',async()=>{
 api.plan.mockResolvedValue(plan({}));api.book.mockResolvedValue({appointment_id:'66666666-6666-4666-8666-666666666666',status:'aguardando_sinal',deposit_cents:3000})
 api.payOpts.mockResolvedValue({})
 api.ask.mockResolvedValue({reply:'Achei!',results:[{type:'atendimento',plan_id:null,status:'proposto',title:'Aula individual',day:'2026-12-15',time:'07:00',
  booking:{pro_id:PRO,pro_name:'Paula',service_id:SVC,hour:7,note:'',duration_min:60,mode:'presencial',price_cents:10000,deposit_cents:3000,cancel_hours:24,payment_info:'Pix da Paula'}}]})
 await act(async()=>root.render(<IsisAluno {...props}/>))
 await act(async()=>button('Quais horários livres').click())
 expect(host.textContent).toContain('Agendar com Paula');expect(host.textContent).toContain('15/12 às 7h');expect(api.book).not.toHaveBeenCalled()
 await act(async()=>button('Confirmar agendamento').click())
 await act(async()=>{await new Promise(r=>setTimeout(r,0))})
 expect(api.book).toHaveBeenCalledWith({pro:PRO,service:SVC,day:'2026-12-15',hour:7,note:''})
 expect(host.textContent).toContain('Agendado! ✓');expect(host.textContent).toContain('Pix da Paula')
})
it('a função só aceita horário livre do serviço do contexto',()=>{
 const {bookingText,pickBooking}=loadEdge()
 const svcs=[{code:'S1',service_id:SVC,name:'Aula',duration_min:60,price_cents:10000,deposit_percent:30,mode:'presencial',cancel_hours:24,payment_info:null,slots:[{day:'2026-12-15',hours:[7,8]}]}]
 expect(bookingText(null,null)).toContain('não tem profissional vinculado');expect(bookingText('Paula',svcs)).toContain('S1 = Aula (60 min, presencial, R$ 100,00, sinal 30%')
 expect(bookingText('Paula',svcs)).toContain('2026-12-15 (ter): 7h, 8h')
 expect(pickBooking({service:'s1',day:'2026-12-15',hour:8,note:''},svcs)).toMatchObject({day:'2026-12-15',hour:8})
 expect(pickBooking({service:'S1',day:'2026-12-15',hour:9,note:''},svcs).error).toContain('não está livre')
 expect(pickBooking({service:'S9',day:'2026-12-15',hour:7,note:''},svcs).error).toBeTruthy()
})
