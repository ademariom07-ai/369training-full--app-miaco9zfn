// @vitest-environment jsdom
import {describe,expect,it} from 'vitest'
import {takeMpReturn,takeReturnFlag} from './payments'

const go=(url:string)=>window.history.replaceState(null,'',url)
describe('volta do Mercado Pago',()=>{
 it('lê payment_id e external_reference e limpa o endereço',()=>{go('/acesso?pagamento=ok&collection_id=123&payment_id=123&status=approved&external_reference=0b3c5e1a-1111-2222-3333-444455556666#agenda')
  expect(takeReturnFlag('pagamento')).toBe('ok')
  expect(takeMpReturn()).toEqual({payment_id:'123',reference:'0b3c5e1a-1111-2222-3333-444455556666'})
  expect(window.location.search).toBe('');expect(window.location.hash).toBe('#agenda')})
 it('parâmetros depois do # também',()=>{go('/acesso?plano=ok#plano?payment_id=987&external_reference=ord:abc')
  expect(takeMpReturn()).toEqual({payment_id:'987',reference:'ord:abc'});expect(window.location.hash).toBe('#plano')})
 it('sem retorno não mexe em nada',()=>{go('/acesso#treino');expect(takeMpReturn()).toBeNull();expect(window.location.hash).toBe('#treino')})
})
