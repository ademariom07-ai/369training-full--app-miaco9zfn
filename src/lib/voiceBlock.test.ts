import {describe,expect,it} from 'vitest'
import {parseSpokenBlock,parseSpokenBlocks,spokenDistance,spokenDuration} from './voiceExercise'
import {durationSeconds,itemSummary} from './trainingModes'

describe('ditado de blocos aeróbicos',()=>{
 it('tiros de corrida',()=>{expect(parseSpokenBlock('tiros oito vezes de 400 metros pace 4 e 30 descanso 90 segundos trote')).toMatchObject({name:'Tiros',sets:8,dist:'400 m',intensity:'4:30 /km',rest:'90s trote'})})
 it('esteira com zona',()=>{expect(parseSpokenBlock('esteira 20 minutos zona 2')).toMatchObject({name:'Esteira',dur:'20 min',intensity:'zona 2'})})
 it('bike sprint com cadência',()=>{expect(parseSpokenBlock('sprint 6 vezes de 30 segundos cadência 110 descanso 90 segundos')).toMatchObject({name:'Sprint',sets:6,dur:'30s',intensity:'cadência 110',rest:'90s'})})
 it('vários blocos e intensidade em palavra',()=>{const b=parseSpokenBlocks('aquecimento 10 minutos leve próximo rodagem 5 quilômetros moderado');expect(b).toHaveLength(2);expect(b[0]).toMatchObject({name:'Aquecimento',dur:'10 min',intensity:'leve'});expect(b[1]).toMatchObject({name:'Rodagem',dist:'5 km',intensity:'moderado'})})
 it('campos isolados',()=>{expect(spokenDuration('quinze minutos')).toBe('15 min');expect(spokenDistance('cinco quilômetros')).toBe('5 km');expect(spokenDistance('400 metros')).toBe('400 m')})
 it('tempo em segundos e resumo',()=>{expect(durationSeconds('10 min')).toBe(600);expect(durationSeconds('40s')).toBe(40);expect(durationSeconds('1:30')).toBe(90);expect(durationSeconds('1h30')).toBe(5400)
  expect(itemSummary('corrida',{sets:8,reps:'',rest:'90s',load:'',dist:'400 m',intensity:'4:30 /km'})).toContain('400 m')})
})
