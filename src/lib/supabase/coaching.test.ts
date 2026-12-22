import {expect,it,vi} from 'vitest'
import {coachingPackage,myPendingReviews,reviewCoachingMonth,reviewSession,saveCoachingPackage} from './coaching'
const A='11111111-1111-4111-8111-111111111111'
const client=(data:unknown,error:unknown=null)=>{const rpc=vi.fn().mockResolvedValue({data,error});return {rpc,c:{rpc} as never}}
it('chama o banco com os parâmetros certos e valida antes',async()=>{
 const x=client([{professional_id:A,professional_name:null,student_id:A,modality:'online',sessions_month:null,note:null,sessions_done:'2',sessions_reviewed:1,month_rating:null,month_review_open:true}])
 const p=await coachingPackage(null,x.c);expect(x.rpc).toHaveBeenCalledWith('coaching_package',{p_student:null});expect(p).toMatchObject({modality:'online',sessions_done:2,professional_name:'Seu profissional',month_review_open:true})
 expect(await coachingPackage(A,client([]).c)).toBeNull()
 await expect(coachingPackage('x',x.c)).rejects.toThrow('Aluno inválido')
 const s=client(null);await saveCoachingPackage({student:A,modality:'offline',sessions:8,note:'  oi  '},s.c)
 expect(s.rpc).toHaveBeenCalledWith('save_coaching_package',{p_student:A,p_modality:'offline',p_sessions:null,p_note:'oi'})
 await expect(saveCoachingPackage({student:A,modality:'online',sessions:0,note:''},s.c)).rejects.toThrow('1 a 60')
 const r=client([{kind:'aula',ref:A,professional_id:A,professional_name:'L',title:'Aula',starts_at:'2026-12-22T10:00:00Z',month:null},{kind:'outro',ref:A}])
 expect(await myPendingReviews(r.c)).toHaveLength(1)
 const v=client(null);await reviewSession(A,true,5,' boa ',v.c);expect(v.rpc).toHaveBeenCalledWith('review_session',{p_appointment:A,p_happened:true,p_rating:5,p_comment:'boa'})
 await reviewSession(A,false,null,'',v.c);expect(v.rpc).toHaveBeenLastCalledWith('review_session',{p_appointment:A,p_happened:false,p_rating:null,p_comment:null})
 await expect(reviewSession(A,true,0,'',v.c)).rejects.toThrow('1 a 5')
 await reviewCoachingMonth(A,4,'',v.c);expect(v.rpc).toHaveBeenLastCalledWith('review_coaching_month',{p_pro:A,p_rating:4,p_comment:null})
 await expect(reviewSession(A,true,5,'',client(null,{message:'Você já avaliou esta aula.'}).c)).rejects.toThrow('Você já avaliou esta aula.')
})
