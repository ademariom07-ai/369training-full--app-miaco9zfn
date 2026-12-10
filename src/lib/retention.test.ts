import {expect,it} from 'vitest'
import {retentionList} from './retention'
import {parseIsisResponse} from './supabase/isis'
import {storyLines} from './shareImages'
import type {Session} from './supabase/routines'

const ses=(student:string,date:string,o:Partial<Session>={}):Session=>({session_id:student+date,plan_id:'p',plan_title:'T',student_id:student,student_name:student,day_key:'seg',day_name:'A',done_on:date,effort:6,pain:0,note:null,updated_at:'',entries:[{name:'Supino',done:true,sets:3,reps:'10',load:'20 kg'}],...o})
it('retenção: dor primeiro, depois parado, nunca começou, frequência caindo e recorde para elogiar',()=>{
 const today='2026-12-10'
 const students=['dor','parado','nunca','caindo','recorde','ok'].map(id=>({student_id:id,name:id.toUpperCase()+' Silva',accepted_at:'2026-11-01T12:00:00Z'}))
 const sessions=[ses('dor','2026-12-08',{pain:2,note:'joelho'}),ses('parado','2026-11-20'),
  ...['2026-11-14','2026-11-16','2026-11-18','2026-11-20','2026-11-23','2026-11-25','2026-11-27','2026-11-30','2026-12-02','2026-12-05'].map(d=>ses('caindo',d)),
  ses('recorde','2026-12-01'),ses('recorde','2026-12-09',{entries:[{name:'Supino',done:true,sets:3,reps:'10',load:'24 kg'}]}),ses('ok','2026-12-09')]
 const r=retentionList(students,sessions,today)
 expect(r.map(i=>i.reason)).toEqual(['dor','parado','nunca','caindo','recorde'])
 expect(r[0].detail).toContain('dor forte');expect(r[0].message).toContain('Oi, DOR!')
 expect(r[1].detail).toContain('há 20 dias')
 expect(r[4].message).toContain('24 kg')
})
it('Ísis: mensagem pronta para aluno do app vira cartão de mensagem',()=>{
 const id='11111111-1111-4111-8111-111111111111'
 const {results}=parseIsisResponse({reply:'ok',results:[{type:'aluno_mensagem',student_id:id,student_name:'Ana',plan_id:null,status:'mensagem',message:'Oi, Ana!',whatsapp:null}]})
 expect(results[0]).toMatchObject({type:'aluno_mensagem',student_id:id,message:'Oi, Ana!'})
})
it('cartão dos stories: volume em destaque na musculação e minutos no aeróbico',()=>{
 const base={dayName:'Treino A',date:'10/12',minutes:45,doneSets:12,exercises:5,volumeKg:5230,records:[],weekCount:2,coach:'Rafael',cardio:false}
 expect(storyLines(base).big).toEqual({value:'5.230',unit:'kg levantados'})
 expect(storyLines(base).week).toBe('2º treino da semana');expect(storyLines(base).coach).toBe('Treino de Rafael')
 expect(storyLines({...base,cardio:true}).big).toEqual({value:'45',unit:'min'})
})
