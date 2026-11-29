import React,{useCallback,useEffect,useMemo,useState} from 'react'
import {AlertTriangle,ExternalLink,FileText,RefreshCw,Scale,ShieldCheck} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {acceptLegal,adminDeleteLegalDraft,adminListBundles,adminListLegal,adminListReports,adminPublishLegal,adminSaveBundle,adminSaveLegalDraft,adminSetReport,applyProposal,
 audienceLabels,boldParts,legalBlocks,myLegalStatus,roleLabels,runLegalAgent,type AdminLegalDoc,type LegalBundle,type LegalProposal,type LegalReport,type LegalStatus} from '@/lib/supabase/legal'

const errorText=(err:unknown,fallback:string)=>err instanceof Error&&err.message?err.message:fallback
const card='rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4'
const field='mt-1 block w-full rounded-md border p-2 text-sm'
const fmt=(iso:string|null)=>iso?new Date(iso).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'}):''
const publicUrl=(slug?:string)=>'/termos'+(slug?'#'+slug:'')

// Texto do documento (Markdown simples, sem HTML).
export function LegalText({body}:{body:string}){
 const inline=(s:string,i:number)=><React.Fragment key={i}>{boldParts(s).map((p,j)=>p.bold?<strong key={j}>{p.text}</strong>:<React.Fragment key={j}>{p.text}</React.Fragment>)}</React.Fragment>
 return <div className="space-y-2 text-sm leading-relaxed">{legalBlocks(body).map((b,i)=>b.kind==='h1'?<h3 key={i} className="text-lg font-extrabold">{inline(b.text[0],0)}</h3>
  :b.kind==='h2'?<h4 key={i} className="pt-2 font-extrabold">{inline(b.text[0],0)}</h4>
  :b.kind==='ul'?<ul key={i} className="list-disc space-y-1 pl-5">{b.text.map((t,j)=><li key={j}>{inline(t,j)}</li>)}</ul>
  :<p key={i}>{b.text.map((t,j)=><React.Fragment key={j}>{j>0&&' '}{inline(t,j)}</React.Fragment>)}</p>)}</div>
}

// Aceite único: aparece depois do login quando há termos novos (ou atualizados) para aceitar.
// Se o banco ainda não tiver os termos (migração não aplicada) ou houver erro de leitura, não bloqueia o uso.
export function LegalGate({owner,onLogout,refuseSlot,children}:{owner:string,onLogout:()=>void,refuseSlot?:React.ReactNode,children:React.ReactNode}){
 const [status,setStatus]=useState<LegalStatus|null>(null),[ready,setReady]=useState(false),[checked,setChecked]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[refuse,setRefuse]=useState(false)
 const load=useCallback(()=>{setReady(false);myLegalStatus().then(setStatus).catch(()=>setStatus(null)).finally(()=>setReady(true))},[])
 useEffect(()=>{setChecked(false);setRefuse(false);load()},[owner,load])
 if(!ready)return <p role="status">Carregando…</p>
 if(!status?.required)return <>{children}</>
 const again=!!status.last_accepted_at,changed=status.documents.filter(d=>d.changes)
 const names=status.documents.map(d=>d.title)
 async function accept(){setBusy(true);setError('');try{await acceptLegal(status!.bundle_version);load()}catch(err){setError(errorText(err,'Não foi possível registrar o aceite.'));load()}finally{setBusy(false)}}
 return <section className={card+' mx-auto max-w-3xl space-y-4 border-[#a5ce41]'} aria-labelledby="legal-gate-title">
  <h2 id="legal-gate-title" className="flex items-center gap-2 text-xl font-extrabold"><Scale aria-hidden="true" className="h-6 w-6"/>{again?'Atualizamos nossos termos':'Termos da 369 WELLNESS'}</h2>
  <p>{status.intro||'Para continuar, leia e aceite os documentos abaixo. É um aceite único: vale para todos eles.'}</p>
  {again&&changed.length>0&&<div className="rounded-md bg-[#f4f9e8] p-3 text-sm"><p className="font-bold">O que mudou:</p><ul className="mt-1 list-disc pl-5">{changed.map(d=><li key={d.slug}><b>{d.title}:</b> {d.changes}</li>)}</ul></div>}
  <div className="space-y-2">{status.documents.map(d=><details key={d.slug} className="rounded-md border border-[#dddee4]">
   <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-3 py-2 font-bold"><FileText aria-hidden="true" className="h-4 w-4 shrink-0"/>{d.title}<span className="ml-auto text-xs font-normal text-[#626274]">versão {d.version}</span></summary>
   <div className="max-h-96 overflow-y-auto border-t px-3 py-3"><LegalText body={d.body}/></div>
   <a href={publicUrl(d.slug)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 px-3 text-sm font-semibold underline">Abrir em página inteira<ExternalLink aria-hidden="true" className="h-4 w-4"/></a>
  </details>)}</div>
  <label className="flex items-start gap-3 rounded-md border border-[#dddee4] p-3"><input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={checked} onChange={e=>setChecked(e.target.checked)}/>
   <span>Li e aceito: {names.join(', ')}. {names.some(n=>/sa[uú]de/i.test(n))&&'Autorizo o tratamento dos meus dados de saúde para as finalidades descritas. '}Posso retirar meu consentimento e excluir minha conta quando quiser.</span></label>
  {error&&<p role="alert">{error}</p>}
  <div className="flex flex-wrap gap-2"><Button type="button" disabled={!checked||busy} onClick={()=>void accept()}>{busy?'Registrando…':'Aceitar e continuar'}</Button>
   <Button type="button" variant="outline" onClick={()=>setRefuse(v=>!v)}>Não concordo</Button><Button type="button" variant="outline" onClick={onLogout}>Sair</Button></div>
  {refuse&&<div className="space-y-3 rounded-md bg-[#f7f6f2] p-3 text-sm"><p>Sem o aceite não é possível usar a plataforma. Você pode sair agora e voltar quando quiser, ou excluir sua conta e seus dados.</p>{refuseSlot}</div>}
 </section>
}

// "Meu perfil": quando aceitou e link para ler.
export function LegalProfileCard({owner}:{owner:string}){
 const [status,setStatus]=useState<LegalStatus|null>(null)
 useEffect(()=>{let live=true;myLegalStatus().then(s=>{if(live)setStatus(s)}).catch(()=>{});return()=>{live=false}},[owner])
 return <section className="space-y-2 border-t pt-4" aria-label="Termos e privacidade"><h3 className="flex items-center gap-2 font-bold"><ShieldCheck aria-hidden="true" className="h-5 w-5"/>Termos e privacidade</h3>
  <p className="text-sm">{status?.last_accepted_at?`Você aceitou os termos em ${fmt(status.last_accepted_at)}.`:'Termos de Uso, Política de Privacidade e consentimentos da 369.'}</p>
  <a href={publicUrl()} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold underline">Ler os documentos<ExternalLink aria-hidden="true" className="h-4 w-4"/></a></section>
}

type Editing={doc_id:string|null,slug:string,title:string,audience:string,body:string,changes:string,isNew:boolean,status:'rascunho'|'novo'}

function Editor({value,onClose,onSaved}:{value:Editing,onClose:()=>void,onSaved:()=>void}){
 const [f,setF]=useState(value),[preview,setPreview]=useState(false),[requireAccept,setRequireAccept]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[note,setNote]=useState('')
 const placeholders=(f.body.match(/\[PREENCHER[^\]]*\]/g)||[]).length
 async function save(){setBusy(true);setError('');setNote('');try{const id=await adminSaveLegalDraft(f);setF(x=>({...x,doc_id:id,isNew:false,status:'rascunho'}));setNote('Rascunho salvo.');onSaved()}catch(err){setError(errorText(err,'Não foi possível salvar.'))}finally{setBusy(false)}}
 async function publish(){
  if(!window.confirm(requireAccept?'Publicar e pedir que todos aceitem de novo no próximo acesso?':'Publicar sem pedir novo aceite (só para correções pequenas)?'))return
  setBusy(true);setError('');try{const id=await adminSaveLegalDraft(f);const v=await adminPublishLegal(id,requireAccept);setNote(`Publicado: versão ${v}.`);onSaved();onClose()}catch(err){setError(errorText(err,'Não foi possível publicar.'))}finally{setBusy(false)}}
 async function remove(){if(!f.doc_id||!window.confirm('Apagar este rascunho?'))return;setBusy(true);try{await adminDeleteLegalDraft(f.doc_id);onSaved();onClose()}catch(err){setError(errorText(err,'Não foi possível apagar.'))}finally{setBusy(false)}}
 return <form className={card+' space-y-3 border-[#a5ce41]'} onSubmit={e=>{e.preventDefault();void save()}}>
  <h3 className="text-lg font-extrabold">{f.isNew?'Novo documento':'Editar: '+f.title}</h3>
  {f.isNew&&<label className="block text-sm font-semibold">Identificador (minúsculas e hífen, ex.: politica-de-reembolso)<Input maxLength={60} value={f.slug} onChange={e=>setF({...f,slug:e.target.value.toLowerCase().replace(/[^a-z0-9-]/g,'')})}/></label>}
  <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-semibold">Título<Input maxLength={150} value={f.title} onChange={e=>setF({...f,title:e.target.value})}/></label>
   <label className="block text-sm font-semibold">Para quem<select className={field} value={f.audience} onChange={e=>setF({...f,audience:e.target.value})}>{Object.entries(audienceLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label></div>
  <div className="flex gap-2"><Button type="button" variant={preview?'outline':'default'} onClick={()=>setPreview(false)}>Texto</Button><Button type="button" variant={preview?'default':'outline'} onClick={()=>setPreview(true)}>Ver como fica</Button></div>
  {preview?<div className="max-h-[32rem] overflow-y-auto rounded-md border p-3"><LegalText body={f.body}/></div>
   :<label className="block text-sm font-semibold">Texto (use "## " para seção, "- " para item e **negrito**)<textarea className={field+' font-mono'} rows={18} maxLength={80000} value={f.body} onChange={e=>setF({...f,body:e.target.value})}/></label>}
  {placeholders>0&&<p className="flex items-center gap-1 text-sm font-bold text-amber-800"><AlertTriangle aria-hidden="true" className="h-4 w-4"/>Faltam {placeholders} campo(s) [PREENCHER…]. Complete antes de publicar.</p>}
  <label className="block text-sm font-semibold">O que mudou (aparece para quem for aceitar de novo)<Input maxLength={1000} value={f.changes} onChange={e=>setF({...f,changes:e.target.value})} placeholder="ex.: incluímos o novo prestador de e-mail"/></label>
  <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={requireAccept} onChange={e=>setRequireAccept(e.target.checked)}/>Ao publicar, pedir novo aceite de todos (desmarque só para correções pequenas)</label>
  {error&&<p role="alert">{error}</p>}{note&&<p role="status">{note}</p>}
  <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>Salvar rascunho</Button><Button type="button" variant="outline" disabled={busy||placeholders>0} onClick={()=>void publish()}>Publicar</Button>
   {f.doc_id&&f.status==='rascunho'&&<Button type="button" variant="outline" disabled={busy} onClick={()=>void remove()}>Apagar rascunho</Button>}<Button type="button" variant="outline" disabled={busy} onClick={onClose}>Fechar</Button></div>
 </form>
}

function Documents({docs,onChanged,editing,setEditing}:{docs:AdminLegalDoc[],onChanged:()=>void,editing:Editing|null,setEditing:(e:Editing|null)=>void}){
 const slugs=[...new Set(docs.map(d=>d.slug))]
 if(editing)return <Editor key={(editing.doc_id||'new')+editing.slug+editing.body.length} value={editing} onClose={()=>setEditing(null)} onSaved={onChanged}/>
 return <div className="space-y-3">
  <Button type="button" onClick={()=>setEditing({doc_id:null,slug:'',title:'',audience:'todos',body:'',changes:'',isNew:true,status:'novo'})}>Novo documento</Button>
  {slugs.map(slug=>{const pub=docs.find(d=>d.slug===slug&&d.status==='publicado'),draft=docs.find(d=>d.slug===slug&&d.status==='rascunho'),base=draft||pub||docs.find(d=>d.slug===slug)!
   return <article key={slug} className={card+' space-y-2'}>
    <h3 className="font-extrabold">{base.title}</h3>
    <p className="text-sm text-[#626274]">{audienceLabels[base.audience]} · {pub?`publicado: versão ${pub.version} (${fmt(pub.published_at)})`:'ainda não publicado'}{draft&&` · rascunho: versão ${draft.version}${draft.origin==='agente'?' (sugestão do agente)':''}`}</p>
    <div className="flex flex-wrap gap-2"><Button type="button" onClick={()=>setEditing({doc_id:draft?.doc_id??null,slug,title:base.title,audience:base.audience,body:base.body,changes:draft?.changes??'',isNew:false,status:draft?'rascunho':'novo'})}>{draft?'Continuar rascunho':'Editar (cria nova versão)'}</Button>
     {pub&&<a href={publicUrl(slug)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold underline">Ver publicado<ExternalLink aria-hidden="true" className="h-4 w-4"/></a>}</div>
   </article>})}
 </div>
}

function Bundles({docs,bundles,onChanged}:{docs:AdminLegalDoc[],bundles:LegalBundle[],onChanged:()=>void}){
 const titles=useMemo(()=>{const m:Record<string,string>={};for(const d of docs)if(!m[d.slug]||d.status==='publicado')m[d.slug]=d.title;return m},[docs])
 return <div className="space-y-3">{bundles.map(b=><BundleForm key={b.role+b.version+b.updated_at} bundle={b} titles={titles} published={new Set(docs.filter(d=>d.status==='publicado').map(d=>d.slug))} onChanged={onChanged}/>)}</div>
}
function BundleForm({bundle,titles,published,onChanged}:{bundle:LegalBundle,titles:Record<string,string>,published:Set<string>,onChanged:()=>void}){
 const [slugs,setSlugs]=useState(bundle.slugs),[intro,setIntro]=useState(bundle.intro??''),[requireAccept,setRequireAccept]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[note,setNote]=useState('')
 const toggle=(s:string)=>setSlugs(list=>list.includes(s)?list.filter(x=>x!==s):[...list,s])
 async function save(){setBusy(true);setError('');setNote('');try{const v=await adminSaveBundle(bundle.role,slugs,intro,requireAccept);setNote(`Salvo (versão do aceite: ${v}).`);onChanged()}catch(err){setError(errorText(err,'Não foi possível salvar.'))}finally{setBusy(false)}}
 return <form className={card+' space-y-3'} onSubmit={e=>{e.preventDefault();void save()}}>
  <h3 className="text-lg font-extrabold">Aceite único · {roleLabels[bundle.role]}</h3>
  <p className="text-sm text-[#626274]">{bundle.version?`Versão ${bundle.version}: ${bundle.users_accepted} de ${bundle.users_total} já aceitaram.`:'Ainda não pede aceite (nenhum documento do pacote foi publicado).'}</p>
  <fieldset><legend className="text-sm font-semibold">Documentos que entram (na ordem em que aparecem)</legend><div className="mt-1 space-y-1">{Object.keys(titles).map(s=><label key={s} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={slugs.includes(s)} onChange={()=>toggle(s)}/>{slugs.includes(s)&&<b>{slugs.indexOf(s)+1}.</b>}{titles[s]}{!published.has(s)&&<span className="text-xs text-amber-800">(não publicado)</span>}</label>)}</div></fieldset>
  <label className="block text-sm font-semibold">Texto de abertura<textarea className={field} rows={2} maxLength={600} value={intro} onChange={e=>setIntro(e.target.value)}/></label>
  <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={requireAccept} onChange={e=>setRequireAccept(e.target.checked)}/>Pedir novo aceite de todos deste perfil</label>
  {error&&<p role="alert">{error}</p>}{note&&<p role="status">{note}</p>}
  <Button type="submit" disabled={busy||!slugs.length}>Salvar aceite</Button>
 </form>
}

const impactColor={alto:'bg-red-100 text-[#b42318]',medio:'bg-amber-100 text-amber-900',baixo:'bg-[#f7f6f2] text-[#626274]'}
const statusLabel:Record<string,string>={processando:'Em andamento…',novo:'Novo',visto:'Visto',descartado:'Descartado',erro:'Não concluído'}
function Agent({docs,onDraft}:{docs:AdminLegalDoc[],onDraft:(slug:string,p:LegalProposal)=>Promise<void>}){
 const [reports,setReports]=useState<LegalReport[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[note,setNote]=useState('')
 const load=useCallback(()=>{adminListReports(1).then(setReports).catch(err=>setError(errorText(err,'Não foi possível carregar.')))},[])
 useEffect(()=>{load()},[load])
 const running=reports.some(r=>r.status==='processando')
 useEffect(()=>{if(!running)return;const t=setInterval(load,15000);return()=>clearInterval(t)},[running,load])
 async function run(){setBusy(true);setError('');setNote('');try{await runLegalAgent();setNote('Análise iniciada. Leva de 1 a 3 minutos; esta lista atualiza sozinha.');load()}catch(err){setError(errorText(err,'Não foi possível iniciar.'))}finally{setBusy(false)}}
 const title=(slug:string)=>docs.find(d=>d.slug===slug)?.title??slug
 return <div className="space-y-3">
  <div className={card+' space-y-2 text-sm'}><p><b>Como funciona:</b> toda segunda-feira (e quando você pedir) o agente pesquisa em fontes oficiais — ANPD, Planalto, Diário Oficial, STF, STJ, Câmara, Senado e os conselhos (CONFEF, CFN, COFFITO, CFP) — o que mudou em leis, normas e decisões que afetam a 369, compara com os textos atuais e sugere ajustes, sempre com o link da fonte.</p>
   <p className="flex items-start gap-1 font-semibold text-amber-900"><AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0"/>É um apoio, não substitui advogado. Nada é publicado sozinho: você cria o rascunho, revisa e publica.</p>
   <div className="flex flex-wrap gap-2"><Button type="button" disabled={busy||running} onClick={()=>void run()}><Scale aria-hidden="true" className="mr-1 h-4 w-4"/>{running?'Análise em andamento…':'Analisar agora'}</Button><Button type="button" variant="outline" onClick={load}><RefreshCw aria-hidden="true" className="mr-1 h-4 w-4"/>Atualizar lista</Button></div>
   {error&&<p role="alert">{error}</p>}{note&&<p role="status">{note}</p>}</div>
  {!reports.length&&<p className={card+' text-sm'}>Nenhuma análise ainda.</p>}
  {reports.map(r=><article key={r.report_id} className={card+' space-y-3'+(r.status==='descartado'?' opacity-60':'')}>
   <header className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="font-extrabold">Análise de {fmt(r.created_at)}</h3><span className="text-xs font-bold">{statusLabel[r.status]}</span></header>
   {r.status==='processando'&&<p role="status" className="text-sm">Pesquisando fontes oficiais… (1 a 3 minutos)</p>}
   {r.error&&<p className="text-sm text-[#b42318]">{r.error}</p>}
   {r.summary&&<p className="whitespace-pre-line text-sm">{r.summary}</p>}
   {r.findings.length>0&&<div className="space-y-2"><h4 className="font-bold">Achados</h4>{r.findings.map((f,i)=><div key={i} className="rounded-md border border-[#dddee4] p-3 text-sm">
    <p className="flex flex-wrap items-center gap-2"><span className={'rounded-full px-2 py-0.5 text-xs font-bold '+(impactColor[f.impact]||impactColor.baixo)}>impacto {f.impact==='medio'?'médio':f.impact}</span><b>{f.title}</b>{f.date&&<span className="text-xs text-[#626274]">{f.date}</span>}</p>
    {f.what&&<p className="mt-1">{f.what}</p>}{f.why&&<p className="mt-1 text-[#626274]"><b>Para a 369:</b> {f.why}</p>}
    {f.documents.length>0&&<p className="mt-1 text-xs">Afeta: {f.documents.map(title).join(', ')}</p>}
    {/^https:\/\//.test(f.url)&&<a href={f.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 font-semibold underline">Fonte<ExternalLink aria-hidden="true" className="h-4 w-4"/></a>}</div>)}</div>}
   {r.proposals.length>0&&<div className="space-y-2"><h4 className="font-bold">Sugestões de texto</h4>{r.proposals.map((p,i)=><div key={i} className="space-y-2 rounded-md bg-[#f7f6f2] p-3 text-sm">
    <p><b>{title(p.slug)}:</b> {p.reason}</p>
    {p.find?<details><summary className="min-h-11 cursor-pointer py-2 font-semibold">Trecho atual que muda</summary><p className="whitespace-pre-line rounded bg-white p-2">{p.find}</p></details>:<p className="text-xs text-[#626274]">{p.find_missing?'O trecho indicado não foi encontrado; o texto novo será acrescentado ao final para você posicionar.':'Acrescentar ao documento:'}</p>}
    <div className="rounded bg-white p-2"><LegalText body={p.replace}/></div>
    <Button type="button" variant="outline" onClick={()=>void onDraft(p.slug,p).catch(err=>setError(errorText(err,'Não foi possível criar o rascunho.')))}>Criar rascunho com esta sugestão</Button></div>)}</div>}
   {r.sources.length>0&&<details className="text-sm"><summary className="min-h-11 cursor-pointer py-2 font-semibold">Fontes consultadas ({r.sources.length})</summary><ul className="list-disc space-y-1 pl-5">{r.sources.map(s=><li key={s.url}><a href={s.url} target="_blank" rel="noreferrer" className="underline">{s.title}</a></li>)}</ul></details>}
   {['novo','visto','descartado'].includes(r.status)&&<div className="flex flex-wrap gap-2">{r.status!=='visto'&&<Button type="button" variant="outline" onClick={()=>void adminSetReport(r.report_id,'visto').then(load)}>Marcar como visto</Button>}{r.status!=='descartado'&&<Button type="button" variant="outline" onClick={()=>void adminSetReport(r.report_id,'descartado').then(load)}>Descartar</Button>}</div>}
  </article>)}
 </div>
}

// Admin: documentos, aceite único e agente jurídico.
export default function AdminLegal({owner}:{owner:string}){
 const [tab,setTab]=useState<'docs'|'aceite'|'agente'>('docs'),[docs,setDocs]=useState<AdminLegalDoc[]>([]),[bundles,setBundles]=useState<LegalBundle[]>([]),[error,setError]=useState(''),[loading,setLoading]=useState(true),[editing,setEditing]=useState<Editing|null>(null)
 const load=useCallback(()=>{Promise.all([adminListLegal(),adminListBundles()]).then(([d,b])=>{setDocs(d);setBundles(b);setError('')}).catch(err=>setError(errorText(err,'Não foi possível carregar.'))).finally(()=>setLoading(false))},[])
 useEffect(()=>{load()},[owner,load])
 async function draftFrom(slug:string,p:LegalProposal){
  const draft=docs.find(d=>d.slug===slug&&d.status==='rascunho'),pub=docs.find(d=>d.slug===slug&&d.status==='publicado'),base=draft||pub
  if(!base)throw Error('Documento indisponível.')
  const body=applyProposal(base.body,p),changes=[draft?.changes,p.reason.slice(0,300)].filter(Boolean).join(' ').slice(0,1000)
  const id=await adminSaveLegalDraft({slug,title:base.title,audience:base.audience,body,changes,origin:'agente'})
  load();setEditing({doc_id:id,slug,title:base.title,audience:base.audience,body,changes,isNew:false,status:'rascunho'});setTab('docs')
 }
 const tabs=[['docs','Documentos'],['aceite','Aceite único'],['agente','Agente jurídico']] as const
 return <section className="space-y-4" aria-label="Termos e privacidade">
  <h2 className="flex items-center gap-2 text-xl font-bold"><Scale aria-hidden="true" className="h-6 w-6"/>Termos, privacidade e LGPD</h2>
  <div className="flex flex-wrap gap-2" role="tablist">{tabs.map(([id,label])=><Button key={id} type="button" role="tab" aria-selected={tab===id} variant={tab===id?'default':'outline'} onClick={()=>setTab(id)}>{label}</Button>)}</div>
  {error&&<p role="alert">{error}</p>}
  {loading?<p role="status">Carregando…</p>:tab==='docs'?<Documents docs={docs} onChanged={load} editing={editing} setEditing={setEditing}/>:tab==='aceite'?<Bundles docs={docs} bundles={bundles} onChanged={load}/>:<Agent docs={docs} onDraft={draftFrom}/>}
 </section>
}
