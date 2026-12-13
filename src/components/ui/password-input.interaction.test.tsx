// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {expect,it} from 'vitest'
import {PasswordInput} from './password-input'

it('mostra e esconde a senha sem perder o rótulo do campo',async()=>{
 Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true})
 const host=document.createElement('div');document.body.append(host);const root=createRoot(host)
 await act(async()=>root.render(<label>Senha<PasswordInput defaultValue="segredo123" autoComplete="current-password"/></label>))
 const input=host.querySelector('input')!,btn=host.querySelector('button')!
 expect(input.type).toBe('password');expect(btn.getAttribute('aria-label')).toBe('Mostrar senha');expect(host.querySelector('label')!.control).toBe(input)
 await act(async()=>btn.click())
 expect(input.type).toBe('text');expect(btn.getAttribute('aria-label')).toBe('Esconder senha');expect(input.value).toBe('segredo123')
 await act(async()=>btn.click());expect(input.type).toBe('password')
 await act(async()=>root.unmount());host.remove()
})
