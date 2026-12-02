import {describe,it,expect} from 'vitest'
import React from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import Isis,{CrmResult} from './Isis'
import {parseIsisResponse} from '@/lib/supabase/isis'
import {roleMenu} from './RoleHome'

const id='11111111-1111-4111-8111-111111111111'
describe('Ísis, assistente do profissional',()=>{
 it('aparece no menu do parceiro aprovado e não no do aluno',()=>{
  expect(roleMenu({role:'profissional',approved:true}).some(v=>v.id==='isis')).toBe(true)
  expect(roleMenu({role:'aluno',approved:false}).some(v=>v.id==='isis')).toBe(false)
 })
 it('lê a resposta da função e descarta o que vier fora do formato',()=>{
  const r=parseIsisResponse({reply:' Pronto, tirei o terra. ',results:[{type:'alterar',student_id:id,student_name:'Célia',plan_id:id,status:'rascunho'},{type:'apagar',student_id:id},{type:'criar',student_id:'x'}]})
  expect(r.reply).toBe('Pronto, tirei o terra.');expect(r.results).toHaveLength(1);expect(r.results[0]).toMatchObject({type:'alterar',student_name:'Célia',status:'rascunho'})
  expect(parseIsisResponse(null)).toEqual({reply:'Pronto.',results:[]})
 })
 it('abre com sugestões usando o nome do primeiro aluno',()=>{
  const html=renderToStaticMarkup(<Isis owner="o" onOpenPlans={()=>{}} links={[{student_id:id,professional_id:id,state:'active',participant_name:'Célia Souza',requested_at:''} as never]}/>)
  expect(html).toContain('Sou a <b>Ísis</b>');expect(html).toContain('Cria o treino da semana de Célia')
 })
 it('lê resultados do CRM e só aceita links do WhatsApp',()=>{
  const r=parseIsisResponse({reply:'ok',results:[
   {type:'crm_mensagem',student_id:null,student_name:'Bia',plan_id:null,status:'mensagem',contact_id:id,message:'Oi, Bia!',whatsapp:'https://wa.me/5511999998888?text=Oi%2C%20Bia!'},
   {type:'crm_mensagem',student_id:null,student_name:'Zé',plan_id:null,status:'mensagem',contact_id:id,message:'Oi',whatsapp:'https://evil.example/x'},
   {type:'crm_retorno',student_id:null,student_name:'Bia',plan_id:null,status:'crm',contact_id:id,summary:'Retorno qui 10/12 às 09h'}]})
  expect(r.results).toHaveLength(3);expect(r.results[0].whatsapp).toContain('wa.me/5511999998888');expect(r.results[1].whatsapp).toBeNull();expect(r.results[2].contact_id).toBe(id)
  const msg=renderToStaticMarkup(<CrmResult result={r.results[0]}/>)
  expect(msg).toContain('Mensagem para Bia');expect(msg).toContain('Enviar pelo WhatsApp');expect(msg).toContain('Oi, Bia!')
  expect(renderToStaticMarkup(<CrmResult result={r.results[1]}/>)).toContain('Contato sem telefone')
  const linked=renderToStaticMarkup(<CrmResult result={{...r.results[0],student_id:id}} canChat/>)
  expect(linked).toContain('Enviar no chat do app');expect(linked).toContain('Confira e ajuste');expect(msg).not.toContain('Enviar no chat do app')
  expect(renderToStaticMarkup(<CrmResult result={r.results[2]}/>)).toContain('Retorno qui 10/12')
 })
})
