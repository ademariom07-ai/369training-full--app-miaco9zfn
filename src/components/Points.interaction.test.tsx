// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot,type Root} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
const api=vi.hoisted(()=>({mine:vi.fn(),ranking:vi.fn(),referral:vi.fn(),months:vi.fn(),admin:vi.fn(),close:vi.fn(),cfg:vi.fn(),save:vi.fn(),cbMonths:vi.fn(),total:vi.fn(),confirm:vi.fn(),redo:vi.fn(),memberNo:vi.fn()}))
vi.mock('@/lib/supabase/points',async orig=>({...(await orig() as object),myPoints:api.mine,pointsRanking:api.ranking,myReferral:api.referral,pointsMonths:api.months,adminPoints:api.admin,adminClosePoints:api.close,
 myMemberNo:api.memberNo,cashbackSettings:api.cfg,saveCashbackSettings:api.save,cashbackMonths:api.cbMonths,setCashbackTotal:api.total,confirmCashback:api.confirm,recalculatePoints:api.redo}))
import MyPoints,{AdminPoints} from './Points'
import {referralLink,rememberReferral} from '@/lib/supabase/points'
import {roleMenu} from './RoleHome'

let host:HTMLDivElement,root:Root
beforeEach(()=>{Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});for(const f of Object.values(api))f.mockReset();api.months.mockResolvedValue(['2026-11-01']);api.memberNo.mockResolvedValue(57)
 host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(async()=>{await act(async()=>root.unmount());host.remove()})

it('aparece no menu de aluno, parceiro e admin',()=>{
 expect(roleMenu({role:'aluno',approved:false}).some(v=>v.id==='pontos')).toBe(true)
 expect(roleMenu({role:'profissional',approved:true}).some(v=>v.id==='pontos')).toBe(true)
 expect(roleMenu({role:'admin',approved:true}).some(v=>v.id==='pontos-admin')).toBe(true)
})
const norm=(t:string|null)=>(t||'').replace(/\s/g,' ')
it('mostra os pontos, a posição, o cashback, o link de indicação, o ranking único e o histórico',async()=>{
 api.mine.mockResolvedValue([{month:'2026-12-01',closed:false,audience:'parceiro',tier:'basico',coefficient:1,services:4,referrals:3,rating:4.8,months:3,points:19.8,place:2,participants:40,grp:'topo',cashback_cents:4550,cashback_status:'estimado'},
  {month:'2026-11-01',closed:true,audience:'parceiro',tier:'basico',coefficient:1,services:2,referrals:0,rating:4.5,months:2,points:8.5,place:5,participants:38,grp:'topo',cashback_cents:1200,cashback_status:'confirmado'},
  {month:'2026-10-01',closed:true,audience:'parceiro',tier:'basico',coefficient:1,services:1,referrals:0,rating:5,months:1,points:7,place:9,participants:30,grp:'rede',cashback_cents:300,cashback_status:'previa'}])
 api.referral.mockResolvedValue({code:'ABC1234',month_count:3,total:12})
 api.ranking.mockResolvedValue([{place:1,name:null,initials:'R.F.',member_no:12,points:302,cashback_cents:72727,me:false,my_pro:false},{place:2,name:'Paula P.',initials:'P.P.',member_no:57,points:19.8,cashback_cents:4550,me:true,my_pro:false},
  {place:9,name:'Caio M.',initials:'C.M.',member_no:3,points:7,cashback_cents:0,me:false,my_pro:true},
  {place:12,name:'Duda R.',initials:'D.R.',member_no:80,points:5,cashback_cents:0,me:false,my_pro:false,my_student:true}])
 await act(async()=>root.render(<MyPoints/>))
 const t=norm(host.textContent)
 expect(t).toContain('19,8');expect(t).toContain('2º de 40');expect(t).toContain('aulas concluídas no mês com avaliação');expect(t).toContain('Plano × serviços × indicações12')
 expect(t).toContain('Meu cashback');expect(t).toContain('R$ 45,50');expect(t).toContain('no topo da rede');expect(t).toContain('R$ 12,00');expect(t).toContain('R$ 3,00')
 expect(t).toContain('/acesso?indicacao=ABC1234');expect(t).toContain('Paula P. (você)');expect(t).toContain('Nº 0012 · R.F.');expect(t).not.toContain('Rui');expect(t).toContain('Caio M. (seu profissional)');expect(t).toContain('Duda R. (seu aluno)');expect(t).toContain('(Nº 0057)');expect(t).toContain('R$ 727,27');expect(t).toContain('nov/2026');expect(t).toContain('em conferência')
 expect(api.ranking).toHaveBeenCalledWith(null)
})
it('admin vê a rede, ajusta e confirma o cashback e fecha o mês anterior',async()=>{
 api.admin.mockResolvedValue([{place:1,user_id:'u1',name:'Rui Fixo',audience:'parceiro',tier:'pro_parceiro',coefficient:2,services:150,referrals:0,rating:5,months:3,points:308,grp:'topo',cashback_cents:72727}]);api.close.mockResolvedValue(42)
 api.cfg.mockResolvedValue({percent:10,top_network:20,top_share:80,ratio_top:10,ratio_rest:10,referral_cap:0,month_revenue_cents:500000,month_pool_cents:50000})
 api.cbMonths.mockResolvedValue([{month:'2026-11-01',revenue_cents:1000000,percent:10,total_cents:100000,status:'previa',people:40,paid_people:40,confirmed_at:null}])
 api.save.mockResolvedValue(undefined);api.total.mockResolvedValue(undefined);api.confirm.mockResolvedValue(40)
 await act(async()=>root.render(<AdminPoints/>))
 const t=norm(host.textContent)
 expect(t).toContain('Rui Fixo');expect(t).toContain('Pro Parceiro');expect(t).toContain('R$ 727,27');expect(t).toContain('R$ 5.000,00');expect(t).toContain('R$ 500,00')
 const pct=host.querySelector('input') as HTMLInputElement
 await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(pct,'12');pct.dispatchEvent(new Event('input',{bubbles:true}))})
 await act(async()=>Array.from(host.querySelectorAll('button')).find(b=>b.textContent==='Salvar regras')!.click())
 expect(api.save).toHaveBeenCalledWith({percent:12,top_network:20,top_share:80,ratio_top:10,ratio_rest:10,referral_cap:0})
 vi.spyOn(window,'prompt').mockReturnValue('1.500,50')
 await act(async()=>Array.from(host.querySelectorAll('button')).find(b=>b.textContent==='Ajustar valor')!.click())
 expect(api.total).toHaveBeenCalledWith('2026-11-01',150050)
 vi.spyOn(window,'confirm').mockReturnValue(true)
 await act(async()=>Array.from(host.querySelectorAll('button')).find(b=>b.textContent==='Confirmar')!.click())
 expect(api.confirm).toHaveBeenCalledWith('2026-11-01');expect(host.textContent).toContain('40 pessoas avisadas')
 await act(async()=>Array.from(host.querySelectorAll('button')).find(b=>b.textContent?.startsWith('Fechar o mês anterior'))!.click())
 expect(api.close).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-01$/));expect(host.textContent).toContain('42 pessoas no histórico')
 vi.restoreAllMocks()
})
it('guarda o código do link de indicação',()=>{
 localStorage.clear();rememberReferral('?indicacao=abc1234');expect(localStorage.getItem('369:indicacao')).toBe('ABC1234')
 rememberReferral('?indicacao=<script>');expect(localStorage.getItem('369:indicacao')).toBe('ABC1234')
 expect(referralLink('ABC1234','https://369wellness.app')).toBe('https://369wellness.app/acesso?indicacao=ABC1234')
})
