// @vitest-environment jsdom
// Etapa 4: periodização em semanas (editor do profissional, semana atual para o aluno e IA).
import React,{act} from 'react'
import {createRoot,type Root} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
const api=vi.hoisted(()=>({saveRoutine:vi.fn(),gen:vi.fn(),read:vi.fn()}))
vi.mock('@/lib/supabase/routines',async orig=>({...(await orig() as object),saveRoutine:api.saveRoutine}))
vi.mock('@/lib/supabase/aiRoutine',async orig=>({...(await orig() as object),generateRoutine:api.gen}))
vi.mock('@/lib/supabase/prescriptionStyle',async orig=>({...(await orig() as object),readStyle:api.read}))
vi.mock('@/lib/supabase/exerciseLibrary',async orig=>({...(await orig() as object),useExerciseLibrary:()=>[]}))
import {RoutineDisplay,RoutineEditor} from './Routines'
import AiRoutine from './AiRoutine'
import {makeWeeks,isoAdd} from '@/lib/periodization'
import {todayInfo,type Routine} from '@/lib/supabase/routines'
import type {ParticipantLink} from '@/lib/supabase/participantLinks'

const ST='22222222-2222-4222-8222-222222222222'
let host:HTMLDivElement,root:Root
beforeEach(()=>{Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});Object.values(api).forEach(f=>f.mockReset())
 host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(async()=>{await act(async()=>root.unmount());host.remove()})
const norm=(t:string|null)=>(t||'').replace(/\s/g,' ')
const btn=(label:string)=>Array.from(host.querySelectorAll('button')).find(b=>norm(b.textContent).trim()===label)!
const flush=()=>act(async()=>{await new Promise(r=>setTimeout(r,0))})
const choose=async(el:HTMLSelectElement,value:string)=>act(async()=>{el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}))})
const selectByLabel=(label:string)=>Array.from(host.querySelectorAll('label')).find(l=>norm(l.textContent).startsWith(label))!.querySelector('select') as HTMLSelectElement
const ex=(name:string)=>({name,sets:3,reps:'10',rest:'60s',load:'20 kg',video:null,notes:''})

it('profissional gera as semanas, ajusta uma e salva junto com o treino',async()=>{
 api.saveRoutine.mockResolvedValue('id')
 await act(async()=>root.render(<RoutineEditor student={ST} kind="treino" initial={{title:'Hipertrofia',notes:null,structure:{days:[{key:'seg',name:'Treino A',items:[ex('Supino')]}]}}} onDone={()=>{}} onCancel={()=>{}}/>))
 await choose(selectByLabel('Modelo'),'blocos')
 const total=Array.from(host.querySelectorAll('label')).find(l=>norm(l.textContent).startsWith('Semanas'))!.querySelector('input') as HTMLInputElement
 await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(total,'4');total.dispatchEvent(new Event('input',{bubbles:true}))})
 await act(async()=>btn('Gerar semanas').click())
 expect(host.querySelectorAll('select[class*="mt-1"]').length).toBeGreaterThan(0)
 expect(norm(host.textContent)).toContain('Semana 4')
 // Semana 2: +2 séries.
 await choose(Array.from(host.querySelectorAll('label')).filter(l=>norm(l.textContent).startsWith('Séries (±)'))[1].querySelector('select') as HTMLSelectElement,'2')
 await act(async()=>host.querySelector('form')!.requestSubmit());await flush()
 const saved=api.saveRoutine.mock.calls[0][0]
 expect(saved.structure.weeks.model).toBe('blocos');expect(saved.structure.weeks.list).toHaveLength(4)
 expect(saved.structure.weeks.list[1]).toMatchObject({phase:'Intensificação',sets:2,reps:'6-8'})
})

it('aluno vê a semana atual e as séries já ajustadas',async()=>{
 const today=todayInfo().iso,weeks=makeWeeks('linear',4,isoAdd(today,-7)) // começou há 1 semana → semana 2
 const routine={plan_id:'p',student_id:ST,student_name:'A',author_id:'x',author_name:'Rafa',kind:'treino',source:'profissional',status:'publicado',title:'T',notes:null,
  structure:{days:[{key:todayInfo().day,name:'Treino A',items:[ex('Supino')]}],weeks},updated_at:'',published_at:'',mine:false,can_review:false} as Routine
 await act(async()=>root.render(<RoutineDisplay routine={routine} logs={[]} canLog={false}/>))
 const t=norm(host.textContent)
 expect(t).toContain('Semana 2 de 4 · Volume');expect(t).toContain('10-12 repetições · carga moderada')
 expect(t).toContain('Supino3 séries · 10-12 repetições')
})

it('treino com IA: pede a periodização em semanas',async()=>{
 api.read.mockResolvedValue({rules:'',favorites:[],avoid:[],gyms:[],models:[]});api.gen.mockRejectedValue(Error('parar'))
 const links=[{student_id:ST,professional_id:'p',state:'active',participant_name:'Bia'}] as unknown as ParticipantLink[]
 await act(async()=>root.render(<AiRoutine owner="p" role="profissional" links={links} onOpenPlans={()=>{}}/>));await flush()
 await choose(selectByLabel('Periodização'),'8')
 await choose(selectByLabel('Modelo de periodização'),'ondulatoria')
 await act(async()=>host.querySelector('form')!.requestSubmit());await flush()
 expect(api.gen).toHaveBeenCalledWith('treino',ST,expect.objectContaining({weeks:8,period_model:'ondulatoria'}))
})

it('editar treino já publicado: salva e atualiza para o aluno, sem publicar de novo',async()=>{
 api.saveRoutine.mockResolvedValue('11111111-1111-4111-8111-111111111111')
 let done=0
 const routine={plan_id:'11111111-1111-4111-8111-111111111111',student_id:ST,student_name:'A',author_id:'x',author_name:'Rafa',kind:'treino',source:'profissional',status:'publicado',title:'Hipertrofia',notes:null,
  structure:{days:[{key:'seg',name:'Treino A',items:[ex('Supino')]}]},updated_at:'',published_at:'',mine:true,can_review:false} as Routine
 await act(async()=>root.render(<RoutineEditor student={ST} kind="treino" initial={routine} onDone={()=>{done++}} onCancel={()=>{}}/>))
 expect(norm(host.textContent)).not.toContain('Publicar para o aluno')
 await act(async()=>btn('Salvar e atualizar para o aluno').click());await flush()
 expect(api.saveRoutine).toHaveBeenCalledWith(expect.objectContaining({id:routine.plan_id}));expect(done).toBe(1)
 expect(norm(host.textContent)).not.toContain('Não foi possível publicar')
})
