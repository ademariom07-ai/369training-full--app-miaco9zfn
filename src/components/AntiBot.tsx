import React,{useEffect,useRef,useState} from 'react'

// Verificação anti-robô (Cloudflare Turnstile) nas telas de entrar, cadastrar e recuperar senha.
// A chave do site é pública e fica no build (vite.access.config.ts). Sem chave, nada aparece e nada é exigido.
// A chave secreta fica só no Supabase (Authentication → Attack Protection → Captcha), que confere cada token.
type Turnstile={render:(el:HTMLElement,options:Record<string,unknown>)=>string,reset:(id:string)=>void,remove:(id:string)=>void}
declare global{interface Window{turnstile?:Turnstile}}

export const ANTIBOT_SITE_KEY=(import.meta.env.VITE_TURNSTILE_SITE_KEY??'').trim()
export const antiBotOn=()=>ANTIBOT_SITE_KEY.length>0
const SCRIPT='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
let loading:Promise<Turnstile>|null=null
export function loadTurnstile(doc:Document=document):Promise<Turnstile>{
 if(window.turnstile)return Promise.resolve(window.turnstile)
 loading??=new Promise<Turnstile>((ok,fail)=>{
  const s=doc.createElement('script');s.src=SCRIPT;s.async=true
  s.onload=()=>window.turnstile?ok(window.turnstile):fail(Error('turnstile'))
  s.onerror=()=>{loading=null;fail(Error('turnstile'))}
  doc.head.append(s)
 })
 return loading
}

// onToken recebe o token (ou '' quando expira/falha). Mude resetKey depois de cada tentativa: o token vale uma vez só.
export function AntiBot({onToken,resetKey=0}:{onToken:(token:string)=>void,resetKey?:number}){
 const box=useRef<HTMLDivElement>(null),widget=useRef<string|null>(null),cb=useRef(onToken),[error,setError]=useState('')
 cb.current=onToken
 useEffect(()=>{
  if(!antiBotOn())return
  let live=true
  loadTurnstile().then(t=>{
   if(!live||!box.current)return
   widget.current=t.render(box.current,{sitekey:ANTIBOT_SITE_KEY,language:'pt-br',theme:'light',
    callback:(token:string)=>{setError('');cb.current(token)},
    'expired-callback':()=>cb.current(''),
    'error-callback':()=>{cb.current('');setError('A verificação anti-robô falhou. Aguarde um instante ou recarregue a página.')}})
  }).catch(()=>{if(live)setError('Não foi possível carregar a verificação anti-robô. Confira a internet e recarregue a página.')})
  return()=>{live=false;const id=widget.current;widget.current=null;if(id&&window.turnstile)try{window.turnstile.remove(id)}catch{/* já removido */}}
 },[])
 useEffect(()=>{if(!resetKey)return;const id=widget.current;cb.current('');if(id&&window.turnstile)try{window.turnstile.reset(id)}catch{/* recarrega na próxima */}},[resetKey])
 if(!antiBotOn())return null
 return <div className="space-y-1"><div ref={box} aria-label="Verificação anti-robô" className="min-h-[65px]"/>{error&&<p role="alert" className="text-sm">{error}</p>}</div>
}
