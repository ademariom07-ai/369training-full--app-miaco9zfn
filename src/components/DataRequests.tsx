import React,{useCallback,useEffect,useState} from 'react'
import {ClipboardCheck} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {adminDecideDataRequest,adminListDataRequests,cancelDataRequest,fieldLabels,myDataRequests,type AdminDataRequest,type MyDataRequest} from '@/lib/supabase/dataChanges'

// Pedidos de alteração de dados (SQL 68): o usuário acompanha em Meu perfil; o admin decide em Verificações.
const errorText=(err:unknown,fallback:string)=>err instanceof Error&&err.message?err.message:fallback
const card='rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4'
const statusText={pendente:'Aguardando aprovação',aprovado:'Aprovado',recusado:'Recusado'} as const
const tone={pendente:'bg-amber-100 text-amber-900',aprovado:'bg-[#eef6dc] text-[#4d6b14]',recusado:'bg-red-100 text-red-800'} as const

export default function MyDataRequests({owner,partner}:{owner:string,partner:boolean}){
 const [rows,setRows]=useState<MyDataRequest[]|null>(null),[error,setError]=useState('')
 const load=useCallback(()=>{myDataRequests().then(setRows).catch(()=>setRows([]))},[])
 useEffect(()=>{load()},[load,owner])
 async function cancel(id:string){setError('');try{await cancelDataRequest(id);load()}catch(err){setError(errorText(err,'Não foi possível cancelar.'))}}
 const recent=(rows??[]).filter(r=>r.status==='pendente'||(r.reviewed_at&&Date.now()-Date.parse(r.reviewed_at)<14*864e5))
 if(!partner&&!recent.length)return null
 return <section className={card+' space-y-2'} aria-label="Pedidos de alteração">
  <h3 className="flex items-center gap-2 font-extrabold"><ClipboardCheck aria-hidden="true" className="h-5 w-5"/>Pedidos de alteração</h3>
  {partner&&<p className="text-sm text-[#626274]">Como parceiro, toda alteração de nome, celular, CPF, região e vitrine passa pela aprovação da equipe 369. Até aprovar, vale o dado atual.</p>}
  {!rows?<p role="status" className="text-sm">Carregando…</p>:!recent.length?<p className="text-sm">Nenhum pedido no momento.</p>:<ul className="space-y-2">{recent.map(r=><li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
   <div><p className="font-bold">{fieldLabels[r.field]??r.field}{r.summary?`: ${r.summary}`:''}</p>
    <p className="mt-1"><span className={'rounded-full px-2 py-0.5 text-xs font-bold '+tone[r.status]}>{statusText[r.status]}</span>{r.status==='recusado'&&r.review_reason?` — ${r.review_reason}`:''}{r.field==='excluir_conta'&&r.status==='pendente'?' · a equipe 369 confirma em até 15 dias':''}</p></div>
   {r.status==='pendente'&&<Button type="button" variant="outline" onClick={()=>void cancel(r.id)}>Cancelar pedido</Button>}
  </li>)}</ul>}
  {error&&<p role="alert" className="text-sm">{error}</p>}
 </section>
}

export function AdminDataRequests(){
 const [rows,setRows]=useState<AdminDataRequest[]|null>(null),[reason,setReason]=useState<Record<string,string>>({}),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const load=useCallback(()=>{adminListDataRequests().then(setRows).catch(err=>{setRows([]);setError(errorText(err,'Não foi possível carregar.'))})},[])
 useEffect(()=>{load()},[load])
 async function decide(r:AdminDataRequest,approve:boolean){
  if(approve&&r.field==='excluir_conta'&&!window.confirm(`Excluir a conta de ${r.display_name}? Não dá para desfazer.`))return
  setError('');setNotice('')
  try{const out=await adminDecideDataRequest(r.id,approve,reason[r.id]??'')
   setNotice(!approve?'Pedido recusado. A pessoa vê o motivo em Meu perfil.':r.field==='excluir_conta'?(out==='excluida'?'Conta excluída.':'Conta anonimizada (havia registros que precisam ficar guardados).'):'Alteração aprovada e aplicada.');load()}
  catch(err){setError(errorText(err,'Não foi possível registrar.'))}}
 return <div className="space-y-3">
  <h3 className="text-lg font-extrabold">Alterações de dados</h3>
  <p className="text-sm text-[#626274]">Parceiros: nome, celular, CPF, região e vitrine. Todos: pedidos de exclusão de conta (LGPD: responder em até 15 dias).</p>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status" className={card+' border-[#a5ce41]'}>{notice}</p>}
  {!rows?<p role="status">Carregando…</p>:!rows.length?<p className={card}>Nenhuma alteração aguardando.</p>:rows.map(r=><article key={r.id} className={card+' space-y-2'+(r.field==='excluir_conta'?' border-red-300':'')}>
   <p className="font-extrabold">{r.display_name} <span className="text-sm font-normal text-[#626274]">{r.email} · {r.role==='profissional'?'parceiro':r.role}</span></p>
   <p className="text-sm"><b>{fieldLabels[r.field]??r.field}</b> · pedido em {new Date(r.created_at).toLocaleString('pt-BR')}</p>
   {r.field!=='excluir_conta'&&<p className="text-sm">Atual: {r.previous??'—'}</p>}
   <p className="text-sm">{r.field==='excluir_conta'?'':'Novo: '}<b>{r.summary}</b></p>
   {r.details&&<div className="space-y-1 rounded-md border p-2 text-sm">{(['bio','education','experience'] as const).map(k=>typeof r.details?.[k]==='string'&&r.details[k]?<p key={k} className="whitespace-pre-line"><b>{k==='bio'?'Sobre':k==='education'?'Formação':'Experiência'}:</b> {String(r.details[k])}</p>:null)}</div>}
   <label className="block text-sm font-semibold">Motivo<Input maxLength={300} value={reason[r.id]??''} onChange={e=>setReason(x=>({...x,[r.id]:e.target.value}))} placeholder="Ex.: dados conferidos"/></label>
   <div className="flex flex-wrap gap-2"><Button type="button" onClick={()=>void decide(r,true)}>{r.field==='excluir_conta'?'Confirmar exclusão':'Aprovar'}</Button><Button type="button" variant="outline" onClick={()=>void decide(r,false)}>Recusar</Button></div>
  </article>)}
 </div>
}
