import {describe,expect,it} from 'vitest'
import {EQUIPMENT_OPTIONS,joinEquipment,splitEquipment} from './AiRoutine'

describe('equipamentos do treino por IA',()=>{
 it('junta opções marcadas e texto livre',()=>{
  expect(joinEquipment(['Peso do corpo (sem equipamento)','Halteres'],' halteres de 5 kg ')).toBe('Peso do corpo (sem equipamento); Halteres; halteres de 5 kg')
  expect(joinEquipment([],'')).toBe('')
 })
 it('separa de volta o que é opção e o que é texto livre',()=>{
  expect(splitEquipment('Academia convencional (completa); esteira; piscina')).toEqual({picked:['Academia convencional (completa)'],other:'esteira; piscina'})
  expect(splitEquipment('')).toEqual({picked:[],other:''})
 })
 it('limita a 300 caracteres',()=>{
  expect(joinEquipment(EQUIPMENT_OPTIONS,'x'.repeat(200)).length).toBe(300)
 })
})
