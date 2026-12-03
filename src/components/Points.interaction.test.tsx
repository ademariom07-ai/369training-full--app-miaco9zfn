// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot,type Root} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
const api=vi.hoisted(()=>({mine:vi.fn(),ranking:vi.fn(),referral:vi.fn(),months:vi.fn(),admin:vi.fn(),close:vi.fn()}))
vi.mock('@/lib/supabase/points',async orig=>({...(await orig() as object),myPoints:api.mine,pointsRanking:api.ranking,myReferral:api.referral,pointsMonths:api.months,adminPoints:api.admin,adminClosePoints:api.close}))
import MyPoints,{AdminPoints} from './Points'
import {referralLink,rememberReferral} from '@/lib/supabase/points'
import {roleMenu} from './RoleHome'

let host:HTMLDivElement,root:Root
beforeEach(()=>{Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});for(const f of Object.values(api))f.mockReset();api.months.mockResolvedValue(['2026-11-01'])
 host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(async()=>{await act(async()=>root.unmount());host.remove()})

it('aparece no menu de aluno, parceiro e admin',()=>{
 expect(roleMenu({role:'aluno',approved:false}).some(v=>v.id==='pontos')).toBe(true)
 expect(roleMenu({role:'profissional',approved:true}).some(v=>v.id==='pontos')).toBe(true)
 expect(roleMenu({role:'admin',approved:true}).some(v=>v.id==='pontos-admin')).toBe(true)
})
it('mostra os pontos do mês, a posição, o link de indicação, o ranking e o histórico',async()=>{
 api.mine.mockResolvedValue([{month:'2026-12-01',closed:false,audience:'parceiro',tier:'basico',coefficient:1,services:4,referrals:9,rating:4.8,months:3,points:15.8,place:2,participants:40},
  {month:'2026-11-01',closed:true,audience:'parceiro',tier:'basico',coefficient:1,services:2,referrals:0,rating:4.5,months:2,points:8.5,place:5,participants:38}])
 api.referral.mockResolvedValue({code:'ABC1234',month_count:9,total:12})
 api.ranking.mockResolvedValue([{place:1,name:'Rui F.',points:302,me:false},{place:2,name:'Paula P.',points:15.8,me:true}])
 await act(async()=>root.render(<MyPoints/>))
 expect(host.textContent).toContain('15,8');expect(host.textContent).toContain('2º de 40');expect(host.textContent).toContain('aulas concluídas no mês com avaliação')
 expect(host.textContent).toContain('/acesso?indicacao=ABC1234');expect(host.textContent).toContain('Paula P. (você)');expect(host.textContent).toContain('nov/2026')
 expect(api.ranking).toHaveBeenCalledWith('parceiro',null)
})
it('admin vê os componentes e fecha o mês anterior',async()=>{
 api.admin.mockResolvedValue([{place:1,user_id:'u1',name:'Rui Fixo',tier:'pro_parceiro',coefficient:2,services:150,referrals:0,rating:0,months:3,points:303}]);api.close.mockResolvedValue(42)
 await act(async()=>root.render(<AdminPoints/>))
 expect(host.textContent).toContain('Rui Fixo');expect(host.textContent).toContain('Pro Parceiro')
 await act(async()=>Array.from(host.querySelectorAll('button')).find(b=>b.textContent?.startsWith('Fechar o mês anterior'))!.click())
 expect(api.close).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-01$/));expect(host.textContent).toContain('42 pessoas no histórico')
})
it('guarda o código do link de indicação',()=>{
 localStorage.clear();rememberReferral('?indicacao=abc1234');expect(localStorage.getItem('369:indicacao')).toBe('ABC1234')
 rememberReferral('?indicacao=<script>');expect(localStorage.getItem('369:indicacao')).toBe('ABC1234')
 expect(referralLink('ABC1234','https://369wellness.app')).toBe('https://369wellness.app/acesso?indicacao=ABC1234')
})
