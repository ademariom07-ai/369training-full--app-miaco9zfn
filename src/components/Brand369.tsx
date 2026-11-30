import React,{useState} from 'react'
import {Play} from 'lucide-react'

// Conceito da marca 369 WELLNESS (sem a história pessoal do fundador).
export const BRAND_NUMBERS=[
 {n:'3',pillar:'Foco no essencial',text:'Toda vida precisa de três coisas para existir: ar, água e alimento.'},
 {n:'6',pillar:'Disciplina de todo dia',text:'Na tradição, o mundo foi feito em seis dias, o mais puro exemplo de constância e disciplina. No sétimo, veio o descanso.'},
 {n:'9',pillar:'Estratégia para o resultado',text:'E toda vida nova leva nove meses para nascer.'},
]
export const BRAND_TESLA='Dizem que Tesla via no 3, 6 e 9 a chave do universo. A gente vê a chave da sua saúde, da sua evolução física e mental, e do valor que você dá a si mesmo: o básico bem-feito, o cuidado de todo dia e o tempo de deixar o seu bem-estar acontecer.'
export const BRAND_SIGN='Respire. Repita. Renasça.'

export function Manifesto({compact=false}:{compact?:boolean}){
 return <section aria-label="O que é 369" className="space-y-3 rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-5">
  <h3 className="text-xl font-extrabold">Por que 369?</h3>
  <div className="grid gap-3 md:grid-cols-3">{BRAND_NUMBERS.map(b=><article key={b.n} className="rounded-[10px_22px_10px_22px] bg-[#f4f9e8] p-4">
   <p className="flex items-baseline gap-2"><span className="text-4xl font-extrabold leading-none text-[#33325a]">{b.n}</span><span className="text-sm font-bold uppercase tracking-wider text-[#6a8a27]">{b.pillar}</span></p>
   <p className="mt-2 text-sm">{b.text}</p></article>)}</div>
  {!compact&&<p className="max-w-3xl">{BRAND_TESLA}</p>}
  <p className="text-lg font-extrabold text-[#33325a]">{BRAND_SIGN} <span className="font-semibold text-[#626274]">369 WELLNESS, seu universo de saúde e bem-estar.</span></p>
 </section>
}

// Vídeo da Ísis apresentando a 369 (primeiro item do feed na Visão geral).
// Arquivo: site/assets/brand/isis-369.mp4 (+ capa isis-369.jpg). Enquanto não existir, mostra o cartão com o texto.
const VIDEO='/assets/brand/isis-369.mp4',POSTER='/assets/brand/isis-369.jpg'
export function IsisIntro(){
 const [ok,setOk]=useState(true),[poster,setPoster]=useState(true)
 return <section aria-label="Ísis apresenta a 369" className="overflow-hidden rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white">
  {ok?<video className="block aspect-video w-full bg-[#33325a] object-cover" src={VIDEO} poster={poster?POSTER:undefined} controls playsInline preload="metadata"
   onError={()=>setOk(false)}>Seu navegador não reproduz este vídeo.</video>
   :<div className="flex aspect-[21/9] w-full items-center justify-center bg-[#33325a] p-6 text-center text-[#f7f6f2]"><div className="space-y-2">
    <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#a5ce41] text-[#33325a]"><Play aria-hidden="true" className="h-7 w-7"/></span>
    <p className="text-2xl font-extrabold text-[#f7f6f2]">3 · 6 · 9</p><p className="text-[#d5d4e1]">{BRAND_SIGN}</p></div></div>}
  <img src={POSTER} alt="" hidden onError={()=>setPoster(false)}/>
  <div className="space-y-1 p-4"><p className="text-sm font-bold uppercase tracking-wider text-[#6a8a27]">Ísis · 369 WELLNESS</p>
   <p className="font-semibold">Ar, água e alimento. Seis dias de cuidado e um de descanso. Nove meses para algo novo nascer. {BRAND_SIGN}</p></div>
 </section>
}
