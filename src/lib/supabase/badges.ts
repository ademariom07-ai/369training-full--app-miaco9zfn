import type {SupabaseClient} from '@supabase/supabase-js'
import type {Database} from './database.types'
import {getSupabaseClient} from './client'

// Números do menu (migração 20261210120000). Falha silenciosa: sem números, o app segue normal.
type Client=SupabaseClient<Database>
// Tela do menu → parte que zera ao abrir.
export const SEEN_AREAS:Record<string,string>={agenda:'agenda',treino:'treino',conteudos:'conteudos',treinos:'treinos','meus-conteudos':'meus-conteudos',radar:'radar'}
export async function menuBadges(client:Client=getSupabaseClient()):Promise<Record<string,number>>{
 const {data,error}=await client.rpc('menu_badges')
 if(error||!data||typeof data!=='object')return {}
 const out:Record<string,number>={}
 for(const [k,v] of Object.entries(data as Record<string,unknown>)){const n=Number(v);if(Number.isFinite(n)&&n>0)out[k]=Math.min(99,Math.floor(n))}
 return out
}
export async function markMenuSeen(view:string,client:Client=getSupabaseClient()){
 const area=SEEN_AREAS[view];if(!area)return
 await client.rpc('mark_menu_seen',{p_area:area})
}
