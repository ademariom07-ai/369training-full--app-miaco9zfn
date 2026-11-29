import type {SupabaseClient} from '@supabase/supabase-js'
import type {Database} from './database.types'
import {getSupabaseClient} from './client'
import {verifiedIdentity,assertSessionUnchanged} from './profiles'

// Termos, Política de Privacidade e aceite único (migração 20261207120000 + Edge Function "juridico").
type Client=SupabaseClient<Database>
export type LegalDoc={slug:string,title:string,version:number,body:string,changes:string|null,published_at:string|null}
export type LegalStatus={role:'aluno'|'parceiro'|null,bundle_version:number,required:boolean,intro:string|null,last_accepted_at:string|null,documents:LegalDoc[]}
export type AdminLegalDoc={doc_id:string,slug:string,title:string,audience:string,version:number,status:'rascunho'|'publicado'|'arquivado',origin:string,changes:string|null,body:string,created_at:string,updated_at:string,published_at:string|null}
export type LegalBundle={role:'aluno'|'parceiro',slugs:string[],intro:string|null,version:number,updated_at:string,users_total:number,users_accepted:number}
export type LegalFinding={title:string,date:string,url:string,impact:'alto'|'medio'|'baixo',what:string,why:string,documents:string[]}
export type LegalProposal={slug:string,reason:string,find:string,replace:string,find_missing?:boolean}
export type LegalReport={report_id:string,status:'processando'|'novo'|'visto'|'descartado'|'erro',summary:string|null,findings:LegalFinding[],proposals:LegalProposal[],sources:{url:string,title:string,age:string|null}[],error:string|null,model:string|null,created_at:string,finished_at:string|null}
export const audienceLabels:Record<string,string>={todos:'Todos',aluno:'Alunos',parceiro:'Parceiros'}
export const roleLabels:Record<string,string>={aluno:'Alunos',parceiro:'Parceiros'}

const known=['Não há termos para aceitar neste perfil.','Os termos foram atualizados. Abra de novo para ler a versão atual.','Documento inválido: confira identificador, título e texto (mínimo 50 caracteres).',
 'Rascunho indisponível.','Ainda há campos [PREENCHER…] no texto. Complete antes de publicar.','Escreva em "O que mudou" um resumo para quem vai aceitar de novo.',
 'Escolha de 1 a 8 documentos existentes (texto de abertura até 600 caracteres).','Relatório indisponível.','Acesso indisponível.']
const fail=(error:{message?:string}|null,fallback:string)=>Error(error?.message&&known.includes(error.message)?error.message:fallback)
async function call<T>(client:Client,task:()=>PromiseLike<{data:T|null,error:{message?:string}|null}>,fallback:string,allowNull=false):Promise<T>{
 const actor=await verifiedIdentity(client),result=await task();await assertSessionUnchanged(client,actor)
 if(result.error||(!allowNull&&(result.data===null||result.data===undefined)))throw fail(result.error,fallback)
 return result.data as T
}
const arr=<T,>(v:unknown):T[]=>Array.isArray(v)?v as T[]:[]

export async function myLegalStatus(client:Client=getSupabaseClient()):Promise<LegalStatus>{
 const rows=await call(client,()=>client.rpc('my_legal_status'),'Não foi possível carregar os termos.')
 const r=Array.isArray(rows)?rows[0]:null
 if(!r)return{role:null,bundle_version:0,required:false,intro:null,last_accepted_at:null,documents:[]}
 return{role:r.role==='aluno'||r.role==='parceiro'?r.role:null,bundle_version:r.bundle_version,required:!!r.required,intro:r.intro,last_accepted_at:r.last_accepted_at,documents:arr<LegalDoc>(r.documents)}
}
export async function acceptLegal(version:number,client:Client=getSupabaseClient()){
 const ua=typeof navigator!=='undefined'?navigator.userAgent.slice(0,300):null
 return await call(client,()=>client.rpc('accept_legal',{p_bundle_version:version,p_user_agent:ua}),'Não foi possível registrar o aceite. Tente de novo.')
}
export async function adminListLegal(client:Client=getSupabaseClient()){return arr<AdminLegalDoc>(await call(client,()=>client.rpc('admin_list_legal'),'Não foi possível carregar os documentos.'))}
export async function adminSaveLegalDraft(input:{slug:string,title:string,audience:string,body:string,changes:string,origin?:'admin'|'agente'},client:Client=getSupabaseClient()){
 return await call(client,()=>client.rpc('admin_save_legal_draft',{p_slug:input.slug.trim(),p_title:input.title.trim(),p_audience:input.audience,p_body:input.body,p_changes:input.changes.trim()||null,p_origin:input.origin??'admin'}),'Não foi possível salvar o rascunho.')
}
export async function adminDeleteLegalDraft(id:string,client:Client=getSupabaseClient()){await call(client,()=>client.rpc('admin_delete_legal_draft',{p_id:id}),'Não foi possível apagar.',true)}
export async function adminPublishLegal(id:string,requireAccept:boolean,client:Client=getSupabaseClient()){return await call(client,()=>client.rpc('admin_publish_legal',{p_id:id,p_require_accept:requireAccept}),'Não foi possível publicar.')}
export async function adminListBundles(client:Client=getSupabaseClient()){return arr<LegalBundle>(await call(client,()=>client.rpc('admin_list_legal_bundles'),'Não foi possível carregar o aceite.'))}
export async function adminSaveBundle(role:'aluno'|'parceiro',slugs:string[],intro:string,requireAccept:boolean,client:Client=getSupabaseClient()){
 return await call(client,()=>client.rpc('admin_save_legal_bundle',{p_role:role,p_slugs:slugs,p_intro:intro.trim()||null,p_require_accept:requireAccept}),'Não foi possível salvar o aceite.')
}
export async function adminListReports(page=1,client:Client=getSupabaseClient()):Promise<LegalReport[]>{
 const rows=await call(client,()=>client.rpc('admin_list_legal_reports',{p_page:page}),'Não foi possível carregar os relatórios.')
 return arr<Record<string,unknown>>(rows).map(r=>({...(r as unknown as LegalReport),findings:arr<LegalFinding>(r.findings),proposals:arr<LegalProposal>(r.proposals),sources:arr<LegalReport['sources'][number]>(r.sources)}))
}
export async function adminSetReport(id:string,status:'novo'|'visto'|'descartado',client:Client=getSupabaseClient()){await call(client,()=>client.rpc('admin_set_legal_report',{p_id:id,p_status:status}),'Não foi possível alterar.',true)}
// Admin: pede uma análise agora (a função confere se é admin e roda em segundo plano).
export async function runLegalAgent(client:Client=getSupabaseClient()){
 await verifiedIdentity(client)
 const r=await client.functions.invoke('juridico',{body:{}})
 if(r.error){let m='Não foi possível iniciar a análise. Tente de novo em alguns minutos.';const ctx=(r.error as {context?:Response}).context;if(ctx?.status===404)m='A função "juridico" ainda não foi publicada no Supabase.';try{const b=ctx?await ctx.json():null;if(b?.message&&String(b.message).length<200)m=b.message}catch{/* sem corpo */}throw Error(m)}
}

// Aplica uma sugestão do agente ao texto: troca o trecho exato; sem trecho, acrescenta ao final.
export function applyProposal(body:string,p:Pick<LegalProposal,'find'|'replace'>){
 if(p.find&&body.includes(p.find))return body.replace(p.find,p.replace)
 return body.replace(/\s+$/,'')+'\n\n'+p.replace.trim()
}

// Texto simples (Markdown básico): "# " título, "## " seção, "- " item, **negrito**. Sem HTML.
export type LegalBlock={kind:'h1'|'h2'|'p'|'ul',text:string[]}
export function legalBlocks(body:string):LegalBlock[]{
 const out:LegalBlock[]=[]
 for(const raw of body.replace(/\r/g,'').split('\n')){
  const line=raw.trim()
  if(!line){out.push({kind:'p',text:[]});continue}
  if(line.startsWith('# '))out.push({kind:'h1',text:[line.slice(2)]})
  else if(line.startsWith('## '))out.push({kind:'h2',text:[line.slice(3)]})
  else if(line.startsWith('- ')){const last=out[out.length-1];if(last?.kind==='ul')last.text.push(line.slice(2));else out.push({kind:'ul',text:[line.slice(2)]})}
  else{const last=out[out.length-1];if(last?.kind==='p'&&last.text.length)last.text.push(line);else out.push({kind:'p',text:[line]})}
 }
 return out.filter(b=>b.text.length)
}
export const boldParts=(s:string)=>s.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map(x=>x.startsWith('**')&&x.endsWith('**')?{bold:true,text:x.slice(2,-2)}:{bold:false,text:x})
