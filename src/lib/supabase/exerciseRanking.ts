import type {SupabaseClient} from '@supabase/supabase-js'
import type {Database,Json} from './database.types'
import {getSupabaseClient} from './client'

// Ranking de exercícios por músculo (SQL 75 + 76). A nota final junta três fontes: pesquisa científica,
// profissionais da web (pesquisa automática) e profissionais da 369 (o que eles prescrevem). Só o admin edita.
type Client=SupabaseClient<Database>
export const MUSCLES={peitoral:'Peitoral',dorsal:'Costas (dorsal)',trapezio:'Trapézio',deltoide_anterior:'Ombro (frente)',deltoide_lateral:'Ombro (lateral)',deltoide_posterior:'Ombro (posterior)',
 biceps:'Bíceps',triceps:'Tríceps',antebraco:'Antebraço',abdomen:'Abdômen',obliquos:'Oblíquos',lombar:'Lombar',gluteo_maximo:'Glúteo máximo',gluteo_medio:'Glúteo médio',
 quadriceps:'Quadríceps',posteriores:'Posteriores de coxa',panturrilha:'Panturrilha'} as const
export type Muscle=keyof typeof MUSCLES
export const EVIDENCE={forte:'Evidência forte',moderada:'Evidência moderada',limitada:'Evidência limitada',pratica:'Prática profissional'} as const
export type Evidence=keyof typeof EVIDENCE
export const ORIGIN={equipe:'Equipe 369',web:'Pesquisa na web',plataforma:'Sugerido pelos profissionais da 369'} as const
export type Origin=keyof typeof ORIGIN
export type Source={title:string,ref:string,url:string}
export type RankingItem={id:string,muscle:Muscle,name:string,aliases:string[],library_id:string|null,score:number|null,place:number|null,science_score:number|null,web_score:number|null,
 platform_score:number|null,platform_pros:number,why:string,tip:string,mistake:string,evidence:Evidence,sources:Source[],web_sources:Source[],origin:Origin,hidden:boolean,web_updated_at:string|null,updated_at:string}
export type RankingRole='admin'|'parceiro'
export type RankingSettings={ciencia:number,web:number,plataforma:number,min_profissionais:number}
// Grupos da "Ênfase muscular" (Treinos com IA) → músculos do ranking.
export const EMPHASIS_MUSCLES:Record<string,Muscle[]>={'Peito':['peitoral'],'Costas':['dorsal','trapezio'],'Ombros':['deltoide_lateral','deltoide_anterior','deltoide_posterior'],'Bíceps':['biceps'],
 'Tríceps':['triceps'],'Quadríceps':['quadriceps'],'Posteriores de coxa':['posteriores'],'Glúteos':['gluteo_maximo','gluteo_medio'],'Panturrilhas':['panturrilha'],'Abdômen e core':['abdomen','obliquos','lombar']}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fail=(error:{message?:string}|null,fallback:string)=>Error(error?.message&&/^[A-ZÀ-Ú].{5,160}$/.test(error.message)&&!/function|relation|column|permission|violates|schema/i.test(error.message)?error.message:fallback)
export const safeHttps=(u:string)=>/^https:\/\/[^\s]+$/.test(u)?u:null
const sources=(s:unknown):Source[]=>Array.isArray(s)?s.filter((x):x is Source=>!!x&&typeof x==='object'&&typeof (x as Source).title==='string').map(x=>({title:x.title,ref:typeof x.ref==='string'?x.ref:'',url:typeof x.url==='string'?x.url:''})):[]
const num=(v:unknown)=>v===null||v===undefined?null:Number(v)
export const pubmedSearch=(title:string)=>'https://pubmed.ncbi.nlm.nih.gov/?term='+encodeURIComponent(title.trim())
// "Supino reto, supino com barra" → lista sem repetidos.
export const parseAliases=(text:string)=>[...new Set(text.split(/[,;\n]/).map(a=>a.trim().replace(/\s+/g,' ')).filter(a=>a.length>=3).map(a=>a.slice(0,80)))].slice(0,12)

export async function rankingRole(client:Client=getSupabaseClient()):Promise<RankingRole>{
 const {data,error}=await client.rpc('ranking_role')
 if(error)throw fail(error,'O ranking é para parceiros.')
 return data==='admin'?'admin':'parceiro'
}
export async function listRanking(muscle:Muscle|null,client:Client=getSupabaseClient()):Promise<RankingItem[]>{
 const {data,error}=await client.rpc('list_exercise_ranking',{p_muscle:muscle})
 if(error)throw fail(error,'Não foi possível carregar o ranking.')
 return (data||[]).filter(r=>r.muscle in MUSCLES).map(r=>({id:r.id,muscle:r.muscle as Muscle,name:r.name,aliases:Array.isArray(r.aliases)?r.aliases:[],library_id:r.library_id,score:num(r.score),place:num(r.place),
  science_score:num(r.science_score),web_score:num(r.web_score),platform_score:num(r.platform_score),platform_pros:Number(r.platform_pros)||0,why:r.why,tip:r.tip,mistake:r.mistake,
  evidence:(r.evidence in EVIDENCE?r.evidence:'pratica') as Evidence,sources:sources(r.sources),web_sources:sources(r.web_sources),origin:(r.origin in ORIGIN?r.origin:'equipe') as Origin,
  hidden:r.status==='arquivado',web_updated_at:r.web_updated_at,updated_at:r.updated_at}))
}
export async function saveRanking(f:{id:string|null,muscle:Muscle,name:string,aliases:string[],science:number|null,why:string,tip:string,mistake:string,evidence:Evidence,sources:Source[]},client:Client=getSupabaseClient()){
 if(!(f.muscle in MUSCLES))throw Error('Escolha o músculo.')
 if(f.science!==null&&(!Number.isInteger(f.science)||f.science<0||f.science>100))throw Error('Nota da pesquisa científica de 0 a 100 (ou deixe em branco).')
 const src=f.sources.map(s=>({title:s.title.trim(),ref:s.ref.trim(),url:s.url.trim()||pubmedSearch(s.title)})).filter(s=>s.title)
 if(src.some(s=>!safeHttps(s.url)))throw Error('Os links das fontes precisam começar com https://')
 const {data,error}=await client.rpc('save_exercise_ranking',{p_id:f.id,p_muscle:f.muscle,p_name:f.name.trim(),p_aliases:f.aliases,p_science:f.science,p_why:f.why.trim(),p_tip:f.tip.trim(),
  p_mistake:f.mistake.trim(),p_evidence:f.evidence,p_sources:src as unknown as Json})
 if(error||typeof data!=='string')throw fail(error,'Não foi possível salvar.')
 return data
}
export async function hideRanking(id:string,hide:boolean,client:Client=getSupabaseClient()){
 if(!uuid.test(id))throw Error('Exercício inválido.')
 const {error}=await client.rpc('hide_exercise_ranking',{p_id:id,p_hide:hide})
 if(error)throw fail(error,'Não foi possível atualizar.')
}
export async function rankingSettings(client:Client=getSupabaseClient()):Promise<RankingSettings>{
 const {data,error}=await client.rpc('admin_ranking_settings')
 if(error||!data?.[0])throw fail(error,'Não foi possível carregar os pesos.')
 return data[0]
}
export async function setRankingSettings(s:RankingSettings,client:Client=getSupabaseClient()){
 const w=[s.ciencia,s.web,s.plataforma]
 if(w.some(v=>!Number.isInteger(v)||v<0||v>100)||w.every(v=>v===0))throw Error('Pesos de 0 a 100, com pelo menos um acima de zero.')
 if(!Number.isInteger(s.min_profissionais)||s.min_profissionais<1||s.min_profissionais>50)throw Error('Mínimo de profissionais de 1 a 50.')
 const {error}=await client.rpc('admin_set_ranking_settings',{p_ciencia:s.ciencia,p_web:s.web,p_plataforma:s.plataforma,p_min:s.min_profissionais})
 if(error)throw fail(error,'Não foi possível salvar.')
}
export async function rankingSuggestions(client:Client=getSupabaseClient()){
 const {data,error}=await client.rpc('ranking_suggestions')
 if(error)throw fail(error,'Não foi possível carregar as sugestões.')
 return (data||[]).map(r=>({name:r.name,pros:Number(r.pros)}))
}
// Admin: pesquisa na web agora (estudos e profissionais) para um músculo. Leva 1 a 2 minutos.
export async function researchRankingWeb(muscle:Muscle,client:Client=getSupabaseClient()){
 const r=await client.functions.invoke('radar',{body:{modo:'ranking',musculo:muscle}})
 if(r.error){let m='Não foi possível pesquisar agora. Tente de novo em alguns minutos.';const ctx=(r.error as {context?:Response}).context;if(ctx?.status===404)m='A função "radar" ainda não foi publicada no Supabase.';try{const b=ctx?await ctx.json():null;if(b?.message&&String(b.message).length<200)m=b.message}catch{/* sem corpo */}throw Error(m)}
 const v=(r.data as {ranking?:Record<string,number|string>})?.ranking?.[muscle]
 if(v==='erro'||v===undefined)throw Error('A pesquisa não terminou. Tente de novo em alguns minutos.')
 return Number(v)
}
