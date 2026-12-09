// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot,type Root} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
const api=vi.hoisted(()=>({save:vi.fn()}))
vi.mock('@/lib/supabase/routines',async orig=>({...(await orig() as object),saveRoutineSession:api.save}))
vi.mock('@/lib/supabase/exerciseLibrary',async orig=>({...(await orig() as object),useExerciseLibrary:()=>[]}))
import WorkoutRunner from './WorkoutRunner'
import {hasWorkoutDraft,todayInfo,type Session} from '@/lib/supabase/routines'

let host:HTMLDivElement,root:Root
beforeEach(()=>{Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});localStorage.clear();api.save.mockReset();api.save.mockResolvedValue('id');host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(async()=>{await act(async()=>root.unmount());host.remove()})
const norm=(t:string|null)=>(t||'').replace(/\s/g,' ')
const click=async(label:string)=>act(async()=>Array.from(host.querySelectorAll('button')).find(b=>norm(b.textContent).includes(label))!.click())
const setInput=async(label:string,value:string)=>act(async()=>{const el=Array.from(host.querySelectorAll('label')).find(l=>norm(l.textContent).includes(label))!.querySelector('input')!
 const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!;set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}))})
const day={key:'seg' as const,name:'Treino A',items:[
 {name:'Supino',sets:2,reps:'10',rest:'10s',load:'20 kg',video:null,notes:''},
 {name:'Remada',sets:1,reps:'12',rest:'10s',load:'30 kg',video:null,notes:''}]}
const before:Session={session_id:'s0',plan_id:'p',plan_title:'T',student_id:'a',student_name:'A',day_key:'seg',day_name:'Treino A',done_on:'2026-11-01',effort:6,pain:0,note:null,updated_at:'',
 entries:[{name:'Supino',done:true,sets:2,reps:'10',load:'20 kg'}]}

it('grava cada série, esforço e observação por exercício, volume e recorde',async()=>{
 await act(async()=>root.render(<WorkoutRunner plan="p" day={day} sessions={[before]} onClose={()=>{}} onSaved={()=>{}}/>))
 await setInput('Carga','20 kg');await click('Série feita')
 expect(hasWorkoutDraft('p','seg')).toBe(true) // já está guardado no aparelho
 await click('Pular descanso')
 await setInput('Carga','24 kg');await setInput('Repetições feitas','8');await setInput('Observação deste exercício','senti o ombro');await click('Série feita')
 let t=norm(host.textContent);expect(t).toContain('Como foi o esforço em Supino?')
 await click('Pesado');await click('Pular descanso')
 await setInput('Carga','30 kg');await click('Série feita')
 t=norm(host.textContent)
 expect(t).toContain('Volume do treino: 752 kg') // 10×20 + 8×24 + 12×30
 expect(t).toContain('Novo recorde');expect(t).toContain('maior carga, 24 kg (antes 20 kg)')
 await click('Salvar treino')
 const supino=api.save.mock.calls[0][0].entries[0]
 expect(supino).toMatchObject({name:'Supino',sets:2,load:'24 kg',effort:7,note:'senti o ombro',log:[{reps:'10',load:'20 kg'},{reps:'8',load:'24 kg'}]})
 expect(hasWorkoutDraft('p','seg')).toBe(false) // salvou: some do aparelho
})

it('continua de onde parou quando o app fecha no meio do treino',async()=>{
 await act(async()=>root.render(<WorkoutRunner plan="p" day={day} sessions={[]} onClose={()=>{}} onSaved={()=>{}}/>))
 await click('Série feita');await click('Pular descanso');await click('Série feita')
 await act(async()=>root.unmount())
 root=createRoot(host)
 await act(async()=>root.render(<WorkoutRunner plan="p" day={day} sessions={[]} onClose={()=>{}} onSaved={()=>{}}/>))
 const t=norm(host.textContent)
 expect(t).toContain('Continuando de onde você parou: 2 série(s)');expect(t).toContain('Remada')
 expect(JSON.parse(localStorage.getItem('369-treino-andamento:p:seg')!).date).toBe(todayInfo().iso)
})
