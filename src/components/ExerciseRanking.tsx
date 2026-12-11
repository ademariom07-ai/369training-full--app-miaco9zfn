import React,{useCallback,useEffect,useMemo,useState} from 'react'
import {ChevronDown,ChevronUp,ExternalLink,Plus,Trophy} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {EVIDENCE,MUSCLES,STATUS_LABEL,adminRankingReviewers,adminSetRankingReviewer,listRanking,rankingRole,safeHttps,saveRanking,setRankingStatus,
 type Evidence,type Muscle,type RankingItem,type RankingRole,type RankingStatus,type Source} from '@/lib/supabase/exerciseRanking'

const errorText=(err:unknown,fallback:string)=>err instanceof Error&&err.message?err.message:fallback
const card='rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4'
const field='mt-1 block w-full rounded-md border p-2 text-sm'
const muted='text-sm text-[#626274]'
const TOP=5
const statusColor:Record<RankingStatus,string>={rascunho:'bg-slate-100',revisao:'bg-amber-100',publicado:'bg-[#eef6dc]',arquivado:'bg-slate-200'}
const dmy=(iso:string)=>iso.slice(0,10).split('-').reverse().join('/')

// Ficha técnica: posição, nota, por que, o ajuste que faz diferença, o erro a evitar e as fontes.
function Ficha({item}:{item:RankingItem}){
 return <div className="mt-2 space-y-2 text-sm">
  <p>{item.why}</p>
  <p className="rounded-md bg-[#f4f9e8] p-2"><b>O ajuste que faz diferença:</b> {item.tip}</p>
  <p className="rounded-md bg-amber-50 p-2"><b>O erro a evitar:</b> {item.mistake}</p>
  <p className={muted}>{EVIDENCE[item.evidence]}{item.reviewed_at&&item.reviewer_name?` · revisado por ${item.reviewer_name} em ${dmy(item.reviewed_at)}`:''}</p>
  {item.sources.length>0&&<div><p className="font-semibold">Estudos por trás da nota</p><ul className="space-y-1">{item.sources.map((s,i)=>{const url=safeHttps(s.url)
   return <li key={i}>{url?<a href={url} target="_blank" rel="noreferrer" className="inline-flex items-start gap-1 underline">{s.title}<ExternalLink aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0"/></a>:s.title}{s.ref&&<span className="block text-xs text-[#626274]">{s.ref}</span>}</li>})}</ul></div>}
 </div>
}

function Row({item,open,onToggle,actions}:{item:RankingItem,open:boolean,onToggle:()=>void,actions?:React.ReactNode}){
 return <li className={card}>
  <button type="button" aria-expanded={open} onClick={onToggle} className="flex w-full items-center gap-3 text-left">
   <span className="w-9 text-center text-lg font-extrabold">{item.place?`${item.place}º`:'—'}</span>
   <span className="flex-1"><span className="block font-bold">{item.name}</span>
    <span className="mt-1 flex items-center gap-2"><span className="h-2 flex-1 rounded-full bg-slate-100" aria-hidden="true"><span className="block h-2 rounded-full bg-[#a5ce41]" style={{width:`${item.score}%`}}/></span><span className="text-sm font-bold">{item.score}</span></span>
    {item.status!=='publicado'&&<span className={'mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-bold '+statusColor[item.status]}>{STATUS_LABEL[item.status]}</span>}</span>
   {open?<ChevronUp aria-hidden="true" className="h-5 w-5"/>:<ChevronDown aria-hidden="true" className="h-5 w-5"/>}
  </button>
  {open&&<><Ficha item={item}/>{item.review_note&&item.status!=='publicado'&&<p className="mt-2 rounded-md bg-slate-50 p-2 text-sm"><b>Observação:</b> {item.review_note}</p>}{actions}</>}
 </li>
}

// Radar 369 › Ranking de exercícios. Parceiro: só publicado. Admin e revisor: rascunhos, revisão e edição.
export default function ExerciseRanking({admin=false}:{admin?:boolean}){
 const [role,setRole]=useState<RankingRole|null>(null),[muscle,setMuscle]=useState<Muscle>('peitoral'),[rows,setRows]=useState<RankingItem[]|null>(null),[error,setError]=useState('')
 const [open,setOpen]=useState<string|null>(null),[all,setAll]=useState(false),[editing,setEditing]=useState<RankingItem|null|'novo'>(null),[filter,setFilter]=useState<'publicado'|'revisao'|'rascunho'|'arquivado'>('publicado')
 useEffect(()=>{rankingRole().then(setRole).catch(err=>{setError(errorText(err,'Não foi possível carregar.'));setRole('parceiro')})},[])
 const load=useCallback(async()=>{setRows(null);setError('');try{setRows(await listRanking(role==='parceiro'?muscle:null))}catch(err){setError(errorText(err,'Não foi possível carregar.'));setRows([])}},[muscle,role])
 useEffect(()=>{if(role)void load()},[load,role])
 const editor=role==='admin'||role==='revisor'
 const mine=useMemo(()=>(rows||[]).filter(r=>r.muscle===muscle),[rows,muscle])
 const shown=editor?mine.filter(r=>r.status===filter):mine
 const counts=useMemo(()=>{const c:Record<string,number>={};(rows||[]).forEach(r=>{c[r.status]=(c[r.status]||0)+1});return c},[rows])
 async function act(item:RankingItem,action:'enviar'|'aprovar'|'devolver'|'arquivar'|'restaurar'){
  let note=''
  if(action==='devolver'){note=window.prompt('O que precisa mudar?')||'';if(!note.trim())return}
  if(action==='aprovar'){const n=window.prompt('Observação da revisão (opcional):','');if(n===null)return;note=n}
  try{await setRankingStatus(item.id,action,note);await load()}catch(err){setError(errorText(err,'Não foi possível atualizar.'))}
 }
 if(editing)return <RankingEditor item={editing==='novo'?null:editing} muscle={muscle} onDone={()=>{setEditing(null);void load()}} onCancel={()=>setEditing(null)}/>
 const actions=(r:RankingItem)=>editor?<div className="mt-3 flex flex-wrap gap-2">
  {r.status!=='arquivado'&&<Button type="button" variant="outline" onClick={()=>setEditing(r)}>Editar</Button>}
  {r.status==='rascunho'&&<Button type="button" onClick={()=>void act(r,'enviar')}>Enviar para revisão</Button>}
  {r.status==='revisao'&&role==='revisor'&&<><Button type="button" onClick={()=>void act(r,'aprovar')}>Aprovar e publicar</Button><Button type="button" variant="outline" onClick={()=>void act(r,'devolver')}>Devolver</Button></>}
  {role==='admin'&&r.status!=='arquivado'&&<Button type="button" variant="outline" onClick={()=>void act(r,'arquivar')}>Arquivar</Button>}
  {role==='admin'&&r.status==='arquivado'&&<Button type="button" variant="outline" onClick={()=>void act(r,'restaurar')}>Restaurar</Button>}
 </div>:null
 return <section className="space-y-4" aria-label="Ranking de exercícios">
  <div><h3 className="flex items-center gap-2 text-lg font-extrabold"><Trophy aria-hidden="true" className="h-5 w-5"/>Ranking de exercícios por músculo</h3>
   <p className={muted}>Nota de 0 a 100 para cada exercício, com o ajuste que faz diferença, o erro a evitar e os estudos por trás da nota. Conteúdo da 369, revisado por profissional de educação física antes de publicar. Use como guia: a melhor escolha depende do aluno.</p></div>
  {role==='revisor'&&<p className={card+' border-amber-300 bg-amber-50 text-sm'}>Você é <b>revisor do ranking</b>: confira nota, textos e fontes e toque em "Aprovar e publicar" ou "Devolver".</p>}
  {editor&&<div className="flex flex-wrap gap-2" role="tablist">{(['publicado','revisao','rascunho','arquivado'] as const).map(s=><Button key={s} type="button" role="tab" aria-selected={filter===s} variant={filter===s?'default':'outline'} onClick={()=>setFilter(s)}>{STATUS_LABEL[s]} ({counts[s]||0})</Button>)}</div>}
  <label className="block font-semibold">Músculo<select className={field} value={muscle} onChange={e=>{setMuscle(e.target.value as Muscle);setOpen(null);setAll(false)}}>
   {(Object.keys(MUSCLES) as Muscle[]).map(m=><option key={m} value={m}>{MUSCLES[m]}{editor?` (${(rows||[]).filter(r=>r.muscle===m&&r.status===filter).length})`:''}</option>)}</select></label>
  {editor&&<Button type="button" variant="outline" onClick={()=>setEditing('novo')}><Plus aria-hidden="true" className="mr-1 h-4 w-4"/>Novo exercício em {MUSCLES[muscle]}</Button>}
  {error&&<p role="alert">{error}</p>}
  {!rows?<p role="status">Carregando…</p>:!shown.length?<p className={card}>{editor?'Nada aqui.':'O ranking deste músculo ainda está em revisão. Volte em breve.'}</p>:<>
   <ol className="space-y-2">{(editor||all?shown:shown.slice(0,TOP)).map(r=><Row key={r.id} item={r} open={open===r.id} onToggle={()=>setOpen(open===r.id?null:r.id)} actions={actions(r)}/>)}</ol>
   {!editor&&shown.length>TOP&&<Button type="button" variant="outline" onClick={()=>setAll(!all)}>{all?'Ver só os 5 primeiros':`Saiba mais: ranking completo (${shown.length})`}</Button>}</>}
  {admin&&role==='admin'&&<Reviewers/>}
 </section>
}

function RankingEditor({item,muscle,onDone,onCancel}:{item:RankingItem|null,muscle:Muscle,onDone:()=>void,onCancel:()=>void}){
 const [f,setF]=useState({muscle:item?.muscle??muscle,name:item?.name??'',score:String(item?.score??70),why:item?.why??'',tip:item?.tip??'',mistake:item?.mistake??'',evidence:(item?.evidence??'moderada') as Evidence})
 const [src,setSrc]=useState<Source[]>(item?.sources.length?item.sources:[{title:'',ref:'',url:''}]),[busy,setBusy]=useState(false),[error,setError]=useState('')
 async function save(){setBusy(true);setError('');try{await saveRanking({id:item?.id??null,...f,score:Number(f.score),sources:src});onDone()}catch(err){setError(errorText(err,'Não foi possível salvar.'))}finally{setBusy(false)}}
 return <div className={card+' space-y-3'}>
  <h3 className="text-lg font-extrabold">{item?'Editar exercício do ranking':'Novo exercício no ranking'}</h3>
  {item?.status==='publicado'&&<p className="rounded-md bg-amber-50 p-2 text-sm">Ao salvar, este exercício volta para revisão e sai do ranking até ser aprovado de novo.</p>}
  <div className="grid gap-2 sm:grid-cols-3">
   <label className="block font-semibold">Músculo<select className={field} value={f.muscle} onChange={e=>setF({...f,muscle:e.target.value as Muscle})}>{(Object.keys(MUSCLES) as Muscle[]).map(m=><option key={m} value={m}>{MUSCLES[m]}</option>)}</select></label>
   <label className="block font-semibold sm:col-span-2">Exercício<Input value={f.name} maxLength={80} onChange={e=>setF({...f,name:e.target.value})}/></label>
   <label className="block font-semibold">Nota (0 a 100)<Input type="number" min={0} max={100} value={f.score} onChange={e=>setF({...f,score:e.target.value})}/></label>
   <label className="block font-semibold sm:col-span-2">Evidência<select className={field} value={f.evidence} onChange={e=>setF({...f,evidence:e.target.value as Evidence})}>{(Object.keys(EVIDENCE) as Evidence[]).map(k=><option key={k} value={k}>{EVIDENCE[k]}</option>)}</select></label>
  </div>
  <label className="block font-semibold">Por que essa nota<textarea className={field} rows={2} maxLength={500} value={f.why} onChange={e=>setF({...f,why:e.target.value})}/></label>
  <label className="block font-semibold">O ajuste que faz diferença<textarea className={field} rows={2} maxLength={300} value={f.tip} onChange={e=>setF({...f,tip:e.target.value})}/></label>
  <label className="block font-semibold">O erro a evitar<textarea className={field} rows={2} maxLength={300} value={f.mistake} onChange={e=>setF({...f,mistake:e.target.value})}/></label>
  <fieldset className="space-y-2"><legend className="font-semibold">Fontes (até 5)</legend>
   <p className={muted}>Título do estudo e referência (autor, revista, ano). Sem link, o app cria uma busca no PubMed pelo título.</p>
   {src.map((s,i)=><div key={i} className="space-y-1 rounded-lg border p-2">
    <Input aria-label={`Título da fonte ${i+1}`} placeholder="Título do estudo" value={s.title} maxLength={250} onChange={e=>setSrc(l=>l.map((x,k)=>k===i?{...x,title:e.target.value}:x))}/>
    <Input aria-label={`Referência da fonte ${i+1}`} placeholder="Autor e cols., Revista, ano" value={s.ref} maxLength={150} onChange={e=>setSrc(l=>l.map((x,k)=>k===i?{...x,ref:e.target.value}:x))}/>
    <Input aria-label={`Link da fonte ${i+1}`} placeholder="https://pubmed.ncbi.nlm.nih.gov/…" value={s.url} maxLength={500} onChange={e=>setSrc(l=>l.map((x,k)=>k===i?{...x,url:e.target.value}:x))}/>
    <Button type="button" variant="outline" onClick={()=>setSrc(l=>l.filter((_,k)=>k!==i))}>Tirar fonte</Button></div>)}
   <Button type="button" variant="outline" disabled={src.length>=5} onClick={()=>setSrc(l=>[...l,{title:'',ref:'',url:''}])}><Plus aria-hidden="true" className="mr-1 h-4 w-4"/>Fonte</Button>
  </fieldset>
  {error&&<p role="alert">{error}</p>}
  <div className="flex flex-wrap gap-2"><Button type="button" disabled={busy} onClick={()=>void save()}>{busy?'Salvando…':'Salvar'}</Button><Button type="button" variant="outline" onClick={onCancel}>Cancelar</Button></div>
 </div>
}

// Admin: escolhe os parceiros de educação física que revisam e publicam o ranking.
function Reviewers(){
 const [rows,setRows]=useState<{user_id:string,display_name:string,credential:string,reviewer:boolean}[]|null>(null),[error,setError]=useState('')
 const load=useCallback(()=>{adminRankingReviewers().then(setRows).catch(err=>{setError(errorText(err,'Não foi possível carregar.'));setRows([])})},[])
 useEffect(()=>{load()},[load])
 return <details className={card}><summary className="min-h-11 cursor-pointer py-2 font-bold">Revisores do ranking ({(rows||[]).filter(r=>r.reviewer).length})</summary>
  <p className={muted}>Só um parceiro aprovado de educação física indicado aqui pode publicar exercícios no ranking.</p>
  {error&&<p role="alert">{error}</p>}
  {!rows?<p role="status">Carregando…</p>:!rows.length?<p className={muted}>Nenhum parceiro aprovado de educação física ainda.</p>:
  <ul className="mt-2 space-y-1">{rows.map(r=><li key={r.user_id}><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={r.reviewer} onChange={e=>void adminSetRankingReviewer(r.user_id,e.target.checked).then(load).catch(err=>setError(errorText(err,'Não foi possível salvar.')))}/>{r.display_name||'Parceiro'} <span className={muted}>({r.credential})</span></label></li>)}</ul>}
 </details>
}
