// @vitest-environment jsdom
// Etapa 7 (SQL 75 + 76): ranking de exercícios no Radar com três fontes (ciência, profissionais da web e da 369).
import React,{act} from 'react'
import {readFileSync} from 'node:fs'
import {createRoot,type Root} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
const api=vi.hoisted(()=>({role:vi.fn(),list:vi.fn(),save:vi.fn(),hide:vi.fn(),settings:vi.fn(),setSettings:vi.fn(),suggestions:vi.fn(),research:vi.fn()}))
vi.mock('@/lib/supabase/exerciseRanking',async orig=>({...(await orig() as object),rankingRole:api.role,listRanking:api.list,saveRanking:api.save,hideRanking:api.hide,rankingSettings:api.settings,
 setRankingSettings:api.setSettings,rankingSuggestions:api.suggestions,researchRankingWeb:api.research}))
import ExerciseRanking from './ExerciseRanking'
import {EMPHASIS_MUSCLES,MUSCLES,parseAliases} from '@/lib/supabase/exerciseRanking'
import ts from 'typescript'

// A Edge Function é um arquivo só (colado no painel do Supabase): carrega as funções puras sem os imports npm: do Deno.
type RadarFns={cleanRankingItems:(raw:unknown[])=>{name:string,science_score:number|null}[],parseRankingJson:(t:string)=>unknown[],rankingPrompt:(m:string,i:{name:string,hidden?:boolean}[],s:{name:string,pros:number}[])=>string}
function loadRadar():RadarFns{
 const src=readFileSync('supabase/functions/radar/index.ts','utf8').replace(/^import .*$/gm,'')
 const code=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
 const module={exports:{} as RadarFns}
 new Function('module','exports','Deno',code)(module,module.exports,{env:{get:()=>''},serve:()=>undefined})
 return module.exports
}
const {cleanRankingItems,parseRankingJson,rankingPrompt}=loadRadar()

let host:HTMLDivElement,root:Root
beforeEach(()=>{Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});Object.values(api).forEach(f=>f.mockReset())
 host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.restoreAllMocks()})
const norm=(t:string|null)=>(t||'').replace(/\s/g,' ')
const btn=(label:string)=>Array.from(host.querySelectorAll('button')).find(b=>norm(b.textContent).trim().startsWith(label))!
const flush=async()=>{for(let i=0;i<4;i++)await act(async()=>{await new Promise(r=>setTimeout(r,0))})}
const item=(i:number,extra:Record<string,unknown>={})=>({id:'00000000-0000-4000-8000-00000000000'+i,muscle:'peitoral',name:'Exercício '+i,aliases:['Apelido '+i],library_id:null,score:95-i,place:i,
 science_score:90-i,web_score:80,platform_score:i===1?100:null,platform_pros:i===1?7:0,why:'Porque '+i,tip:'Ajuste '+i,mistake:'Erro '+i,evidence:'moderada',
 sources:[{title:'Estudo '+i,ref:'Autor, Revista, 2020',url:'https://pubmed.ncbi.nlm.nih.gov/?term=x'}],web_sources:[{title:'Guia '+i,ref:'Site',url:'https://exemplo.org/'+i}],
 origin:'equipe',hidden:false,web_updated_at:'2026-12-10T10:00:00Z',updated_at:'',...extra})

it('parceiro vê os 5 primeiros com as três fontes, abre a ficha e o ranking completo',async()=>{
 api.role.mockResolvedValue('parceiro');api.list.mockResolvedValue([1,2,3,4,5,6,7].map(i=>item(i)))
 await act(async()=>root.render(<ExerciseRanking/>));await flush()
 expect(api.list).toHaveBeenCalledWith('peitoral')
 expect(host.querySelectorAll('ol > li').length).toBe(5)
 expect(norm(host.textContent)).toContain('Ciência 89 · Web 80 · 369: 7 profissionais')
 await act(async()=>btn('1º').click())
 const t=norm(host.textContent)
 expect(t).toContain('O ajuste que faz diferença: Ajuste 1');expect(t).toContain('Pesquisa científica: 89');expect(t).toContain('prescrito por 7 profissionais')
 expect(t).toContain('Também chamado de: Apelido 1');expect(t).toContain('Pesquisa na web em 10/12/2026')
 expect(host.querySelector('a[href^="https://pubmed"]')).not.toBeNull();expect(host.querySelector('a[href="https://exemplo.org/1"]')).not.toBeNull()
 expect(host.textContent).not.toContain('Editar');expect(host.textContent).not.toContain('Pesos da nota')
 await act(async()=>btn('Saiba mais').click())
 expect(host.querySelectorAll('ol > li').length).toBe(7)
})

it('admin oculta, pesquisa na web, adiciona sugestão e salva pesos',async()=>{
 api.role.mockResolvedValue('admin');api.list.mockResolvedValue([item(1),item(2,{hidden:true,place:null})]);api.hide.mockResolvedValue(undefined)
 api.research.mockResolvedValue(3);api.suggestions.mockResolvedValue([{name:'Remada cavalinho',pros:4}]);api.settings.mockResolvedValue({ciencia:50,web:25,plataforma:25,min_profissionais:3})
 api.setSettings.mockResolvedValue(undefined)
 await act(async()=>root.render(<ExerciseRanking admin/>));await flush()
 expect(host.textContent).toContain('Oculto')
 await act(async()=>btn('1º').click());await act(async()=>btn('Ocultar').click());await flush()
 expect(api.hide).toHaveBeenCalledWith(item(1).id,true)
 await act(async()=>btn('Pesquisar Peitoral na web agora').click());await flush()
 expect(api.research).toHaveBeenCalledWith('peitoral');expect(host.textContent).toContain('3 exercício(s) atualizado(s)')
 const inputs=Array.from(host.querySelectorAll('details input')) as HTMLInputElement[]
 expect(inputs.map(i=>i.value)).toEqual(['50','25','25','3'])
 await act(async()=>btn('Salvar pesos').click());await flush()
 expect(api.setSettings).toHaveBeenCalledWith({ciencia:50,web:25,plataforma:25,min_profissionais:3})
 await act(async()=>btn('Adicionar').click())
 expect((host.querySelector('input[maxlength="80"]') as HTMLInputElement).value).toBe('Remada cavalinho')
})

it('fonte sem link vira busca no PubMed, link inseguro é recusado e nota em branco vai como nula',async()=>{
 const {saveRanking:realSave}=await vi.importActual<typeof import('@/lib/supabase/exerciseRanking')>('@/lib/supabase/exerciseRanking')
 const rpc=vi.fn().mockResolvedValue({data:'id',error:null})
 await realSave({id:null,muscle:'biceps',name:'Rosca',aliases:parseAliases('Rosca com barra, rosca com barra; ab'),science:null,why:'a',tip:'b',mistake:'c',evidence:'moderada',sources:[{title:'Meu estudo',ref:'',url:''}]},{rpc} as never)
 expect(rpc.mock.calls[0][1]).toMatchObject({p_science:null,p_aliases:['Rosca com barra','rosca com barra'],p_sources:[{title:'Meu estudo',ref:'',url:'https://pubmed.ncbi.nlm.nih.gov/?term=Meu%20estudo'}]})
 await expect(realSave({id:null,muscle:'biceps',name:'Rosca',aliases:[],science:80,why:'a',tip:'b',mistake:'c',evidence:'moderada',sources:[{title:'X',ref:'',url:'http://x'}]},{rpc} as never)).rejects.toThrow('https://')
})

it('pesquisa na web: lê o JSON da resposta e descarta link inseguro e nota inválida',()=>{
 const text='Pesquisei.\n{"items":[{"name":"Supino reto com barra","aliases":["Supino reto"],"science_score":88,"sources":[{"title":"Estudo A","ref":"X, 2020","url":"https://pubmed.ncbi.nlm.nih.gov/1"}],"web_score":91,"web_sources":[{"title":"Ruim","url":"http://x"}]},{"name":"Fantasma","web_score":140},{"name":"Sem estudo","science_score":70,"sources":[],"web_score":60}]}'
 const items=cleanRankingItems(parseRankingJson(text))
 expect(items.map(i=>i.name)).toEqual(['Supino reto com barra','Sem estudo'])
 expect(items[0]).toMatchObject({science_score:88,web_score:91,web_sources:[],aliases:['Supino reto']})
 expect(items[1].science_score).toBeNull()
 expect(parseRankingJson('sem json')).toEqual([])
 expect(rankingPrompt('peitoral',[{name:'Supino'},{name:'Oculto',hidden:true}],[{name:'Crucifixo',pros:3}])).toMatch(/Supino[\s\S]*Crucifixo \(3 profissionais\)/)
 expect(rankingPrompt('peitoral',[{name:'Oculto',hidden:true}],[])).not.toContain('Oculto')
})

it('a ênfase muscular do app e da routine-ai usam os mesmos músculos do ranking',()=>{
 const edge=readFileSync('supabase/functions/routine-ai/index.ts','utf8')
 for(const [group,list] of Object.entries(EMPHASIS_MUSCLES)){list.forEach(m=>expect(m in MUSCLES).toBe(true));expect(edge).toContain(`'${group}': [${list.map(m=>`'${m}'`).join(', ')}]`)}
 const sql=readFileSync('supabase/migrations/20270103120000_ranking_tres_fontes.sql','utf8')
 Object.keys(MUSCLES).forEach(m=>expect(sql).toContain(`'${m}'`))
})
