// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {afterEach,expect,it,vi} from 'vitest'
afterEach(()=>{vi.unstubAllEnvs();vi.resetModules();delete window.turnstile})
it('sem chave do site: nada aparece',async()=>{
 vi.stubEnv('VITE_TURNSTILE_SITE_KEY','')
 const {AntiBot,antiBotOn}=await import('./AntiBot')
 Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});const host=document.createElement('div'),root=createRoot(host)
 await act(async()=>root.render(<AntiBot onToken={()=>undefined}/>))
 expect(antiBotOn()).toBe(false);expect(host.innerHTML).toBe('');await act(async()=>root.unmount())
})
it('com chave: mostra o widget, entrega o token e reinicia após a tentativa',async()=>{
 vi.stubEnv('VITE_TURNSTILE_SITE_KEY','0x4AAA-teste')
 let opts:Record<string,(t?:string)=>void>={}
 const t={render:vi.fn((_el:HTMLElement,o:Record<string,unknown>)=>{opts=o as typeof opts;return 'w1'}),reset:vi.fn(),remove:vi.fn()}
 window.turnstile=t
 const {AntiBot}=await import('./AntiBot')
 Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});const host=document.createElement('div'),root=createRoot(host),onToken=vi.fn()
 await act(async()=>root.render(<AntiBot onToken={onToken} resetKey={0}/>));await act(async()=>{await Promise.resolve()})
 expect(t.render).toHaveBeenCalled();expect((t.render.mock.calls[0][1] as {sitekey:string}).sitekey).toBe('0x4AAA-teste')
 await act(async()=>opts.callback('tok'));expect(onToken).toHaveBeenLastCalledWith('tok')
 await act(async()=>root.render(<AntiBot onToken={onToken} resetKey={1}/>))
 expect(t.reset).toHaveBeenCalledWith('w1');expect(onToken).toHaveBeenLastCalledWith('')
 await act(async()=>opts['error-callback']());expect(host.textContent).toContain('verificação anti-robô falhou')
 await act(async()=>root.unmount());expect(t.remove).toHaveBeenCalledWith('w1')
})
