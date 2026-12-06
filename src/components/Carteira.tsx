import React,{useCallback,useEffect,useState} from 'react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {adminDecidePayout,adminPayouts,entryLabels,myPayouts,myWallet,myWalletEntries,parseReais,requestPayout,type AdminPayout,type Payout,type WalletEntry,type WalletSummary} from '@/lib/supabase/carteira'

// Carteira do aluno e do parceiro: cashback do ranking, créditos, tarifas da 369 e saque por Pix.
const card='rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4'
const money=(c:number)=>(c/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const errorText=(err:unknown,fallback:string)=>err instanceof Error&&err.message?err.message:fallback
const day=(iso:string)=>new Date(iso).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'2-digit'})
const payoutStatus:Record<string,string>={pendente:'em análise',pago:'pago',recusado:'não realizado'}

export default function MyWallet({partner=false}:{partner?:boolean}){
 const [w,setW]=useState<WalletSummary|null>(null),[entries,setEntries]=useState<WalletEntry[]>([]),[payouts,setPayouts]=useState<Payout[]>([]),[error,setError]=useState('')
 const [amount,setAmount]=useState(''),[pix,setPix]=useState(''),[busy,setBusy]=useState(false),[note,setNote]=useState('')
 const load=useCallback(()=>{myWallet().then(r=>{setW(r);setPix(p=>p||r.pix_hint||'')}).catch(err=>setError(errorText(err,'Não foi possível carregar a carteira.')))
  myWalletEntries().then(setEntries).catch(()=>{});myPayouts().then(setPayouts).catch(()=>{})},[])
 useEffect(()=>{load()},[load])
 async function withdraw(){const c=parseReais(amount);setError('');setNote('');if(!Number.isFinite(c)||c<=0){setError('Informe o valor, ex.: 25,00.');return}
  setBusy(true);try{await requestPayout(c,pix);setAmount('');setNote('Saque pedido! A equipe 369 envia o Pix em até 3 dias úteis.');load()}catch(err){setError(errorText(err,'Não foi possível pedir o saque.'))}finally{setBusy(false)}}
 if(!w)return error?<p role="alert">{error}</p>:<p role="status">Carregando…</p>
 const neg=w.balance_cents<0,pending=payouts.some(p=>p.status==='pendente')
 return <section className="space-y-3" aria-label="Carteira"><h2 className="text-xl font-bold">Carteira</h2>
  <div className={card+' space-y-1'+(neg?' border-amber-400':' border-[#a5ce41]')}><p className="text-sm text-[#626274]">Saldo</p><p className={'text-3xl font-extrabold tabular-nums'+(neg?' text-[#b42318]':'')}>{money(w.balance_cents)}</p>
   {w.pending_payout_cents>0&&<p className="text-sm">Saque em análise: {money(w.pending_payout_cents)}</p>}
   <p className="text-xs text-[#626274]">{partner?'Entram aqui o seu cashback do ranking e os sinais que os alunos pagam pelo app (sem Mercado Pago conectado). Saem as tarifas da 369 das aulas concluídas (o que faltar depois da reserva de R$ 1). Se ficar negativo, o próximo cashback cobre.'
    :'Entram aqui o seu cashback do ranking e valores devolvidos quando uma aula é cancelada.'}</p></div>
  {w.balance_cents>=w.min_payout_cents&&!pending?<form className={card+' space-y-2'} onSubmit={e=>{e.preventDefault();void withdraw()}}><h3 className="font-extrabold">Sacar por Pix</h3>
   <div className="grid gap-2 sm:grid-cols-2"><label className="block text-sm font-semibold">Valor (mínimo {money(w.min_payout_cents)})<Input inputMode="decimal" placeholder="ex.: 25,00" maxLength={12} value={amount} onChange={e=>setAmount(e.target.value)}/></label>
    <label className="block text-sm font-semibold">Chave Pix<Input maxLength={140} placeholder="CPF, e-mail, celular ou chave aleatória" value={pix} onChange={e=>setPix(e.target.value)}/></label></div>
   <Button type="submit" disabled={busy}>{busy?'Enviando…':'Pedir saque'}</Button></form>
   :<p className="text-sm text-[#626274]">{pending?'Você tem um saque em análise.':`O saque fica disponível a partir de ${money(w.min_payout_cents)} de saldo.`}</p>}
  {error&&<p role="alert">{error}</p>}{note&&<p role="status" className="rounded-md bg-[#f4f9e8] p-2 font-semibold">{note}</p>}
  <div className={card+' space-y-2'}><h3 className="font-extrabold">Extrato</h3>
   {entries.length?<ul className="divide-y text-sm">{entries.map(e=><li key={e.entry_id} className="flex items-start justify-between gap-2 py-2"><span><b>{entryLabels[e.kind]||e.kind}</b> · {e.description}<span className="block text-xs text-[#626274]">{day(e.created_at)}</span></span>
    <span className={'shrink-0 font-bold tabular-nums'+(e.amount_cents<0?' text-[#b42318]':' text-[#4d6b14]')}>{e.amount_cents<0?'− ':'+ '}{money(Math.abs(e.amount_cents))}</span></li>)}</ul>
    :<p className="text-sm">Nada por aqui ainda. O cashback do ranking cai aqui quando o mês é confirmado.</p>}</div>
  {payouts.length>0&&<div className={card+' space-y-2'}><h3 className="font-extrabold">Meus saques</h3><ul className="text-sm">{payouts.map(p=><li key={p.payout_id} className="py-1">{day(p.created_at)} · {money(p.amount_cents)} · {payoutStatus[p.status]}{p.note&&` (${p.note})`}</li>)}</ul></div>}
 </section>
}

// Admin: saques pedidos. Faça o Pix pelo banco da 369 e marque como pago; recusar devolve o valor à carteira.
export function AdminPayouts(){
 const [rows,setRows]=useState<AdminPayout[]|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState('')
 const load=useCallback(()=>{adminPayouts(null).then(setRows).catch(err=>{setRows([]);setError(errorText(err,'Não foi possível carregar.'))})},[])
 useEffect(()=>{load()},[load])
 async function decide(p:AdminPayout,paid:boolean){const note=paid?'':window.prompt('Motivo (a pessoa recebe):','');if(note===null)return
  if(paid&&!window.confirm(`Confirma que já enviou ${money(p.amount_cents)} por Pix para ${p.pix_key}?`))return
  setBusy(p.payout_id);setError('');try{await adminDecidePayout(p.payout_id,paid,note);load()}catch(err){setError(errorText(err,'Não foi possível salvar.'))}finally{setBusy('')}}
 return <section className="space-y-3" aria-label="Saques"><h2 className="text-xl font-bold">Saques das carteiras</h2>
  <p className="text-sm">Faça o Pix pela conta da 369 e depois marque como pago. Recusar devolve o valor para a carteira da pessoa.</p>
  {error&&<p role="alert">{error}</p>}
  {!rows?<p role="status">Carregando…</p>:!rows.length?<p className="text-sm">Nenhum saque pedido.</p>
   :<ul className="space-y-2">{rows.map(p=><li key={p.payout_id} className={card+' space-y-1 p-3'+(p.status!=='pendente'?' opacity-70':'')}>
    <p><b>{p.name}</b> ({p.role==='profissional'?'parceiro':'aluno'}) · <b>{money(p.amount_cents)}</b> · {payoutStatus[p.status]}</p>
    <p className="break-all text-sm">Chave Pix: <span className="font-mono">{p.pix_key}</span> · pedido em {day(p.created_at)} · saldo atual {money(p.balance_cents)}</p>{p.note&&<p className="text-sm">Obs.: {p.note}</p>}
    {p.status==='pendente'&&<div className="flex flex-wrap gap-2"><Button type="button" disabled={!!busy} onClick={()=>void decide(p,true)}>Já paguei — marcar como pago</Button><Button type="button" variant="outline" disabled={!!busy} onClick={()=>void decide(p,false)}>Recusar</Button></div>}</li>)}</ul>}
 </section>
}
