// @vitest-environment jsdom
// Etapa 7: ranking de exercícios no Radar (revisado por profissional antes de publicar).
import React,{act} from 'react'
import {readFileSync} from 'node:fs'
import {createRoot,type Root} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
const api=vi.hoisted(()=>({role:vi.fn(),list:vi.fn(),save:vi.fn(),status:vi.fn(),reviewers:vi.fn(),setReviewer:vi.fn()}))
vi.mock('@/lib/supabase/exerciseRanking',async orig=>({...(await orig() as object),rankingRole:api.role,listRanking:api.list,saveRanking:api.save,setRankingStatus:api.status,adminRankingReviewers:api.reviewers,adminSetRankingReviewer:api.setReviewer}))
import ExerciseRanking from './ExerciseRanking'
import {EMPHASIS_MUSCLES,MUSCLES} from '@/lib/supabase/exerciseRanking'

let host:HTMLDivElement,root:Root
beforeEach(()=>{Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});Object.values(api).forEach(f=>f.mockReset())
 host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.restoreAllMocks()})
const norm=(t:string|null)=>(t||'').replace(/\s/g,' ')
const btn=(label:string)=>Array.from(host.querySelectorAll('button')).find(b=>norm(b.textContent).trim().startsWith(label))!
const flush=async()=>{for(let i=0;i<4;i++)await act(async()=>{await new Promise(r=>setTimeout(r,0))})}
const item=(i:number,status='publicado')=>({id:'00000000-0000-4000-8000-00000000000'+i,muscle:'peitoral',name:'Exercício '+i,library_id:null,score:95-i,place:status==='publicado'?i:null,why:'Porque '+i,tip:'Ajuste '+i,mistake:'Erro '+i,evidence:'moderada',
 sources:[{title:'Estudo '+i,ref:'Autor, Revista, 2020',url:'https://pubmed.ncbi.nlm.nih.gov/?term=x'}],status,review_note:null,reviewer_name:'Rita',reviewed_at:'2026-12-11T10:00:00Z',updated_at:''})

it('parceiro vê os 5 primeiros, abre a ficha e o ranking completo',async()=>{
 api.role.mockResolvedValue('parceiro');api.list.mockResolvedValue([1,2,3,4,5,6,7].map(i=>item(i)))
 await act(async()=>root.render(<ExerciseRanking/>));await flush()
 expect(api.list).toHaveBeenCalledWith('peitoral')
 expect(host.querySelectorAll('ol > li').length).toBe(5)
 await act(async()=>btn('1º').click())
 const t=norm(host.textContent)
 expect(t).toContain('O ajuste que faz diferença: Ajuste 1');expect(t).toContain('O erro a evitar: Erro 1');expect(t).toContain('revisado por Rita em 11/12/2026');expect(t).toContain('Estudo 1')
 expect(host.querySelector('a[href^="https://pubmed"]')).not.toBeNull()
 expect(host.textContent).not.toContain('Editar')
 await act(async()=>btn('Saiba mais').click())
 expect(host.querySelectorAll('ol > li').length).toBe(7)
})

it('revisor aprova um exercício em revisão; admin não vê o botão de publicar',async()=>{
 api.role.mockResolvedValue('revisor');api.list.mockResolvedValue([item(1),item(2,'revisao')]);api.status.mockResolvedValue(undefined)
 vi.spyOn(window,'prompt').mockReturnValue('Conferido')
 await act(async()=>root.render(<ExerciseRanking/>));await flush()
 expect(api.list).toHaveBeenCalledWith(null)
 await act(async()=>btn('Em revisão (1)').click())
 await act(async()=>btn('—').click())
 await act(async()=>btn('Aprovar e publicar').click());await flush()
 expect(api.status).toHaveBeenCalledWith(item(2).id,'aprovar','Conferido')
 await act(async()=>root.unmount());root=createRoot(host)
 api.role.mockResolvedValue('admin');api.reviewers.mockResolvedValue([])
 await act(async()=>root.render(<ExerciseRanking admin/>));await flush()
 await act(async()=>btn('Em revisão (1)').click());await act(async()=>btn('—').click())
 expect(host.textContent).not.toContain('Aprovar e publicar')
 expect(host.textContent).toContain('Revisores do ranking')
})

it('fonte sem link vira busca no PubMed e link inseguro é recusado',async()=>{
 const {saveRanking:realSave}=await vi.importActual<typeof import('@/lib/supabase/exerciseRanking')>('@/lib/supabase/exerciseRanking')
 const rpc=vi.fn().mockResolvedValue({data:'id',error:null})
 await realSave({id:null,muscle:'biceps',name:'Rosca',score:80,why:'a',tip:'b',mistake:'c',evidence:'moderada',sources:[{title:'Meu estudo',ref:'',url:''}]},{rpc} as never)
 expect(rpc.mock.calls[0][1].p_sources).toEqual([{title:'Meu estudo',ref:'',url:'https://pubmed.ncbi.nlm.nih.gov/?term=Meu%20estudo'}])
 await expect(realSave({id:null,muscle:'biceps',name:'Rosca',score:80,why:'a',tip:'b',mistake:'c',evidence:'moderada',sources:[{title:'X',ref:'',url:'http://x'}]},{rpc} as never)).rejects.toThrow('https://')
})

it('a ênfase muscular do app e da routine-ai usam os mesmos músculos do ranking',()=>{
 const edge=readFileSync('supabase/functions/routine-ai/index.ts','utf8')
 for(const [group,list] of Object.entries(EMPHASIS_MUSCLES)){list.forEach(m=>expect(m in MUSCLES).toBe(true));expect(edge).toContain(`'${group}': [${list.map(m=>`'${m}'`).join(', ')}]`)}
 const sql=readFileSync('supabase/migrations/20270102120000_ranking_exercicios.sql','utf8')
 Object.keys(MUSCLES).forEach(m=>expect(sql).toContain(`'${m}'`))
})
