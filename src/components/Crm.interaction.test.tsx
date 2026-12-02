// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot,type Root} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
const api=vi.hoisted(()=>({list:vi.fn(),save:vi.fn(),log:vi.fn(),events:vi.fn()}))
vi.mock('@/lib/supabase/crm',async orig=>({...(await orig() as object),crmList:api.list,crmSave:api.save,crmLog:api.log,crmEvents:api.events,crmDelete:vi.fn()}))
import ProCrm from './Crm'
import {countLists,parseTags,whatsappUrl} from '@/lib/supabase/crm'
const owner='11111111-1111-4111-8111-111111111111'
const contact=(o:object)=>({id:'c1',student_id:null,name:'Ana Souza',phone:'(11) 98765-4321',email:null,status:'ativo',origin:'manual',tags:[],fields:{},notes:'',birthday:null,due_day:null,
 next_followup_at:null,followup_note:'',last_contact_at:null,last_activity:null,last_assessment:null,next_appointment:null,linked:false,lists:[],created_at:'2026-12-01T00:00:00Z',...o})
let host:HTMLDivElement,root:Root
beforeEach(()=>{Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});for(const f of Object.values(api))f.mockReset();api.log.mockResolvedValue(undefined);api.events.mockResolvedValue([]);host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(async()=>{await act(async()=>root.unmount());host.remove()})
const button=(label:string)=>Array.from(host.querySelectorAll('button')).find(x=>x.textContent?.startsWith(label))!

it('listas inteligentes filtram e o WhatsApp abre com mensagem pronta',async()=>{
 api.list.mockResolvedValue([contact({}),contact({id:'c2',name:'Bruno Lima',phone:null,status:'novo',lists:['sumidos'],linked:true,student_id:'s2'})])
 await act(async()=>root.render(<ProCrm owner={owner} specialty="educacao_fisica"/>))
 expect(button('Sumidos há 7 dias').textContent).toContain('(1)');expect(button('Todos').textContent).toContain('(2)')
 const wa=host.querySelector('a[href^="https://wa.me/"]') as HTMLAnchorElement
 expect(wa.href).toBe('https://wa.me/5511987654321?text=Ol%C3%A1%2C%20Ana!%20Tudo%20bem%3F')
 await act(async()=>button('Sumidos há 7 dias').click())
 expect(host.textContent).toContain('Bruno Lima');expect(host.textContent).not.toContain('Ana Souza')
})
it('muda a situação pelo cartão e abre o cadastro de novo contato com os campos da área',async()=>{
 api.list.mockResolvedValue([contact({})]);api.save.mockResolvedValue('c1')
 await act(async()=>root.render(<ProCrm owner={owner} specialty="fisioterapia"/>))
 const sel=host.querySelector('select[aria-label^="Situação"]') as HTMLSelectElement
 await act(async()=>{sel.value='inativo';sel.dispatchEvent(new Event('change',{bubbles:true}))})
 expect(api.save).toHaveBeenCalledWith(expect.objectContaining({id:'c1',status:'inativo'}))
 await act(async()=>button('Novo contato').click())
 expect(host.textContent).toContain('Queixa principal');expect(host.textContent).toContain('Dor atual (0 a 10)')
})
it('ajudantes',()=>{
 expect(whatsappUrl('123')).toBeNull();expect(whatsappUrl('+351 912 345 678')).toBe('https://wa.me/351912345678')
 expect(parseTags('a, b, a, ,c')).toEqual(['a','b','c'])
 expect(countLists([contact({lists:['retornos']}) as never])).toEqual({todos:1,ativo:1,retornos:1})
})
