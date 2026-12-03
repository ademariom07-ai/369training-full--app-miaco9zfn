// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot,type Root} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
const api=vi.hoisted(()=>({prefs:vi.fn(),match:vi.fn(),health:vi.fn(),saveHealth:vi.fn(),weekly:vi.fn(),ask:vi.fn(),plan:vi.fn()}))
vi.mock('@/lib/supabase/isisAluno',async orig=>({...(await orig() as object),myMatchPreferences:api.prefs,matchProfessionals:api.match,myHealthCheck:api.health,
 saveHealthCheck:api.saveHealth,myWeeklyRoutines:api.weekly,askStudentIsis:api.ask}))
vi.mock('@/lib/supabase/plans',async orig=>({...(await orig() as object),myPlan:api.plan}))
import IsisAluno from './IsisAluno'
import {parseStudentResponse,parseWeekly} from '@/lib/supabase/isisAluno'
import {roleMenu} from './RoleHome'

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
