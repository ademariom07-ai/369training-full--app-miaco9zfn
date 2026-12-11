import React,{useCallback,useEffect,useState} from 'react'
import {ChevronDown,ChevronUp,ExternalLink,Globe,Plus,Trophy} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {EVIDENCE,MUSCLES,ORIGIN,hideRanking,listRanking,parseAliases,rankingRole,rankingSettings,rankingSuggestions,researchRankingWeb,safeHttps,saveRanking,setRankingSettings,
 type Evidence,type Muscle,type RankingItem,type RankingRole,type RankingSettings,type Source} from '@/lib/supabase/exerciseRanking'

const errorText=(err:unknown,fallback:string)=>err instanceof Error&&err.message?err.message:fallback
const card='rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4'
const field='mt-1 block w-full rounded-md border p-2 text-sm'
const muted='text-sm text-[#626274]'
const TOP=5
const dmy=(iso:string)=>iso.slice(0,10).split('-').reverse().join('/')

// As três fontes da nota, em uma linha.
function sourcesLine(item:RankingItem){
 const parts:string[]=[]
 if(item.science_score!==null)parts.push(`Ciência ${item.science_score}`)
 if(item.web_score!==null)parts.push(`Web ${item.web_score}`)
 if(item.platform_score!==null)parts.push(`369: ${item.platform_pros} profissionais`)
 return parts.join(' · ')
}

function Links({title,list}:{title:string,list:Source[]}){
 if(!list.length)return null
 return <div><p className="font-semibold">{title}</p><ul className="space-y-1">{list.map((s,i)=>{const url=safeHttps(s.url)
  return <li key={i}>{url?<a href={url} target="_blank" rel="noreferrer" className="inline-flex items-start gap-1 underline">{s.title}<ExternalLink aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0"/></a>:s.title}{s.ref&&<span className="block text-xs text-[#626274]">{s.ref}</span>}</li>})}</ul></div>
}

// Ficha: por que, o ajuste, o erro a evitar, de onde vem a nota e os links.
function Ficha({item}:{item:RankingItem}){
 return <div className="mt-2 space-y-2 text-sm">
  <p>{item.why}</p>
  <p className="rounded-md bg-[#f4f9e8] p-2"><b>O ajuste que faz diferença:</b> {item.tip}</p>
  <p className="rounded-md bg-amber-50 p-2"><b>O erro a evitar:</b> {item.mistake}</p>
  <div className="rounded-md bg-slate-50 p-2"><p className="font-semibold">De onde vem a nota</p><ul className="mt-1 space-y-0.5">
   <li>🔬 Pesquisa científica: {item.science_score??'sem estudo ainda'}{item.science_score!==null?` (${EVIDENCE[item.evidence].toLowerCase()})`:''}</li>
   <li>🌐 Profissionais da web: {item.web_score??'ainda não pesquisado'}</li>
   <li>🏋️ Profissionais da 369: {item.platform_score!==null?`${item.platform_score} (prescrito por ${item.platform_pros} profissionais)`:'poucos usos ainda'}</li></ul>
   {item.aliases.length>0&&<p className="mt-1 text-xs text-[#626274]">Também chamado de: {item.aliases.join(', ')}</p>}
   {item.web_updated_at&&<p className="text-xs text-[#626274]">Pesquisa na web em {dmy(item.web_updated_at)}</p>}</div>
  <Links title="Estudos" list={item.sources}/>
  <Links title="Profissionais na web" list={item.web_sources}/>
 </div>
}

function Row({item,open,onToggle,actions}:{item:RankingItem,open:boolean,onToggle:()=>void,actions?:React.ReactNode}){
 const line=sourcesLine(item)
 return <li className={card+(item.hidden?' opacity-70':'')}>
  <button type="button" aria-expanded={open} onClick={onToggle} className="flex w-full items-center gap-3 text-left">
   <span className="w-9 text-center text-lg font-extrabold">{item.place?`${item.place}º`:'—'}</span>
   <span className="flex-1"><span className="block font-bold">{item.name}</span>
    {item.score!==null&&<span className="mt-1 flex items-center gap-2"><span className="h-2 flex-1 rounded-full bg-slate-100" aria-hidden="true"><span className="block h-2 rounded-full bg-[#a5ce41]" style={{width:`${item.score}%`}}/></span><span className="text-sm font-bold">{item.score}</span></span>}
    {line&&<span className="mt-0.5 block text-xs text-[#626274]">{line}</span>}
    {item.hidden&&<span className="mt-1 inline-block rounded-full bg-slate-200 px-2 py-0.5 text-xs font-bold">Oculto</span>}
    {!item.hidden&&item.score===null&&<span className="mt-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold">Aguardando nota</span>}</span>
   {open?<ChevronUp aria-hidden="true" className="h-5 w-5"/>:<ChevronDown aria-hidden="true" className="h-5 w-5"/>}
  </button>
  {open&&<><Ficha item={item}/>{actions}</>}
 </li>
}

type Draft=RankingItem|{name:string}|null
// Radar 369 › Ranking de exercícios. Parceiro: consulta. Admin: edita, oculta, pesos, sugestões e pesquisa na web.
export default function ExerciseRanking({admin=false}:{admin?:boolean}){
 const [role,setRole]=useState<RankingRole|null>(null),[muscle,setMuscle]=useState<Muscle>('peitoral'),[rows,setRows]=useState<RankingItem[]|null>(null),[error,setError]=useState('')
 const [open,setOpen]=useState<string|null>(null),[all,setAll]=useState(false),[editing,setEditing]=useState<Draft|'novo'>(null),[busy,setBusy]=useState(false),[info,setInfo]=useState('')
 useEffect(()=>{rankingRole().then(setRole).catch(err=>{setError(errorText(err,'Não foi possível carregar.'));setRole('parceiro')})},[])
 const load=useCallback(async()=>{setRows(null);setError('');try{setRows(await listRanking(muscle))}catch(err){setError(errorText(err,'Não foi possível carregar.'));setRows([])}},[muscle])
 useEffect(()=>{if(role)void load()},[load,role])
 const editor=role==='admin'
 const shown=rows||[]
 async function hide(item:RankingItem){try{await hideRanking(item.id,!item.hidden);await load()}catch(err){setError(errorText(err,'Não foi possível atualizar.'))}}
 async function research(){setBusy(true);setInfo('');setError('')
  try{const n=await researchRankingWeb(muscle);setInfo(`Pesquisa concluída: ${n} exercício(s) atualizado(s) em ${MUSCLES[muscle]}.`);await load()}catch(err){setError(errorText(err,'Não foi possível pesquisar agora.'))}finally{setBusy(false)}}
 if(editing)return <RankingEditor item={editing==='novo'?null:editing} muscle={muscle} onDone={()=>{setEditing(null);void load()}} onCancel={()=>setEditing(null)}/>
 const actions=(r:RankingItem)=>editor?<div className="mt-3 flex flex-wrap gap-2">
  <Button type="button" variant="outline" onClick={()=>setEditing(r)}>Editar</Button>
  <Button type="button" variant="outline" onClick={()=>void hide(r)}>{r.hidden?'Mostrar de novo':'Ocultar'}</Button>
 </div>:null
 return <section className="space-y-4" aria-label="Ranking de exercícios">
  <div><h3 className="flex items-center gap-2 text-lg font-extrabold"><Trophy aria-hidden="true" className="h-5 w-5"/>Ranking de exercícios por músculo</h3>
   <p className={muted}>Nota de 0 a 100 que junta três fontes: 🔬 pesquisas científicas, 🌐 profissionais reconhecidos na web e 🏋️ o que os profissionais da 369 mais prescrevem. Atualiza sozinho. Use como guia: a melhor escolha depende do aluno.</p></div>
  <label className="block font-semibold">Músculo<select className={field} value={muscle} onChange={e=>{setMuscle(e.target.value as Muscle);setOpen(null);setAll(false);setInfo('')}}>
   {(Object.keys(MUSCLES) as Muscle[]).map(m=><option key={m} value={m}>{MUSCLES[m]}</option>)}</select></label>
  {editor&&<div className="flex flex-wrap gap-2">
   <Button type="button" variant="outline" onClick={()=>setEditing('novo')}><Plus aria-hidden="true" className="mr-1 h-4 w-4"/>Novo exercício</Button>
   <Button type="button" variant="outline" disabled={busy} onClick={()=>void research()}><Globe aria-hidden="true" className="mr-1 h-4 w-4"/>{busy?'Pesquisando (1 a 2 min)…':`Pesquisar ${MUSCLES[muscle]} na web agora`}</Button></div>}
  {info&&<p role="status" className="rounded-md bg-[#f4f9e8] p-2 text-sm">{info}</p>}
  {error&&<p role="alert">{error}</p>}
  {!rows?<p role="status">Carregando…</p>:!shown.length?<p className={card}>{editor?'Nenhum exercício neste músculo ainda.':'O ranking deste músculo está sendo montado. Volte em breve.'}</p>:<>
   <ol className="space-y-2">{(editor||all?shown:shown.slice(0,TOP)).map(r=><Row key={r.id} item={r} open={open===r.id} onToggle={()=>setOpen(open===r.id?null:r.id)} actions={actions(r)}/>)}</ol>
   {!editor&&shown.length>TOP&&<Button type="button" variant="outline" onClick={()=>setAll(!all)}>{all?'Ver só os 5 primeiros':`Saiba mais: ranking completo (${shown.length})`}</Button>}</>}
  {admin&&editor&&<><Suggestions onAdd={name=>setEditing({name})}/><Weights onSaved={()=>void load()}/></>}
 </section>
}

function RankingEditor({item,muscle,onDone,onCancel}:{item:Draft,muscle:Muscle,onDone:()=>void,onCancel:()=>void}){
 const full=item&&'id' in item?item:null
 const [f,setF]=useState({muscle:full?.muscle??muscle,name:item?.name??'',aliases:full?.aliases.join(', ')??'',science:full&&full.science_score!==null?String(full.science_score):'',
  why:full?.why??'',tip:full?.tip??'',mistake:full?.mistake??'',evidence:(full?.evidence??'moderada') as Evidence})
 const [src,setSrc]=useState<Source[]>(full?.sources.length?full.sources:[{title:'',ref:'',url:''}]),[busy,setBusy]=useState(false),[error,setError]=useState('')
 async function save(){setBusy(true);setError('')
  try{await saveRanking({id:full?.id??null,muscle:f.muscle,name:f.name,aliases:parseAliases(f.aliases),science:f.science.trim()===''?null:Number(f.science),why:f.why,tip:f.tip,mistake:f.mistake,evidence:f.evidence,sources:src});onDone()}
  catch(err){setError(errorText(err,'Não foi possível salvar.'))}finally{setBusy(false)}}
 return <div className={card+' space-y-3'}>
  <h3 className="text-lg font-extrabold">{full?'Editar exercício do ranking':'Novo exercício no ranking'}</h3>
  <p className={muted}>As notas dos profissionais da web e da 369 são automáticas. Aqui você ajusta a nota da pesquisa científica (deixe em branco se não houver estudo) e os textos.</p>
  <div className="grid gap-2 sm:grid-cols-3">
   <label className="block font-semibold">Músculo<select className={field} value={f.muscle} onChange={e=>setF({...f,muscle:e.target.value as Muscle})}>{(Object.keys(MUSCLES) as Muscle[]).map(m=><option key={m} value={m}>{MUSCLES[m]}</option>)}</select></label>
   <label className="block font-semibold sm:col-span-2">Exercício<Input value={f.name} maxLength={80} onChange={e=>setF({...f,name:e.target.value})}/></label>
   <label className="block font-semibold sm:col-span-3">Outros nomes (separe por vírgula)<Input value={f.aliases} placeholder="Ex.: Supino reto, Supino com barra" onChange={e=>setF({...f,aliases:e.target.value})}/>
    <span className="block text-xs font-normal text-[#626274]">Ajuda a reconhecer o exercício nos treinos dos profissionais.</span></label>
   <label className="block font-semibold">Nota da pesquisa científica<Input type="number" min={0} max={100} placeholder="0 a 100" value={f.science} onChange={e=>setF({...f,science:e.target.value})}/></label>
   <label className="block font-semibold sm:col-span-2">Evidência<select className={field} value={f.evidence} onChange={e=>setF({...f,evidence:e.target.value as Evidence})}>{(Object.keys(EVIDENCE) as Evidence[]).map(k=><option key={k} value={k}>{EVIDENCE[k]}</option>)}</select></label>
  </div>
  {full&&<p className={muted}>{ORIGIN[full.origin]} · Web {full.web_score??'—'} · 369: {full.platform_pros} profissionais</p>}
  <label className="block font-semibold">Por que essa nota<textarea className={field} rows={2} maxLength={500} value={f.why} onChange={e=>setF({...f,why:e.target.value})}/></label>
  <label className="block font-semibold">O ajuste que faz diferença<textarea className={field} rows={2} maxLength={300} value={f.tip} onChange={e=>setF({...f,tip:e.target.value})}/></label>
  <label className="block font-semibold">O erro a evitar<textarea className={field} rows={2} maxLength={300} value={f.mistake} onChange={e=>setF({...f,mistake:e.target.value})}/></label>
  <fieldset className="space-y-2"><legend className="font-semibold">Estudos (até 5)</legend>
   <p className={muted}>Título do estudo e referência (autor, revista, ano). Sem link, o app cria uma busca no PubMed pelo título.</p>
   {src.map((s,i)=><div key={i} className="space-y-1 rounded-lg border p-2">
    <Input aria-label={`Título da fonte ${i+1}`} placeholder="Título do estudo" value={s.title} maxLength={250} onChange={e=>setSrc(l=>l.map((x,k)=>k===i?{...x,title:e.target.value}:x))}/>
    <Input aria-label={`Referência da fonte ${i+1}`} placeholder="Autor e cols., Revista, ano" value={s.ref} maxLength={150} onChange={e=>setSrc(l=>l.map((x,k)=>k===i?{...x,ref:e.target.value}:x))}/>
    <Input aria-label={`Link da fonte ${i+1}`} placeholder="https://pubmed.ncbi.nlm.nih.gov/…" value={s.url} maxLength={500} onChange={e=>setSrc(l=>l.map((x,k)=>k===i?{...x,url:e.target.value}:x))}/>
    <Button type="button" variant="outline" onClick={()=>setSrc(l=>l.filter((_,k)=>k!==i))}>Tirar fonte</Button></div>)}
   <Button type="button" variant="outline" disabled={src.length>=5} onClick={()=>setSrc(l=>[...l,{title:'',ref:'',url:''}])}><Plus aria-hidden="true" className="mr-1 h-4 w-4"/>Estudo</Button>
  </fieldset>
  {error&&<p role="alert">{error}</p>}
  <div className="flex flex-wrap gap-2"><Button type="button" disabled={busy} onClick={()=>void save()}>{busy?'Salvando…':'Salvar'}</Button><Button type="button" variant="outline" onClick={onCancel}>Cancelar</Button></div>
 </div>
}

// Admin: exercícios que os profissionais da 369 mais prescrevem e ainda não estão no ranking.
function Suggestions({onAdd}:{onAdd:(name:string)=>void}){
 const [rows,setRows]=useState<{name:string,pros:number}[]|null>(null),[error,setError]=useState('')
 useEffect(()=>{rankingSuggestions().then(setRows).catch(err=>{setError(errorText(err,'Não foi possível carregar.'));setRows([])})},[])
 return <details className={card}><summary className="min-h-11 cursor-pointer py-2 font-bold">Sugestões dos profissionais da 369 ({rows?.length??'…'})</summary>
  <p className={muted}>Exercícios prescritos por vários profissionais que ainda não estão no ranking. A pesquisa na web também avalia estes. Ou adicione você mesmo.</p>
  {error&&<p role="alert">{error}</p>}
  {!rows?<p role="status">Carregando…</p>:!rows.length?<p className={muted}>Nenhuma sugestão por enquanto.</p>:
  <ul className="mt-2 space-y-1">{rows.map(r=><li key={r.name} className="flex min-h-11 items-center justify-between gap-2"><span>{r.name} <span className={muted}>({r.pros} profissionais)</span></span>
   <Button type="button" variant="outline" onClick={()=>onAdd(r.name)}>Adicionar</Button></li>)}</ul>}
 </details>
}

// Admin: peso de cada fonte na nota final e mínimo de profissionais para contar a plataforma.
function Weights({onSaved}:{onSaved:()=>void}){
 const [s,setS]=useState<Record<keyof RankingSettings,string>|null>(null),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false)
 useEffect(()=>{rankingSettings().then(v=>setS({ciencia:String(v.ciencia),web:String(v.web),plataforma:String(v.plataforma),min_profissionais:String(v.min_profissionais)})).catch(err=>setMsg(errorText(err,'Não foi possível carregar.')))},[])
 async function save(){if(!s)return;setBusy(true);setMsg('')
  try{await setRankingSettings({ciencia:Number(s.ciencia),web:Number(s.web),plataforma:Number(s.plataforma),min_profissionais:Number(s.min_profissionais)});setMsg('Pesos salvos e notas recalculadas.');onSaved()}
  catch(err){setMsg(errorText(err,'Não foi possível salvar.'))}finally{setBusy(false)}}
 const label:Record<keyof RankingSettings,string>={ciencia:'🔬 Peso da pesquisa científica',web:'🌐 Peso dos profissionais da web',plataforma:'🏋️ Peso dos profissionais da 369',min_profissionais:'Mínimo de profissionais da 369 para contar'}
 return <details className={card}><summary className="min-h-11 cursor-pointer py-2 font-bold">Pesos da nota</summary>
  <p className={muted}>A nota final é a média das fontes que o exercício tem, com estes pesos (0 a 100).</p>
  {!s?<p role="status">{msg||'Carregando…'}</p>:<><div className="mt-2 grid gap-2 sm:grid-cols-2">{(Object.keys(label) as (keyof RankingSettings)[]).map(k=>
   <label key={k} className="block text-sm font-semibold">{label[k]}<Input type="number" min={k==='min_profissionais'?1:0} max={k==='min_profissionais'?50:100} value={s[k]} onChange={e=>setS({...s,[k]:e.target.value})}/></label>)}</div>
   {msg&&<p role="status" className="mt-2 text-sm">{msg}</p>}
   <Button type="button" className="mt-2" disabled={busy} onClick={()=>void save()}>{busy?'Salvando…':'Salvar pesos'}</Button></>}
 </details>
}
