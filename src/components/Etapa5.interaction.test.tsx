// @vitest-environment jsdom
// Etapa 5: testes de corrida, zonas e plano de corrida.
import React,{act} from 'react'
import {createRoot,type Root} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
const api=vi.hoisted(()=>({list:vi.fn(),save:vi.fn(),del:vi.fn()}))
vi.mock('@/lib/supabase/runTests',async orig=>({...(await orig() as object),listRunTests:api.list,saveRunTest:api.save,deleteRunTest:api.del}))
import RunTests from './RunTests'

const ST='22222222-2222-4222-8222-222222222222'
let host:HTMLDivElement,root:Root
beforeEach(()=>{Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});Object.values(api).forEach(f=>f.mockReset())
 host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(async()=>{await act(async()=>root.unmount());host.remove()})
const norm=(t:string|null)=>(t||'').replace(/\s/g,' ')
const btn=(label:string)=>Array.from(host.querySelectorAll('button')).find(b=>norm(b.textContent).trim()===label)!
const flush=()=>act(async()=>{await new Promise(r=>setTimeout(r,0))})
const typeIn=async(el:HTMLInputElement,value:string)=>act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}))})
const choose=async(el:HTMLSelectElement,value:string)=>act(async()=>{el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}))})
const byLabel=(label:string,tag='input')=>Array.from(host.querySelectorAll('label')).find(l=>norm(l.textContent).startsWith(label))!.querySelector(tag) as HTMLInputElement&HTMLSelectElement
const test1={id:'11111111-1111-4111-8111-111111111111',student_id:ST,author_name:'Rafa',kind:'cooper',distance_m:2800,seconds:720,speed:null,done_on:'2026-12-08',vo2:51.3,vam:14.7,note:null,mine:true}

it('aluno registra um Cooper, vê o resultado na hora e depois as zonas',async()=>{
 api.list.mockResolvedValueOnce([]).mockResolvedValue([test1]);api.save.mockResolvedValue('id')
 await act(async()=>root.render(<RunTests student={null}/>));await flush()
 expect(norm(host.textContent)).toContain('Nenhum teste ainda')
 await act(async()=>btn('+ Registrar teste').click())
 await typeIn(byLabel('Distância (metros)'),'2800')
 expect(norm(host.textContent)).toContain('Resultado: VO2 máx 51,3 · VAM 14,7 km/h')
 await act(async()=>btn('Salvar teste').click());await flush()
 expect(api.save).toHaveBeenCalledWith(expect.objectContaining({student:null,kind:'cooper',distance:2800,seconds:null,speed:null}))
 const t=norm(host.textContent)
 expect(t).toContain('Último teste: 08/12/2026 · Cooper: 2800 m em 12 min');expect(t).toContain('51,3');expect(t).toContain('14,7 km/h')
 expect(t).toContain('Z2 · Leve (aeróbio)');expect(t).toContain('Tempo previsto: 5 km')
 expect(t).not.toContain('Montar plano de corrida') // só o profissional monta
})

it('prova com tempo: confere o tempo antes de salvar',async()=>{
 api.list.mockResolvedValue([])
 await act(async()=>root.render(<RunTests student={ST} canPlan onPlan={()=>{}}/>));await flush()
 await act(async()=>btn('+ Registrar teste').click())
 await choose(byLabel('Tipo de teste','select'),'prova')
 await choose(byLabel('Distância da prova','select'),'10000')
 await typeIn(byLabel('Tempo'),'45:00')
 expect(norm(host.textContent)).toMatch(/Resultado: VO2 máx \d+,\d · VAM \d+,\d km\/h/)
 await typeIn(byLabel('Tempo'),'5:00')
 expect(norm(host.textContent)).toContain('Resultado fora do esperado');expect(btn('Salvar teste').disabled).toBe(true)
})

it('profissional monta o plano de corrida com os ritmos do teste',async()=>{
 api.list.mockResolvedValue([test1]);const onPlan=vi.fn()
 await act(async()=>root.render(<RunTests student={ST} canPlan onPlan={onPlan}/>));await flush()
 await choose(byLabel('Prova alvo','select'),'21k')
 expect(byLabel('Semanas').value).toBe('12')
 await act(async()=>btn('Montar plano e revisar').click())
 const p=onPlan.mock.calls[0][0]
 expect(p.title).toBe('Corrida — Meia maratona (21 km) em 12 semanas')
 expect(p.structure.days.map((d:{key:string,name:string})=>`${d.key} ${d.name}`)).toEqual(['ter Tiros','qui Rodagem','sab Longão'])
 expect(p.structure.weeks.list).toHaveLength(12);expect(p.notes).toContain('VAM 14,7 km/h')
})

it('profissional: o botão Corrida abre testes e plano, e o treino em branco continua disponível',async()=>{
 const {ProRoutines}=await import('./Routines')
 const routines=await import('@/lib/supabase/routines');vi.spyOn(routines,'listRoutines').mockResolvedValue([])
 const log=await import('@/components/WorkoutLog');vi.spyOn(log,'ProActivity').mockImplementation(()=>null)
 api.list.mockResolvedValue([test1])
 const links=[{student_id:ST,participant_name:'Ana',state:'active'}] as never
 await act(async()=>root.render(<ProRoutines owner="o" links={links} onAi={()=>{}}/>));await flush()
 const det=host.querySelector('#corrida-aluno') as HTMLDetailsElement
 expect(det.open).toBe(false)
 await act(async()=>btn('🏃 Corrida').click());for(let i=0;i<5;i++)await flush()
 expect(det.open).toBe(true)
 expect(norm(host.textContent)).toContain('VAM')
 await act(async()=>btn('Treino de corrida em branco').click())
 expect(norm(host.textContent)).toContain('Novo treino')
})
