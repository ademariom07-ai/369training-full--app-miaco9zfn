import {expect,it,vi} from 'vitest'
import {assignCoachingPackage,coachingPackage,myPendingReviews,reviewCoachingMonth,reviewSession,saveProPackage} from './coaching'
const A='11111111-1111-4111-8111-111111111111'
const client=(data:unknown,error:unknown=null)=>{const rpc=vi.fn().mockResolvedValue({data,error});return {rpc,c:{rpc} as never}}
it('chama o banco com os parâmetros certos e valida antes',async()=>{
 const x=client([{professional_id:A,professional_name:null,student_id:A,modality:'online',sessions_month:null,note:null,sessions_done:'2',sessions_reviewed:1,month_rating:null,month_review_open:true}])
 const p=await coachingPackage(null,x.c);expect(x.rpc).toHaveBeenCalledWith('coaching_package',{p_student:null});expect(p).toMatchObject({modality:'online',sessions_done:2,professional_name:'Seu profissional',month_review_open:true})
 expect(await coachingPackage(A,client([]).c)).toBeNull()
 await expect(coachingPackage('x',x.c)).rejects.toThrow('Aluno inválido')
 const s=client(A);await saveProPackage({id:null,name:'  Só   planilha ',modality:'offline',price_cents:9900,sessions:8,description:'',active:true},s.c)
 expect(s.rpc).toHaveBeenCalledWith('save_pro_package',{p_id:null,p_name:'Só planilha',p_modality:'offline',p_price_cents:9900,p_sessions:null,p_description:null,p_active:true})
 await expect(saveProPackage({id:null,name:'Online',modality:'online',price_cents:null,sessions:0,description:'',active:true},s.c)).rejects.toThrow('1 a 60')
 await expect(saveProPackage({id:null,name:'X',modality:'online',price_cents:null,sessions:null,description:'',active:true},s.c)).rejects.toThrow('3 a 60')
 await assignCoachingPackage({student:A,package:A,note:' oi ',feeDueDay:5},s.c);expect(s.rpc).toHaveBeenLastCalledWith('assign_coaching_package',{p_student:A,p_package:A,p_note:'oi',p_fee_due_day:5})
 await assignCoachingPackage({student:A,package:null,note:'',feeDueDay:5},s.c);expect(s.rpc).toHaveBeenLastCalledWith('assign_coaching_package',{p_student:A,p_package:null,p_note:null,p_fee_due_day:null})
 const r=client([{kind:'aula',ref:A,professional_id:A,professional_name:'L',title:'Aula',starts_at:'2026-12-22T10:00:00Z',month:null},{kind:'outro',ref:A}])
 expect(await myPendingReviews(r.c)).toHaveLength(1)
 const v=client(null);await reviewSession(A,true,5,' boa ',v.c);expect(v.rpc).toHaveBeenCalledWith('review_session',{p_appointment:A,p_happened:true,p_rating:5,p_comment:'boa'})
 await reviewSession(A,false,null,'',v.c);expect(v.rpc).toHaveBeenLastCalledWith('review_session',{p_appointment:A,p_happened:false,p_rating:null,p_comment:null})
 await expect(reviewSession(A,true,0,'',v.c)).rejects.toThrow('1 a 5')
 await reviewCoachingMonth(A,4,'',v.c);expect(v.rpc).toHaveBeenLastCalledWith('review_coaching_month',{p_pro:A,p_rating:4,p_comment:null})
 await expect(reviewSession(A,true,5,'',client(null,{message:'Você já avaliou esta aula.'}).c)).rejects.toThrow('Você já avaliou esta aula.')
})
