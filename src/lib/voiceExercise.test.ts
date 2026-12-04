import {describe,expect,it} from 'vitest'
import {parseSpokenExercises,wordsToDigits} from './voiceExercise'

describe('ditado de exercícios',()=>{
 it('frase completa',()=>{expect(parseSpokenExercises('agachamento livre 4 séries de 12 descanso 60 segundos carga 20 quilos observação desça até 90 graus')).toEqual([{name:'Agachamento livre',sets:4,reps:'12',rest:'60s',load:'20 kg',notes:'Desça até 90 graus'}])})
 it('números por extenso, faixa de repetições, minuto e meio e dois exercícios',()=>{const r=parseSpokenExercises('Supino reto, três séries de oito a doze repetições, descanso de um minuto e meio, carga de 30 kg próximo prancha 3 séries de 30 segundos descanso 45 segundos')
  expect(r).toEqual([{name:'Supino reto',sets:3,reps:'8-12',rest:'90s',load:'30 kg',notes:''},{name:'Prancha',sets:3,reps:'30s',rest:'45s',load:'',notes:''}])})
 it('formatos curtos',()=>{expect(parseSpokenExercises('leg press 4x10 carga 100 quilos')[0]).toMatchObject({name:'Leg press',sets:4,reps:'10',load:'100 kg'})
  expect(parseSpokenExercises('rosca direta quatro por quinze descanso 1 minuto')[0]).toMatchObject({name:'Rosca direta',sets:4,reps:'15',rest:'1 min'})
  expect(parseSpokenExercises('Exercício remada curvada 3 séries 12 repetições carga leve')[0]).toMatchObject({name:'Remada curvada',sets:3,reps:'12',load:'leve'})})
 it('converte números falados',()=>{expect(wordsToDigits('vinte e cinco, cento e vinte, doze')).toBe('25, 120, 12')})
})
describe('campos ditados um a um',async()=>{
 const v=await import('./voiceExercise')
 it('números falados viram algarismos',()=>{expect(v.spokenNumbers('Faça três séries e use um banco')).toBe('Faça 3 séries e use um banco');expect(v.spokenNumbers('vinte e um segundos')).toBe('21 segundos')})
 it('séries, repetições, descanso e carga',()=>{expect(v.spokenSets('três')).toBe(3);expect(v.spokenSets('Tres séries')).toBe(3);expect(v.spokenReps('oito a doze')).toBe('8-12');expect(v.spokenReps('quinze')).toBe('15');expect(v.spokenReps('trinta segundos')).toBe('30s')
  expect(v.spokenRest('sessenta segundos')).toBe('60s');expect(v.spokenRest('um minuto e meio')).toBe('90s');expect(v.spokenRest('dois minutos')).toBe('2 min');expect(v.spokenRest('quarenta e cinco')).toBe('45s')
  expect(v.spokenLoad('vinte quilos')).toBe('20 kg');expect(v.spokenLoad('leve')).toBe('leve');expect(v.spokenLoad('doze quilos cada lado')).toBe('12 kg cada lado')})
})
