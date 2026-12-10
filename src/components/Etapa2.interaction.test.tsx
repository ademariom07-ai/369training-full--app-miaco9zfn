// @vitest-environment jsdom
// Etapa 2 (relacionamento): chat com áudio/imagem, cartão dos stories, painel de retenção e relatório ao aluno.
import React,{act} from 'react'
import {createRoot,type Root} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
const api=vi.hoisted(()=>({list:vi.fn(),open:vi.fn(),read:vi.fn(),send:vi.fn(),media:vi.fn(),url:vi.fn(),image:vi.fn(),save:vi.fn(),links:vi.fn(),story:vi.fn(),report:vi.fn(),share:vi.fn(),profile:vi.fn()}))
vi.mock('@/lib/supabase/chat',async orig=>({...(await orig() as object),listChats:api.list,openChat:api.open,readChat:api.read,sendChat:api.send,sendChatMedia:api.media,chatMediaUrl:api.url,sendImageToStudent:api.image}))
vi.mock('@/lib/supabase/routines',async orig=>({...(await orig() as object),saveRoutineSession:api.save}))
vi.mock('@/lib/supabase/exerciseLibrary',async orig=>({...(await orig() as object),useExerciseLibrary:()=>[]}))
vi.mock('@/lib/supabase/participantLinks',()=>({readParticipantLinks:api.links}))
vi.mock('@/lib/supabase/profiles',async orig=>({...(await orig() as object),readOwnProfile:api.profile}))
vi.mock('@/lib/shareImages',async orig=>({...(await orig() as object),workoutStoryImage:api.story,progressReportImage:api.report,shareOrDownload:api.share}))
import Chat from './Chat'
import WorkoutRunner from './WorkoutRunner'
import {RetentionPanel,SendReport} from './WorkoutLog'
import {todayInfo,type Session} from '@/lib/supabase/routines'

const TH='11111111-1111-4111-8111-111111111111',ST='22222222-2222-4222-8222-222222222222'
let host:HTMLDivElement,root:Root
beforeEach(()=>{Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});localStorage.clear();Object.values(api).forEach(f=>f.mockReset())
 host=document.createElement('div');document.body.append(host);root=createRoot(host)
 Object.assign(URL,{createObjectURL:()=>'blob:x',revokeObjectURL:()=>{}})})
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.useRealTimers()})
const norm=(t:string|null)=>(t||'').replace(/\s/g,' ')
const btn=(label:string)=>Array.from(host.querySelectorAll('button')).find(b=>norm(b.textContent).includes(label)||b.getAttribute('aria-label')===label)!
const click=async(label:string)=>act(async()=>btn(label).click())
const flush=()=>act(async()=>{await new Promise(r=>setTimeout(r,0))})

it('chat: mostra áudio e imagem, grava mensagem de voz e envia imagem com a legenda',async()=>{
 api.list.mockResolvedValue([{thread_id:TH,kind:'vinculo',title:'Ana',last_body:null,last_message_at:null,unread:0,can_send:true,counterpart_id:ST}])
 api.open.mockResolvedValue(TH);api.url.mockResolvedValue('blob:media')
 api.read.mockResolvedValueOnce([
  {message_id:1,mine:false,sender_label:'Ana',body:'🎤 Mensagem de voz (1:15)',created_at:new Date().toISOString(),attachment:{kind:'audio',path:'p1',seconds:75}},
  {message_id:2,mine:false,sender_label:'Ana',body:'Meu gráfico',created_at:new Date().toISOString(),attachment:{kind:'imagem',path:'p2',seconds:null}}]).mockResolvedValue([])
 // Microfone simulado.
 class FakeRecorder{static isTypeSupported(t:string){return t.startsWith('audio/webm')};mimeType='audio/webm;codecs=opus';ondataavailable:((e:{data:Blob})=>void)|null=null;onstop:(()=>void)|null=null
  start(){};stop(){this.ondataavailable?.({data:new Blob(['x'],{type:'audio/webm'})});this.onstop?.()}}
 Object.assign(globalThis,{MediaRecorder:FakeRecorder});Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>({getTracks:()=>[{stop(){}}]})}})
 await act(async()=>root.render(<Chat owner="o" role="profissional" startWith={ST}/>));await flush()
 let t=norm(host.textContent)
 expect(t).toContain('Ouvir (1:15)');expect(t).not.toContain('🎤 Mensagem de voz (1:15)') // o texto padrão some atrás do player
 expect(host.querySelector('img[alt="Meu gráfico"]')).not.toBeNull();expect(t).toContain('Meu gráfico')
 await click('Ouvir (1:15)');await flush();expect(host.querySelector('audio')?.getAttribute('src')).toBe('blob:media')
 // Grava e envia áudio.
 await click('Gravar mensagem de voz');await flush()
 expect(norm(host.textContent)).toContain('Gravando 0:00')
 await click('Enviar áudio');await flush()
 expect(api.media).toHaveBeenCalledWith(TH,'audio',expect.any(Blob),{seconds:1,caption:''})
 // Imagem com legenda (o texto digitado).
 const ta=host.querySelector('textarea')!;await act(async()=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(ta,'Olha isso');ta.dispatchEvent(new Event('input',{bubbles:true}))})
 const input=host.querySelector('input[type=file]') as HTMLInputElement,file=new File(['i'],'g.png',{type:'image/png'})
 await act(async()=>{Object.defineProperty(input,'files',{configurable:true,value:[file]});input.dispatchEvent(new Event('change',{bubbles:true}))});await flush()
 expect(api.media).toHaveBeenLastCalledWith(TH,'imagem',file,{seconds:undefined,caption:'Olha isso'})
})

it('treino salvo: cartão dos stories com nome do profissional, recordes e treino da semana',async()=>{
 api.save.mockResolvedValue('id');api.story.mockResolvedValue(new Blob(['png']));api.share.mockResolvedValue('baixado')
 const day={key:'seg' as const,name:'Treino A',items:[{name:'Supino',sets:1,reps:'10',rest:'10s',load:'30 kg',video:null,notes:''}]}
 const before:Session={session_id:'s',plan_id:'p',plan_title:'T',student_id:'a',student_name:'A',day_key:'qua',day_name:'B',done_on:todayInfo(new Date(Date.now()-2*86400000)).iso,effort:6,pain:0,note:null,updated_at:'',entries:[{name:'Supino',done:true,sets:3,reps:'10',load:'20 kg'}]}
 await act(async()=>root.render(<WorkoutRunner plan="p" day={day} sessions={[before]} coach="Rafael Souza" onClose={()=>{}} onSaved={()=>{}}/>))
 await click('Série feita');await click('Salvar treino');await flush()
 expect(norm(host.textContent)).toContain('Treino salvo! Rafael Souza já pode ver.')
 await click('Compartilhar nos stories');for(let i=0;i<20&&!api.story.mock.calls.length;i++)await flush();await flush()
 expect(api.story).toHaveBeenCalledWith(expect.objectContaining({dayName:'Treino A',coach:'Rafael Souza',weekCount:2,volumeKg:220,doneSets:1,records:[{name:'Supino',text:'22 kg'}]}))
 expect(norm(host.textContent)).toContain('Imagem salva no aparelho')
})

it('painel de retenção: lista quem precisa de atenção e envia a mensagem no chat',async()=>{
 const today=todayInfo().iso,old=todayInfo(new Date(Date.now()-10*86400000)).iso
 api.links.mockResolvedValue([{student_id:ST,professional_id:'p',state:'active',version:1,requested_at:'2026-11-01T00:00:00Z',accepted_at:'2026-11-01T00:00:00Z',revoked_at:null,participant_name:'Beatriz Lima'}])
 api.open.mockResolvedValue(TH);api.send.mockResolvedValue(undefined)
 const s:Session={session_id:'s',plan_id:'p',plan_title:'T',student_id:ST,student_name:'Beatriz Lima',day_key:'seg',day_name:'A',done_on:old,effort:6,pain:0,note:null,updated_at:'',entries:[]}
 await act(async()=>root.render(<RetentionPanel owner="o" sessions={[s]}/>));await flush()
 const t=norm(host.textContent);expect(t).toContain('Beatriz Lima');expect(t).toContain('Parado');expect(t).toContain('Último treino há 10 dias')
 expect(today).not.toBe(old)
 await click('Mandar mensagem');await click('Enviar no chat do app');await flush()
 expect(api.send).toHaveBeenCalledWith(TH,expect.stringContaining('Oi, Beatriz!'))
 expect(norm(host.textContent)).toContain('✓ Mensagem enviada')
})

it('relatório de evolução: gera a imagem, mostra a prévia e envia ao aluno no chat',async()=>{
 api.profile.mockResolvedValue({display_name:'Rafael Souza'});api.report.mockResolvedValue(new Blob(['png']));api.image.mockResolvedValue(TH)
 const s:Session={session_id:'s',plan_id:'p',plan_title:'T',student_id:ST,student_name:'Beatriz Lima',day_key:'seg',day_name:'A',done_on:'2026-12-01',effort:6,pain:1,note:null,updated_at:'',entries:[{name:'Supino',done:true,sets:3,reps:'10',load:'20 kg'}]}
 await act(async()=>root.render(<SendReport sessions={[s]} student={ST} studentName="Beatriz Lima"/>))
 await click('Enviar relatório de evolução para Beatriz');await flush()
 expect(api.report).toHaveBeenCalledWith(expect.objectContaining({student:'Beatriz',coach:'Rafael Souza'}))
 expect(api.report.mock.calls[0][0].highlights.join(' ')).not.toContain('dor') // dor não vai no relatório para o aluno
 expect(host.querySelector('img[alt="Relatório de evolução de Beatriz"]')).not.toBeNull()
 await click('Enviar no chat');await flush()
 expect(api.image).toHaveBeenCalledWith(ST,expect.any(Blob),expect.stringContaining('Oi, Beatriz!'))
 expect(norm(host.textContent)).toContain('✓ Enviado no chat para Beatriz.')
})
