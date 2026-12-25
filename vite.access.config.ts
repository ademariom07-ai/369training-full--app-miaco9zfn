import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
// Separate access bundle. No legacy application bootstrap or private environment loading.
export default defineConfig({
 envDir:false,publicDir:false,plugins:[react(),{
  name:'supabase-only-access',
  generateBundle(){
   const legacy=[...this.getModuleIds()].filter(id=>/[/\\]pocketbase[/\\]/i.test(id)||id==='pocketbase');
   if(legacy.length)this.error('A área operacional não pode importar PocketBase: '+legacy.join(', '));
  },
 }],base:'/',
 resolve:{alias:{'@':path.resolve(__dirname,'src')}},
 define:{
  // Identifica esta versão publicada; scripts/build-site.mjs grava o mesmo valor em /version.json.
  'import.meta.env.VITE_BUILD_ID':JSON.stringify(process.env.BUILD_ID||'dev'),
  'import.meta.env.VITE_SUPABASE_URL':JSON.stringify('https://elahjmtboqhqqxmoaths.supabase.co'),
  // Anti-robô (Cloudflare Turnstile): chave PÚBLICA do site. Vazia = sem verificação (a secreta fica só no Supabase).
  'import.meta.env.VITE_TURNSTILE_SITE_KEY':JSON.stringify(process.env.TURNSTILE_SITE_KEY||'0x4AAAAAAHBp6lG0Jc59Tg4h'),
  'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':JSON.stringify('sb_publishable_U3WJRl0zpZDEFzAgguf3bQ_ihiwn_-O'),
 },
 build:{outDir:'access-dist',emptyOutDir:true,sourcemap:false,assetsDir:'access-assets',rolldownOptions:{input:path.resolve(__dirname,'acesso.html')}},
})
