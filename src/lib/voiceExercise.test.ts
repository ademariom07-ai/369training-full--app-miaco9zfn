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
