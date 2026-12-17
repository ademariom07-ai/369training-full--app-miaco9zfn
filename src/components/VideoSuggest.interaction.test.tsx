// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot,type Root} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
const api=vi.hoisted(()=>({suggest:vi.fn()}))
vi.mock('@/lib/supabase/exerciseLibrary',async orig=>({...(await orig() as object),suggestExerciseVideos:api.suggest}))
import {VideoSuggest} from './ExerciseLibraryManager'

type RadarFns={youtubeId:(u:unknown)=>string|null,cleanVideoItems:(raw:unknown[])=>{id:string,title:string}[],videoPrompt:(e:string,q:string)=>string,VIDEO_SYSTEM:string}
function loadRadar():RadarFns{
 const src=readFileSync('supabase/functions/radar/index.ts','utf8').replace(/^import .*$/gm,'')
 const code=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
 const module={exports:{} as RadarFns}
 new Function('module','exports','Deno',code)(module,module.exports,{env:{get:()=>''},serve:()=>undefined})
 return module.exports
}

let host:HTMLDivElement,root:Root
beforeEach(()=>{Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});api.suggest.mockReset();host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(async()=>{await act(async()=>root.unmount());host.remove()})
const btn=(label:string)=>Array.from(host.querySelectorAll('button')).find(b=>(b.textContent||'').includes(label))!

it('a Ísis sugere vídeos e o profissional escolhe um',async()=>{
 api.suggest.mockResolvedValue([{id:'abcdefghijk',title:'Remada curvada: execução correta',channel:'Prof. Ana',why:'Mostra a postura da coluna.'},{id:'ABCDEFGHIJK',title:'Outro',channel:'Canal',why:''}])
 const onPick=vi.fn()
 await act(async()=>root.render(<VideoSuggest name="Remada curvada" equipment="barra" role="profissional" onPick={onPick}/>))
 expect(host.textContent).toContain('Conta 1 uso de IA')
 await act(async()=>btn('Ísis, sugerir vídeo').click())
 expect(api.suggest).toHaveBeenCalledWith('Remada curvada','barra')
 expect(host.textContent).toContain('Remada curvada: execução correta');expect(host.querySelector('img')!.getAttribute('src')).toBe('https://i.ytimg.com/vi/abcdefghijk/mqdefault.jpg')
 await act(async()=>btn('Assistir aqui').click());expect(host.querySelector('[aria-label^="Reproduzir vídeo"]')).not.toBeNull()
 await act(async()=>btn('Usar este vídeo').click())
 expect(onPick).toHaveBeenCalledWith('abcdefghijk');expect(host.textContent).toContain('✓ Escolhido')
})
it('sem nome o botão fica desligado e o erro aparece',async()=>{
 await act(async()=>root.render(<VideoSuggest name="" equipment="" role="admin" onPick={()=>undefined}/>))
 expect(btn('Ísis, sugerir vídeo').disabled).toBe(true);expect(host.textContent).not.toContain('uso de IA')
 api.suggest.mockRejectedValue(Error('Os usos de IA do seu plano acabaram neste mês.'))
 await act(async()=>root.render(<VideoSuggest name="Agachamento" equipment="" role="admin" onPick={()=>undefined}/>))
 await act(async()=>btn('Ísis, sugerir vídeo').click())
 expect(host.querySelector('[role="alert"]')!.textContent).toContain('acabaram')
})
it('a função só aceita links de vídeo do YouTube, sem repetir',()=>{
 const {youtubeId,cleanVideoItems,videoPrompt,VIDEO_SYSTEM}=loadRadar()
 expect(youtubeId('https://www.youtube.com/watch?v=abcdefghijk&t=3')).toBe('abcdefghijk');expect(youtubeId('https://youtu.be/abcdefghijk')).toBe('abcdefghijk')
 expect(youtubeId('https://www.youtube.com/watch?v=curto')).toBeNull();expect(youtubeId('https://vimeo.com/123')).toBeNull()
 const items=cleanVideoItems([{url:'https://www.youtube.com/watch?v=abcdefghijk',title:'A'},{url:'https://youtu.be/abcdefghijk',title:'repetido'},{url:'https://exemplo.com/x'},{url:'https://www.youtube.com/watch?v=ABCDEFGHIJK'},{url:'https://www.youtube.com/watch?v=BBCDEFGHIJK'},{url:'https://www.youtube.com/watch?v=CBCDEFGHIJK'}])
 expect(items.map(i=>i.id)).toEqual(['abcdefghijk','ABCDEFGHIJK','BBCDEFGHIJK'])
 expect(videoPrompt('Supino','halteres')).toContain('Equipamento: halteres');expect(VIDEO_SYSTEM).toContain('nunca invente ID')
})
