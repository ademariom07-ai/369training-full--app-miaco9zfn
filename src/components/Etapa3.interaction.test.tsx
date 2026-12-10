// @vitest-environment jsdom
// Etapa 3: "Meu jeito de prescrever", Minha academia, divisão A–F, ênfase muscular e arrastar/mover exercícios.
import React,{act} from 'react'
import {createRoot,type Root} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
const api=vi.hoisted(()=>({read:vi.fn(),save:vi.fn(),gyms:vi.fn(),gen:vi.fn(),list:vi.fn(),saveRoutine:vi.fn()}))
vi.mock('@/lib/supabase/prescriptionStyle',async orig=>({...(await orig() as object),readStyle:api.read,saveStyle:api.save,saveGyms:api.gyms}))
vi.mock('@/lib/supabase/aiRoutine',async orig=>({...(await orig() as object),generateRoutine:api.gen}))
vi.mock('@/lib/supabase/routines',async orig=>({...(await orig() as object),listRoutines:api.list,saveRoutine:api.saveRoutine}))
vi.mock('@/lib/supabase/exerciseLibrary',async orig=>({...(await orig() as object),useExerciseLibrary:()=>[]}))
import AiRoutine from './AiRoutine'
import {RoutineEditor} from './Routines'
import type {ParticipantLink} from '@/lib/supabase/participantLinks'

const ST='22222222-2222-4222-8222-222222222222'
const links=[{student_id:ST,professional_id:'p',state:'active',version:1,requested_at:'',accepted_at:'',revoked_at:null,participant_name:'Beatriz Lima'}] as unknown as ParticipantLink[]
let host:HTMLDivElement,root:Root
beforeEach(()=>{Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});Object.values(api).forEach(f=>f.mockReset())
 host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(async()=>{await act(async()=>root.unmount());host.remove()})
const norm=(t:string|null)=>(t||'').replace(/\s/g,' ')
const btn=(label:string)=>Array.from(host.querySelectorAll('button')).find(b=>norm(b.textContent).trim()===label||b.getAttribute('aria-label')===label)!
const click=async(label:string)=>act(async()=>btn(label).click())
const flush=()=>act(async()=>{await new Promise(r=>setTimeout(r,0))})
const typeIn=async(el:HTMLInputElement|HTMLTextAreaElement,value:string)=>act(async()=>{const proto=el instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype
 Object.getOwnPropertyDescriptor(proto,'value')!.set!.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}))})
const choose=async(el:HTMLSelectElement,value:string)=>act(async()=>{el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}))})
const selectByLabel=(label:string)=>Array.from(host.querySelectorAll('label')).find(l=>norm(l.textContent).startsWith(label))!.querySelector('select') as HTMLSelectElement

it('profissional: objetivo técnico, divisão, ênfase, minha academia e seguir meu jeito',async()=>{
 api.read.mockResolvedValue({rules:'Sempre mobilidade',favorites:['Prancha'],avoid:['Levantamento terra'],gyms:[{name:'Academia Centro',equipment:'Leg press; Halteres até 30 kg'}],models:[]})
 api.gen.mockRejectedValue(Error('parar aqui'));api.gyms.mockResolvedValue(undefined)
 await act(async()=>root.render(<AiRoutine owner="p" role="profissional" links={links} onOpenPlans={()=>{}}/>));await flush()
 expect(norm(host.textContent)).toContain('Meu jeito de prescrever: regras, 1 preferidos, 1 que não usa, 0 modelos.')
 await choose(selectByLabel('Objetivo técnico'),'Hipertrofia')
 // Divisão ABC com 3 dias (padrão seg/qua/sex): mostra o rodízio.
 await choose(selectByLabel('Divisão do treino'),'ABC')
 expect(norm(host.textContent)).toContain('Seg: A · Qua: B · Sex: C')
 // ABCD com 3 dias: avisa e não gera.
 await choose(selectByLabel('Divisão do treino'),'ABCD')
 expect(norm(host.textContent)).toContain('Escolha pelo menos 4 dias para a divisão ABCD.')
 await act(async()=>host.querySelector('form')!.requestSubmit());expect(api.gen).not.toHaveBeenCalled()
 await choose(selectByLabel('Divisão do treino'),'AB')
 await click('Glúteos')
 await choose(selectByLabel('Minha academia'),'Academia Centro')
 expect((Array.from(host.querySelectorAll('input')).find(i=>i.placeholder.startsWith('Ex.: halteres de 5 kg')) as HTMLInputElement).value).toBe('Leg press; Halteres até 30 kg')
 expect((Array.from(host.querySelectorAll('input[type=checkbox]'))[0] as HTMLInputElement).checked).toBe(true)
 await act(async()=>host.querySelector('form')!.requestSubmit());await flush()
 expect(api.gen).toHaveBeenCalledWith('treino',ST,expect.objectContaining({goal:'Hipertrofia',split:'AB',emphasis:['Glúteos'],use_style:true,equipment:'Leg press; Halteres até 30 kg',parq:undefined}))
 // Salvar os equipamentos atuais como nova academia.
 await click('Salvar como "Minha academia"')
 await typeIn(Array.from(host.querySelectorAll('input')).find(i=>i.placeholder==='Ex.: Academia do condomínio') as HTMLInputElement,'Studio Norte')
 await click('Salvar');await flush()
 expect(api.gyms).toHaveBeenCalledWith([{name:'Academia Centro',equipment:'Leg press; Halteres até 30 kg'},{name:'Studio Norte',equipment:'Leg press; Halteres até 30 kg'}])
 expect(norm(host.textContent)).toContain('Academia "Studio Norte" salva.')
})

it('editor do meu jeito: regras, listas, modelo copiado de um treino e salvar',async()=>{
 api.read.mockResolvedValue({rules:'',favorites:[],avoid:[],gyms:[],models:[]});api.save.mockResolvedValue(undefined)
 api.list.mockResolvedValue([{plan_id:'r1',kind:'treino',title:'Hipertrofia mês 1',notes:null,structure:{days:[{key:'seg',name:'Treino A',items:[{name:'Supino reto com barra',sets:4,reps:'10',rest:'60s',load:'',video:null,notes:''}]}]}}])
 await act(async()=>root.render(<AiRoutine owner="p" role="profissional" links={links} onOpenPlans={()=>{}}/>));await flush()
 await click('Ensinar a IA');await flush()
 await typeIn(host.querySelector('textarea')!,'Sempre começo com mobilidade.')
 const fav=host.querySelector('input[aria-label="Exercícios que eu prefiro"]') as HTMLInputElement
 await typeIn(fav,'Agachamento livre');await act(async()=>fav.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true})))
 const avoid=host.querySelector('input[aria-label="Exercícios que eu não uso"]') as HTMLInputElement
 await typeIn(avoid,'Levantamento terra');await act(async()=>avoid.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true})))
 expect(btn('Tirar Agachamento livre')).toBeTruthy()
 await choose(selectByLabel('Copiar de um treino do aluno'),ST);await flush()
 await choose(selectByLabel('Treino'),'r1')
 await click('Salvar meu jeito');await flush()
 expect(api.save).toHaveBeenCalledWith({rules:'Sempre começo com mobilidade.',favorites:['Agachamento livre'],avoid:['Levantamento terra'],gyms:[],models:[{name:'Hipertrofia mês 1',text:'Segunda — Treino A: Supino reto com barra 4x10 desc 60s'}]})
 expect(norm(host.textContent)).toContain('Salvo! A IA e a Ísis já usam o seu jeito')
 await click('Voltar');expect(norm(host.textContent)).toContain('Meu jeito de prescrever: regras, 1 preferidos, 1 que não usa, 1 modelos.')
})

it('editor de treino: setas mudam a ordem e "Mover para…" leva a outro dia',async()=>{
 api.saveRoutine.mockResolvedValue('id')
 const ex=(name:string)=>({name,sets:3,reps:'10',rest:'60s',load:'',video:null,notes:''})
 await act(async()=>root.render(<RoutineEditor student={ST} kind="treino" initial={{title:'Treino',notes:null,structure:{days:[{key:'seg',name:'Treino A',items:[ex('Supino'),ex('Crucifixo'),ex('Tríceps')]},{key:'qua',name:'Treino B',items:[ex('Remada')]}]}}} onDone={()=>{}} onCancel={()=>{}}/>))
 const names=()=>Array.from(host.querySelectorAll('input[list="biblioteca-369"]')).map(i=>(i as HTMLInputElement).value)
 expect(names()).toEqual(['Supino','Crucifixo','Tríceps','Remada'])
 await act(async()=>(host.querySelectorAll('button[aria-label="Descer"]')[0] as HTMLButtonElement).click())
 expect(names()).toEqual(['Crucifixo','Supino','Tríceps','Remada'])
 await act(async()=>(host.querySelectorAll('button[aria-label="Subir"]')[2] as HTMLButtonElement).click())
 expect(names()).toEqual(['Crucifixo','Tríceps','Supino','Remada'])
 // Remada é a única do dia B: não pode sair de lá.
 expect(host.querySelectorAll('select[aria-label="Mover para outro dia"]').length).toBe(3)
 await choose(host.querySelectorAll('select[aria-label="Mover para outro dia"]')[2] as HTMLSelectElement,'1')
 expect(names()).toEqual(['Crucifixo','Tríceps','Remada','Supino'])
 await act(async()=>host.querySelector('form')!.requestSubmit());await flush()
 expect(api.saveRoutine).toHaveBeenCalledWith(expect.objectContaining({structure:{days:[expect.objectContaining({key:'seg',items:[expect.objectContaining({name:'Crucifixo'}),expect.objectContaining({name:'Tríceps'})]}),expect.objectContaining({key:'qua',items:[expect.objectContaining({name:'Remada'}),expect.objectContaining({name:'Supino'})]})]}}))
})
