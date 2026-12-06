// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot,type Root} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
const api=vi.hoisted(()=>({save:vi.fn()}))
vi.mock('@/lib/supabase/routines',async orig=>({...(await orig() as object),saveRoutineSession:api.save}))
vi.mock('@/lib/supabase/exerciseLibrary',async orig=>({...(await orig() as object),useExerciseLibrary:()=>[]}))
import WorkoutRunner from './WorkoutRunner'

let host:HTMLDivElement,root:Root
beforeEach(()=>{Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});api.save.mockReset();api.save.mockResolvedValue('id');host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(async()=>{await act(async()=>root.unmount());host.remove()})
const norm=(t:string|null)=>(t||'').replace(/\s/g,' ')
const click=async(label:string)=>act(async()=>Array.from(host.querySelectorAll('button')).find(b=>norm(b.textContent).includes(label))!.click())

it('corrida: cronômetro geral, bloco com tempo e registro do tempo feito',async()=>{
 const day={key:'seg' as const,name:'Corrida',mode:'corrida' as const,items:[
  {name:'Aquecimento',sets:1,reps:'',rest:'',load:'',video:null,notes:'',dur:'10 min',intensity:'leve'},
  {name:'Rodagem',sets:1,reps:'',rest:'',load:'',video:null,notes:'',dist:'5 km',intensity:'5:30 /km'}]}
 const saved=vi.fn()
 await act(async()=>root.render(<WorkoutRunner plan="p" day={day} sessions={[]} onClose={()=>{}} onSaved={saved}/>))
 let t=norm(host.textContent)
 expect(t).toContain('🏃 Corrida');expect(t).toContain('⏱ 0:00');expect(t).toContain('Iniciar 10:00')
 await click('Iniciar 10:00');expect(norm(host.textContent)).toContain('Falta')
 await click('Terminar agora')
 t=norm(host.textContent);expect(t).toContain('Rodagem');expect(t).toContain('Iniciar cronômetro')
 await click('Iniciar cronômetro');await click('Concluí')
 t=norm(host.textContent);expect(t).toContain('Treino do dia concluído');expect(t).toContain('Tempo total')
 await click('Salvar treino')
 expect(api.save).toHaveBeenCalledTimes(1);const entries=api.save.mock.calls[0][0].entries
 expect(entries[1]).toMatchObject({name:'Rodagem',done:true,load:'5 km'})
})
