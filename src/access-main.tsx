import {createRoot} from 'react-dom/client'
import SupabaseAccount from './pages/SupabaseAccount'
import UpdateNotice from './components/UpdateNotice'
import './main.css'
import {setupPwa} from './lib/pwa'
setupPwa()
// Se uma parte do app não carregar (versão guardada no aparelho mais antiga que a publicada), recarrega uma vez.
window.addEventListener('vite:preloadError',event=>{try{if(sessionStorage.getItem('369-reload')==='1')return;sessionStorage.setItem('369-reload','1');event.preventDefault();window.location.reload()}catch{/* sem armazenamento */}})
window.addEventListener('load',()=>{setTimeout(()=>{try{sessionStorage.removeItem('369-reload')}catch{/* sem armazenamento */}},10000)})
// Fonte dos títulos (Montserrat) carregada depois da tela, sem travar a abertura; até chegar, usa a fonte do aparelho.
function loadHeadingFont(){try{const l=document.createElement('link');l.rel='stylesheet';l.href='https://fonts.googleapis.com/css2?family=Montserrat:wght@600;700;800&display=swap';document.head.appendChild(l)}catch{/* sem fonte extra */}}
createRoot(document.getElementById('root')!).render(<><header className="border-b bg-lime-200 p-4 text-slate-900"><a href="/" className="font-semibold">← 369 WELLNESS · Início</a><p className="mt-2 text-sm">Foco, disciplina e estratégia para o seu bem-estar.</p></header><SupabaseAccount redirectPath="/acesso.html"/><UpdateNotice/></>)
if(typeof requestIdleCallback==='function')requestIdleCallback(loadHeadingFont,{timeout:1500});else setTimeout(loadHeadingFont,300)
