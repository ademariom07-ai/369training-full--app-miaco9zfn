import React from 'react'
import {describe,it,expect} from 'vitest'
import {renderToStaticMarkup} from 'react-dom/server'
import {RoleOverview,RoleShell,pickView,roleKind,roleMenu} from './RoleHome'

const ids=(role:'aluno'|'profissional'|'admin',approved=false)=>roleMenu({role,approved}).map(item=>item.id)
describe('home individual por perfil verificado',()=>{
 it('classifica aluno, parceiro aprovado, parceiro pendente e admin',()=>{
  expect(roleKind({role:'aluno',approved:false})).toBe('aluno')
  expect(roleKind({role:'profissional',approved:true})).toBe('parceiro')
  expect(roleKind({role:'profissional',approved:false})).toBe('parceiro_pendente')
  expect(roleKind({role:'admin',approved:false})).toBe('admin')
 })
 it('aluno recebe profissionais e treino, sem administração nem gestão de agenda',()=>{
  const menu=ids('aluno');expect(menu).toEqual(expect.arrayContaining(['inicio','profissionais','treino','agenda','parceiro','perfil']))
  for(const id of ['aprovacoes','participantes','ranking','alunos','treinos','meus-videos','feed'])expect(menu).not.toContain(id)
 })
 it('parceiro aprovado recebe alunos, agenda e treinos sem administração',()=>{
  const menu=ids('profissional',true);expect(menu).toEqual(expect.arrayContaining(['alunos','agenda','treinos','perfil']));expect(menu).not.toContain('cadastro');expect(menu).not.toContain('meus-videos')
  for(const id of ['aprovacoes','participantes','financeiro'])expect(menu).not.toContain(id)
 })
 it('parceiro pendente não recebe funções ainda não autorizadas',()=>{
  const menu=ids('profissional');expect(menu).toContain('perfil')
  for(const id of ['alunos','treinos','aprovacoes','meus-videos'])expect(menu).not.toContain(id)
 })
 it('admin recebe aprovações, participantes, serviços, vídeos e rascunhos',()=>{
  const menu=ids('admin');for(const id of ['aprovacoes','feed','participantes','servicos','biblioteca','financeiro','ranking'])expect(menu).toContain(id)
  for(const id of ['treino','treinos','alunos'])expect(menu).not.toContain(id)
 })
 it('endereço com tela de outro perfil volta para a visão geral',()=>{
  expect(pickView({role:'aluno',approved:false},'aprovacoes')).toBe('inicio')
  expect(pickView({role:'profissional',approved:false},'alunos')).toBe('inicio')
  expect(pickView({role:'admin',approved:false},'ranking')).toBe('ranking')
 })
 it('saudação usa o primeiro nome e a visão geral lista os atalhos do perfil',()=>{
  const shell=renderToStaticMarkup(<RoleShell profile={{role:'aluno',approved:false,display_name:'Maria da Silva'}} view="inicio" onView={()=>{}} busy={false} onRefresh={()=>{}} onLogout={()=>{}}><p>conteúdo</p></RoleShell>)
  expect(shell).toContain('Olá, Maria');expect(shell).toContain('aria-current="page"')
  const overview=renderToStaticMarkup(<RoleOverview profile={{role:'admin',approved:false}} onView={()=>{}}/>)
  expect(overview).toContain('Aprovações');expect(overview).not.toContain('Meu treino')
 })
})
it('cadastro e meus vídeos abrem dentro de Meu perfil',()=>{
 expect(pickView({role:'profissional',approved:true},'meus-videos')).toBe('perfil')
 expect(pickView({role:'profissional',approved:false},'cadastro')).toBe('perfil')
 expect(pickView({role:'aluno',approved:false},'meus-videos')).toBe('perfil')
})
it('cartões da visão geral são atalhos para as funções',()=>{
 const html=renderToStaticMarkup(<RoleOverview profile={{role:'profissional',approved:true}} onView={()=>{}}/>)
 expect(html).toContain('Toque em um item para abrir');expect((html.match(/<button/g)||[]).length).toBeGreaterThanOrEqual(6)
 const aluno=renderToStaticMarkup(<RoleOverview profile={{role:'aluno',approved:false}} onView={()=>{}}/>)
 expect(aluno).toContain('Agenda fácil');expect((aluno.match(/<button/g)||[]).length).toBeGreaterThanOrEqual(6)
})
