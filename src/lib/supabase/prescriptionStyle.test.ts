import {describe,expect,it,vi} from 'vitest'
import {cleanNames,parseStyle,routineToModelText,saveGyms,saveStyle,splitRotation,splitSize,emptyStyle} from './prescriptionStyle'
import {moveItem,canMoveItem} from '@/lib/routineMove'
import type {TrainingDay} from './routines'

const fakeClient=(error:{message:string}|null=null)=>{const rpc=vi.fn().mockResolvedValue({data:'2026-12-10',error});return {rpc,client:{rpc} as never}}

describe('divisão A–F',()=>{
 it('distribui as fichas em rodízio pelos dias',()=>{
  expect(splitRotation('ABC',['seg','ter','qua','qui','sex']).map(r=>r.letter)).toEqual(['A','B','C','A','B'])
  expect(splitRotation('FB',['seg','qua']).map(r=>r.letter)).toEqual(['Full body','Full body'])
  expect(splitRotation('auto',['seg'])).toEqual([])
  expect([splitSize('ABCDEF'),splitSize('FB'),splitSize('auto')]).toEqual([6,1,0])
 })
})

describe('meu jeito de prescrever',()=>{
 it('limpa listas e lê o que vem do banco com segurança',()=>{
  expect(cleanNames([' Agachamento  livre','agachamento livre','','Prancha'])).toEqual(['Agachamento livre','Prancha'])
  const s=parseStyle({rules:'  Sempre mobilidade ',favorites:['Prancha',3],avoid:null,gyms:[{name:'Centro',equipment:'Halteres'},{name:''}],models:[{name:'ABC',text:'A: peito'},{name:'x'}]})
  expect(s).toEqual({rules:'Sempre mobilidade',favorites:['Prancha'],avoid:[],gyms:[{name:'Centro',equipment:'Halteres'}],models:[{name:'ABC',text:'A: peito'}]})
  expect(parseStyle(null)).toEqual(emptyStyle())
 })
 it('salva com listas limpas e recusa conflitos antes de chamar o banco',async()=>{
  const {rpc,client}=fakeClient()
  await saveStyle({rules:' Regra ',favorites:['Prancha','prancha'],avoid:['Levantamento terra'],gyms:[{name:' Centro ',equipment:'Halteres'}],models:[{name:'M',text:'A: peito'}]},client)
  expect(rpc).toHaveBeenCalledWith('save_prescription_style',{p_rules:'Regra',p_favorites:['Prancha'],p_avoid:['Levantamento terra'],p_gyms:[{name:'Centro',equipment:'Halteres'}],p_models:[{name:'M',text:'A: peito'}]})
  await expect(saveStyle({...emptyStyle(),favorites:['Prancha'],avoid:['PRANCHA']},client)).rejects.toThrow('"Prancha" está em "prefiro" e em "não uso"')
  await expect(saveStyle({...emptyStyle(),models:[{name:'',text:'x'}]},client)).rejects.toThrow('Cada modelo precisa de um nome')
  await expect(saveGyms([{name:'A',equipment:''},{name:'a',equipment:''}],client)).rejects.toThrow('Já existe uma academia')
  expect(rpc).toHaveBeenCalledTimes(1)
 })
 it('mostra a mensagem do banco quando ele recusa',async()=>{
  const {client}=fakeClient({message:'Salve até 5 academias.'})
  await expect(saveGyms([{name:'A',equipment:''}],client)).rejects.toThrow('Salve até 5 academias.')
  const {client:c2}=fakeClient({message:'permission denied for function save_my_gyms'})
  await expect(saveGyms([{name:'A',equipment:''}],c2)).rejects.toThrow('Não foi possível salvar a academia.')
 })
 it('transforma um treino montado em modelo de texto',()=>{
  const text=routineToModelText({title:'T',notes:'Aquecer 5 min',structure:{days:[{key:'seg',name:'Treino A — peito',items:[{name:'Supino reto com barra',sets:4,reps:'8-10',rest:'90s',load:'moderada',video:null,notes:'cotovelos a 45°'}]}]}})
  expect(text).toBe('Orientações: Aquecer 5 min\nSegunda — Treino A — peito: Supino reto com barra 4x8-10 desc 90s moderada (cotovelos a 45°)')
  expect(routineToModelText({title:'D',notes:null,structure:{meals:[]}})).toBe('')
 })
})

describe('arrastar e mover exercícios',()=>{
 const ex=(name:string)=>({name,sets:3,reps:'10',rest:'60s',load:'',video:null,notes:''})
 const days:TrainingDay[]=[{key:'seg',name:'A',items:[ex('1'),ex('2'),ex('3')]},{key:'qua',name:'B',items:[ex('x')]},{key:'sex',name:'Corrida',mode:'corrida',items:[ex('c')]}]
 it('muda a ordem no mesmo dia',()=>{
  expect(moveItem(days,{day:0,index:0},{day:0,index:2})[0].items.map(i=>i.name)).toEqual(['2','3','1'])
  expect(moveItem(days,{day:0,index:2},{day:0,index:0})[0].items.map(i=>i.name)).toEqual(['3','1','2'])
 })
 it('move para outro dia da mesma modalidade, sem esvaziar a origem',()=>{
  const out=moveItem(days,{day:0,index:1},{day:1,index:0})
  expect(out[0].items.map(i=>i.name)).toEqual(['1','3']);expect(out[1].items.map(i=>i.name)).toEqual(['2','x'])
  expect(canMoveItem(days,{day:1,index:0},{day:0,index:0})).toBe(false) // o dia B ficaria vazio
  expect(canMoveItem(days,{day:0,index:0},{day:2,index:0})).toBe(false) // musculação → corrida
  expect(moveItem(days,{day:0,index:0},{day:2,index:0})).toBe(days)
 })
})
