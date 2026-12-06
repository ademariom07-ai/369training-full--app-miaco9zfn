import {describe,expect,it} from 'vitest'
import {parseReais} from './carteira'

describe('valor do saque',()=>{
 it('aceita reais com vírgula, ponto de milhar e R$',()=>{expect(parseReais('25,50')).toBe(2550);expect(parseReais('R$ 1.234,5')).toBe(123450);expect(parseReais('10')).toBe(1000)})
 it('recusa texto e mais de 2 casas',()=>{expect(parseReais('abc')).toBeNaN();expect(parseReais('1,234')).toBeNaN();expect(parseReais('')).toBeNaN()})
})
