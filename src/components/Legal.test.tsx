import {describe,it,expect} from 'vitest'
import React from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {LegalText} from './Legal'
import {applyProposal,legalBlocks} from '@/lib/supabase/legal'
describe('termos',()=>{
 it('lê o texto simples sem HTML',()=>{
  const b=legalBlocks('# Título\n\n## 1. Seção\nlinha um\nlinha dois\n\n- item a\n- item b')
  expect(b.map(x=>x.kind)).toEqual(['h1','h2','p','ul'])
  expect(b[3].text).toEqual(['item a','item b'])
  const html=renderToStaticMarkup(<LegalText body={'Texto com **negrito** e <script>x</script>'}/>)
  expect(html).toContain('<strong>negrito</strong>')
  expect(html).not.toContain('<script>')
 })
 it('aplica a sugestão do agente: troca o trecho exato ou acrescenta no fim',()=>{
  expect(applyProposal('A antigo B',{find:'antigo',replace:'novo'})).toBe('A novo B')
  expect(applyProposal('A\n',{find:'não existe',replace:'## Nova seção'})).toBe('A\n\n## Nova seção')
  expect(applyProposal('A',{find:'',replace:'B'})).toBe('A\n\nB')
 })
})
