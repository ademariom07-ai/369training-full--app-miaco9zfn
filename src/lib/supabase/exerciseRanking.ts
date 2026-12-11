import type {SupabaseClient} from '@supabase/supabase-js'
import type {Database,Json} from './database.types'
import {getSupabaseClient} from './client'

// Ranking de exercícios por músculo (SQL 75). Só o publicado aparece para os parceiros; publicar exige revisor.
type Client=SupabaseClient<Database>
export const MUSCLES={peitoral:'Peitoral',dorsal:'Costas (dorsal)',trapezio:'Trapézio',deltoide_anterior:'Ombro (frente)',deltoide_lateral:'Ombro (lateral)',deltoide_posterior:'Ombro (posterior)',
 biceps:'Bíceps',triceps:'Tríceps',antebraco:'Antebraço',abdomen:'Abdômen',obliquos:'Oblíquos',lombar:'Lombar',gluteo_maximo:'Glúteo máximo',gluteo_medio:'Glúteo médio',
 quadriceps:'Quadríceps',posteriores:'Posteriores de coxa',panturrilha:'Panturrilha'} as const
export type Muscle=keyof typeof MUSCLES
export const EVIDENCE={forte:'Evidência forte',moderada:'Evidência moderada',limitada:'Evidência limitada',pratica:'Prática profissional'} as const
export type Evidence=keyof typeof EVIDENCE
export type RankingStatus='rascunho'|'revisao'|'publicado'|'arquivado'
export const STATUS_LABEL:Record<RankingStatus,string>={rascunho:'Rascunho',revisao:'Em revisão',publicado:'Publicado',arquivado:'Arquivado'}
export type Source={title:string,ref:string,url:string}
export type RankingItem={id:string,muscle:Muscle,name:string,library_id:string|null,score:number,place:number|null,why:string,tip:string,mistake:string,evidence:Evidence,sources:Source[],status:RankingStatus,review_note:string|null,reviewer_name:string,reviewed_at:string|null,updated_at:string}
export type RankingRole='admin'|'revisor'|'parceiro'
// Grupos da "Ênfase muscular" (Treinos com IA) → músculos do ranking.
export const EMPHASIS_MUSCLES:Record<string,Muscle[]>={'Peito':['peitoral'],'Costas':['dorsal','trapezio'],'Ombros':['deltoide_lateral','deltoide_anterior','deltoide_posterior'],'Bíceps':['biceps'],
 'Tríceps':['triceps'],'Quadríceps':['quadriceps'],'Posteriores de coxa':['posteriores'],'Glúteos':['gluteo_maximo','gluteo_medio'],'Panturrilhas':['panturrilha'],'Abdômen e core':['abdomen','obliquos','lombar']}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fail=(error:{message?:string}|null,fallback:string)=>Error(error?.message&&/^[A-ZÀ-Ú].{5,160}$/.test(error.message)&&!/function|relation|column|permission|violates|schema/i.test(error.message)?error.message:fallback)
export const safeHttps=(u:string)=>/^https:\/\/[^\s]+$/.test(u)?u:null
const sources=(s:unknown):Source[]=>Array.isArray(s)?s.filter((x):x is Source=>!!x&&typeof x==='object'&&typeof (x as Source).title==='string').map(x=>({title:x.title,ref:typeof x.ref==='string'?x.ref:'',url:typeof x.url==='string'?x.url:''})):[]
export const pubmedSearch=(title:string)=>'https://pubmed.ncbi.nlm.nih.gov/?term='+encodeURIComponent(title.trim())

export async function rankingRole(client:Client=getSupabaseClient()):Promise<RankingRole>{
 const {data,error}=await client.rpc('ranking_role')
 if(error)throw fail(error,'O ranking é para parceiros.')
 return data==='admin'||data==='revisor'?data:'parceiro'
}
export async function listRanking(muscle:Muscle|null,client:Client=getSupabaseClient()):Promise<RankingItem[]>{
 const {data,error}=await client.rpc('list_exercise_ranking',{p_muscle:muscle})
 if(error)throw fail(error,'Não foi possível carregar o ranking.')
 return (data||[]).filter(r=>r.muscle in MUSCLES).map(r=>({...r,muscle:r.muscle as Muscle,evidence:r.evidence as Evidence,status:r.status as RankingStatus,score:Number(r.score),place:r.place===null?null:Number(r.place),sources:sources(r.sources)}))
}
export async function saveRanking(f:{id:string|null,muscle:Muscle,name:string,score:number,why:string,tip:string,mistake:string,evidence:Evidence,sources:Source[]},client:Client=getSupabaseClient()){
 if(!(f.muscle in MUSCLES))throw Error('Escolha o músculo.')
 if(!Number.isInteger(f.score)||f.score<0||f.score>100)throw Error('Nota de 0 a 100.')
 const src=f.sources.map(s=>({title:s.title.trim(),ref:s.ref.trim(),url:s.url.trim()||pubmedSearch(s.title)})).filter(s=>s.title)
 if(src.some(s=>!safeHttps(s.url)))throw Error('Os links das fontes precisam começar com https://')
 const {data,error}=await client.rpc('save_exercise_ranking',{p_id:f.id,p_muscle:f.muscle,p_name:f.name.trim(),p_score:f.score,p_why:f.why.trim(),p_tip:f.tip.trim(),p_mistake:f.mistake.trim(),p_evidence:f.evidence,p_sources:src as unknown as Json})
 if(error||typeof data!=='string')throw fail(error,'Não foi possível salvar.')
 return data
}
export async function setRankingStatus(id:string,action:'enviar'|'aprovar'|'devolver'|'arquivar'|'restaurar',note='',client:Client=getSupabaseClient()){
 if(!uuid.test(id))throw Error('Exercício inválido.')
 const {error}=await client.rpc('set_exercise_ranking_status',{p_id:id,p_action:action,p_note:note.trim()||null})
 if(error)throw fail(error,'Não foi possível atualizar.')
}
export async function adminRankingReviewers(client:Client=getSupabaseClient()){
 const {data,error}=await client.rpc('admin_ranking_reviewers')
 if(error)throw fail(error,'Não foi possível carregar.')
 return data||[]
}
export async function adminSetRankingReviewer(user:string,on:boolean,client:Client=getSupabaseClient()){
 if(!uuid.test(user))throw Error('Parceiro inválido.')
 const {error}=await client.rpc('admin_set_ranking_reviewer',{p_user:user,p_on:on})
 if(error)throw fail(error,'Não foi possível salvar.')
}
