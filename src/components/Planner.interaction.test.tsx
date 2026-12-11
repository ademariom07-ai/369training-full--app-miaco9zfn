// @vitest-environment jsdom
// Planner do aluno (SQL 77): calendário com contagem, lista do dia, marcar feito e novo compromisso com lembrete.
import {act} from 'react'
import {createRoot,type Root} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
const api=vi.hoisted(()=>({list:vi.fn(),save:vi.fn(),del:vi.fn(),done:vi.fn(),settings:vi.fn(),saveSettings:vi.fn()}))
vi.mock('@/lib/supabase/planner',()=>({myPlanner:api.list,savePlannerEvent:api.save,deletePlannerEvent:api.del,setPlannerDone:api.done,plannerSettings:api.settings,savePlannerSettings:api.saveSettings}))
vi.mock('@/lib/supabase/push',()=>({pushSupport:()=>({ok:false}),currentSubscription:async()=>null,enablePush:async()=>undefined}))
vi.mock('@/lib/supabase/agenda',async orig=>({...(await orig() as object),spToday:()=>'2026-12-11'}))
import Planner from './Planner'

let host:HTMLDivElement,root:Root
beforeEach(()=>{Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});Object.values(api).forEach(f=>f.mockReset());api.settings.mockResolvedValue({appt_reminders:[],sound:'sino'})
 host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(async()=>{await act(async()=>root.unmount());host.remove()})
const norm=(t:string|null)=>(t||'').replace(/\s/g,' ')
const btn=(label:string)=>Array.from(host.querySelectorAll('button')).find(b=>norm(b.textContent).trim().startsWith(label)||b.getAttribute('aria-label')?.startsWith(label))!
const flush=async()=>{for(let i=0;i<4;i++)await act(async()=>{await new Promise(r=>setTimeout(r,0))})}
const base={duration_min:null,notes:null,reminders:[],repeat:'nao',repeat_until:null,base_day:null,detail:null,done:false}
const items=[
 {...base,ref:'00000000-0000-4000-8000-000000000001',source:'compromisso',day:'2026-12-11',start_time:'18:00',title:'Dentista',category:'saude',reminders:[30],base_day:'2026-12-11'},
 {...base,ref:'00000000-0000-4000-8000-000000000002',source:'atendimento',day:'2026-12-11',start_time:'07:00',title:'Avaliação física',category:'consulta',detail:'Pedro|confirmado|presencial'},
 {...base,ref:'00000000-0000-4000-8000-000000000003',source:'treino',day:'2026-12-15',start_time:null,title:'Treino A',category:'treino',repeat:'semanal',detail:'Plano'},
]

it('mostra quantos faltam no dia, abre o dia e marca feito (o número diminui)',async()=>{
 api.list.mockResolvedValue(items);api.done.mockResolvedValue(undefined)
 await act(async()=>root.render(<Planner owner="u1"/>));await flush()
 expect(api.list).toHaveBeenCalledWith('2026-11-29','2027-01-09')
 expect(host.textContent).toContain('dezembro 2026')
 const day11=host.querySelector('[aria-label^="sexta-feira, 11 de dezembro"]')!
 expect(day11.getAttribute('aria-label')).toContain('2 de 2 pendente(s)')
 const list=norm(host.textContent);expect(list.indexOf('07:00')).toBeLessThan(list.indexOf('18:00'));expect(list).toContain('Atendimento com Pedro');expect(list).toContain('30 min antes')
 await act(async()=>btn('Marcar Dentista como feito').click());await flush()
 expect(api.done).toHaveBeenCalledWith(items[0].ref,'2026-12-11',true)
 expect(host.querySelector('[aria-label^="sexta-feira, 11 de dezembro"]')!.getAttribute('aria-label')).toContain('1 de 2 pendente(s)')
 await act(async()=>(host.querySelector('[aria-label^="terça-feira, 15 de dezembro"]') as HTMLButtonElement).click())
 expect(host.textContent).toContain('Registre o treino em “Meu treino”')
 await act(async()=>btn('Próximo mês').click());await flush()
 expect(host.textContent).toContain('janeiro 2027');expect(api.list).toHaveBeenLastCalledWith('2026-12-27','2027-02-06')
})

it('cria compromisso com horário e lembretes',async()=>{
 api.list.mockResolvedValue([]);api.save.mockResolvedValue('id')
 await act(async()=>root.render(<Planner owner="u1"/>));await flush()
 await act(async()=>btn('Novo compromisso').click())
 const set=(el:HTMLInputElement|HTMLTextAreaElement,v:string)=>{const proto=Object.getPrototypeOf(el);Object.getOwnPropertyDescriptor(proto,'value')!.set!.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}))}
 await act(async()=>set(host.querySelector('input[maxlength="80"]') as HTMLInputElement,'Nutricionista'))
 await act(async()=>set(host.querySelector('input[type="time"]') as HTMLInputElement,'15:30'))
 const boxes=Array.from(host.querySelectorAll('input[type="checkbox"]')) as HTMLInputElement[]
 await act(async()=>boxes[0].click())
 await act(async()=>btn('Salvar').click());await flush()
 expect(api.save).toHaveBeenCalledWith(expect.objectContaining({title:'Nutricionista',day:'2026-12-11',time:'15:30',reminders:[30,120]}))
})
