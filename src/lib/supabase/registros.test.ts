import {describe,expect,it} from 'vitest'
import {registrationLabel,registrationProblem} from './verification'
import {videoFileProblem} from './videoFeed'

const base={number:'',uf:'',entity:'',modality:'',graduation:''}
describe('registros profissionais (SQL 65)',()=>{
 it('conselho exige número com dígito e UF',()=>{
  expect(registrationProblem({...base,kind:'cref'})).toBe('Informe o número do registro.')
  expect(registrationProblem({...base,kind:'cref',number:'123456-G'})).toBe('Escolha o estado (UF).')
  expect(registrationProblem({...base,kind:'crp',number:'06/123456',uf:'SP'})).toBeNull()
 })
 it('artes marciais exigem federação, modalidade e graduação; número é opcional',()=>{
  expect(registrationProblem({...base,kind:'arte_marcial',entity:'CBJJ',modality:'Jiu-jitsu'})).toBe('Informe a federação, a modalidade e a graduação.')
  expect(registrationProblem({...base,kind:'arte_marcial',entity:'CBJJ',modality:'Jiu-jitsu',graduation:'Faixa preta'})).toBeNull()
  expect(registrationProblem({...base,kind:'arte_marcial',number:'CBJJ',entity:'CBJJ',modality:'Jiu-jitsu',graduation:'Faixa preta'})).toMatch(/precisa ter números/)
 })
 it('monta o rótulo',()=>{
  expect(registrationLabel({kind:'cref',number:'123456-G',uf:'SP',entity:null,modality:null,graduation:null})).toBe('CREF 123456-G/SP')
  expect(registrationLabel({kind:'arte_marcial',number:'45',uf:null,entity:'CBJJ',modality:'Jiu-jitsu',graduation:'Faixa preta'})).toBe('CBJJ nº 45 · Jiu-jitsu · Faixa preta')
 })
})
describe('vídeo em arquivo',()=>{
 it('aceita MP4/WEBM/MOV até 50 MB',()=>{
  expect(videoFileProblem({name:'treino.mp4',type:'video/mp4',size:10*1024*1024})).toBeNull()
  expect(videoFileProblem({name:'IMG_1.MOV',type:'video/quicktime',size:1000})).toBeNull()
  expect(videoFileProblem({name:'foto.jpg',type:'image/jpeg',size:1000})).toBe('Use um vídeo MP4, WEBM ou MOV.')
  expect(videoFileProblem({name:'longo.mp4',type:'video/mp4',size:51*1024*1024})).toMatch(/até 50 MB/)
 })
})
import {needsApproval,PendingApproval,PENDING_MESSAGE} from './dataChanges'
describe('alterações com aprovação (SQL 68)',()=>{
 it('reconhece o bloqueio do servidor e avisa que virou pedido',()=>{
  expect(needsApproval({message:'ALTERACAO_PRECISA_APROVACAO'})).toBe(true)
  expect(needsApproval({message:'Celular inválido.'})).toBe(false)
  expect(needsApproval(null)).toBe(false)
  const e=new PendingApproval();expect(e.name).toBe('PendingApproval');expect(e.message).toBe(PENDING_MESSAGE)
 })
})
