import React,{useEffect,useState} from 'react'
import {Button} from '@/components/ui/button'
import {adminClosePoints,adminPoints,monthLabel,myPoints,myReferral,pointsMonths,pointsRanking,pts,referralLink,
 type AdminRankRow,type Audience,type PointsRow,type RankRow,type Referral} from '@/lib/supabase/points'

// Pontos do mês, posição no ranking, link de indicação e histórico (aluno e parceiro); ranking completo no admin.
const card='rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4'
const errorText=(err:unknown,fallback:string)=>err instanceof Error&&err.message?err.message:fallback
const tierNames:Record<string,string>={gratis:'Grátis',basico:'Básico',pro:'Pro',premium:'Premium',pro_parceiro:'Pro Parceiro'}

function servicesText(r:PointsRow){
 if(r.tier==='gratis')return 'No plano grátis contam só a nota e o tempo de casa.'
 if(r.audience==='parceiro')return r.tier==='pro_parceiro'?'Pro Parceiro: 150 serviços fixos por mês.':'Serviços: aulas concluídas no mês com avaliação do aluno.'
 return 'Serviços: aulas concluídas com o seu profissional no mês ou, sem vínculo, cada R$ 1 gasto em planos e conteúdos.'
}

export function ReferralCard(){
 const [ref,setRef]=useState<Referral|null>(null),[error,setError]=useState(''),[copied,setCopied]=useState(false)
 useEffect(()=>{let live=true;myReferral().then(r=>{if(live)setRef(r)}).catch(err=>{if(live)setError(errorText(err,'Não foi possível criar seu link.'))});return()=>{live=false}},[])
 if(error)return <p role="alert">{error}</p>
 if(!ref)return <p role="status">Carregando seu link…</p>
 const link=referralLink(ref.code),text=`Vem treinar comigo na 369 WELLNESS! Crie sua conta pelo meu link: ${link}`
 async function copy(){try{await navigator.clipboard.writeText(link);setCopied(true)}catch{setCopied(false)}}
 return <div className={card+' space-y-2'}>
  <p className="font-bold">Indique e suba no ranking</p>
  <p className="text-sm">Cada pessoa que criar a conta pelo seu link soma nas suas indicações do mês. A cada 9 indicações, seus serviços valem o dobro.</p>
  <p className="break-all rounded-lg bg-slate-50 p-2 text-sm font-mono">{link}</p>
  <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" onClick={()=>void copy()}>{copied?'Link copiado':'Copiar link'}</Button>
   <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center rounded-md bg-[#25D366] px-4 text-sm font-bold text-white">Enviar pelo WhatsApp</a></div>
  <p className="text-sm text-[#626274]">Indicações neste mês: <b>{ref.month_count}</b> · no total: <b>{ref.total}</b></p>
 </div>
}

function RankingList({audience}:{audience:Audience}){
 const [months,setMonths]=useState<string[]>([]),[month,setMonth]=useState<string|null>(null),[rows,setRows]=useState<RankRow[]|null>(null),[error,setError]=useState('')
 useEffect(()=>{pointsMonths().then(setMonths).catch(()=>undefined)},[])
 useEffect(()=>{let live=true;setRows(null);setError('');pointsRanking(audience,month).then(r=>{if(live)setRows(r)}).catch(err=>{if(live)setError(errorText(err,'Não foi possível carregar o ranking.'))});return()=>{live=false}},[audience,month])
 return <section className={card+' space-y-2'} aria-label="Ranking">
  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-extrabold">Ranking dos {audience==='aluno'?'alunos':'parceiros'}</h3>
   <label className="text-sm">Mês <select className="ml-1 rounded-md border p-1" value={month||''} onChange={e=>setMonth(e.target.value||null)}>
    <option value="">Este mês (ao vivo)</option>{months.map(m=><option key={m} value={m}>{monthLabel(m)}</option>)}</select></label></div>
  {error&&<p role="alert">{error}</p>}
  {!rows&&!error&&<p role="status">Carregando…</p>}
  {rows&&(rows.length?<ol className="divide-y">{rows.map(r=><li key={r.place+r.name+r.points} className={'flex items-center gap-3 py-2 '+(r.me?'font-bold text-[#33325a]':'')}>
   <span className={'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-extrabold '+(r.place<=3?'bg-[#a5ce41] text-[#33325a]':'bg-slate-100')}>{r.place}</span>
   <span className="flex-1">{r.name}{r.me&&' (você)'}</span><span className="tabular-nums">{pts(r.points)} pts</span></li>)}</ol>
   :<p className="text-sm">Ainda sem ranking neste mês.</p>)}
 </section>
}

export default function MyPoints(){
 const [rows,setRows]=useState<PointsRow[]|null>(null),[error,setError]=useState('')
 useEffect(()=>{let live=true;myPoints().then(r=>{if(live)setRows(r)}).catch(err=>{if(live)setError(errorText(err,'Não foi possível carregar seus pontos.'))});return()=>{live=false}},[])
 if(error)return <p role="alert">{error}</p>
 if(!rows)return <p role="status">Carregando seus pontos…</p>
 const now=rows.find(r=>!r.closed),history=rows.filter(r=>r.closed)
 if(!now)return <p className={card}>Pontos e ranking valem para alunos e parceiros aprovados.</p>
 const base=now.tier==='gratis'?0:now.coefficient*now.services*(now.referrals/9+1)
 return <section className="space-y-4" aria-label="Pontos e ranking">
  <div className={card+' space-y-3'}>
   <div className="flex flex-wrap items-end justify-between gap-2"><div><p className="text-sm text-[#626274]">Seus pontos em {monthLabel(now.month)} (até agora)</p>
    <p className="text-4xl font-extrabold text-[#33325a]">{pts(now.points)}</p></div>
    {now.place!==null&&<p className="rounded-full bg-[#f4f9e8] px-3 py-1 font-extrabold">{now.place}º de {now.participants}</p>}</div>
   <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
    <div className="rounded-lg bg-slate-50 p-2"><dt className="text-[#626274]">Plano · coeficiente</dt><dd className="font-bold">{tierNames[now.tier]||now.tier} · {pts(now.coefficient)}</dd></div>
    <div className="rounded-lg bg-slate-50 p-2"><dt className="text-[#626274]">Serviços no mês</dt><dd className="font-bold">{pts(now.services)}</dd></div>
    <div className="rounded-lg bg-slate-50 p-2"><dt className="text-[#626274]">Indicações no mês</dt><dd className="font-bold">{now.referrals}</dd></div>
    <div className="rounded-lg bg-slate-50 p-2"><dt className="text-[#626274]">Nota (sem as 3 piores)</dt><dd className="font-bold">{pts(now.rating)}</dd></div>
    <div className="rounded-lg bg-slate-50 p-2"><dt className="text-[#626274]">Tempo de casa</dt><dd className="font-bold">{now.months} {now.months===1?'mês':'meses'}</dd></div>
    <div className="rounded-lg bg-slate-50 p-2"><dt className="text-[#626274]">Coeficiente × serviços × indicações</dt><dd className="font-bold">{pts(Math.round(base*100)/100)}</dd></div>
   </dl>
   <p className="text-xs text-[#626274]">Pontos = coeficiente × serviços × (indicações ÷ 9 + 1) + nota + meses de casa. {servicesText(now)} O mês fecha no dia 1 e vai para o histórico. A posição no ranking vai definir o cashback.</p>
  </div>
  <ReferralCard/>
  <RankingList audience={now.audience}/>
  <section className={card+' space-y-2'} aria-label="Histórico"><h3 className="font-extrabold">Histórico</h3>
   {history.length?<table className="w-full text-sm"><thead><tr className="text-left text-[#626274]"><th className="py-1">Mês</th><th>Pontos</th><th>Posição</th><th>Plano</th></tr></thead>
    <tbody>{history.map(h=><tr key={h.month} className="border-t"><td className="py-1">{monthLabel(h.month)}</td><td className="tabular-nums">{pts(h.points)}</td><td>{h.place}º de {h.participants}</td><td>{tierNames[h.tier]||h.tier}</td></tr>)}</tbody></table>
    :<p className="text-sm">O primeiro mês fecha no dia 1 do mês que vem.</p>}
  </section>
 </section>
}

export function AdminPoints(){
 const [audience,setAudience]=useState<Audience>('parceiro'),[months,setMonths]=useState<string[]>([]),[month,setMonth]=useState<string|null>(null)
 const [rows,setRows]=useState<AdminRankRow[]|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false)
 const loadMonths=()=>pointsMonths().then(setMonths).catch(()=>undefined)
 useEffect(()=>{void loadMonths()},[])
 useEffect(()=>{let live=true;setRows(null);setError('');adminPoints(audience,month).then(r=>{if(live)setRows(r)}).catch(err=>{if(live)setError(errorText(err,'Não foi possível carregar.'))});return()=>{live=false}},[audience,month])
 async function closePrevious(){setBusy(true);setError('');setNotice('')
  const d=new Date();const prev=new Date(d.getFullYear(),d.getMonth()-1,1);const iso=`${prev.getFullYear()}-${String(prev.getMonth()+1).padStart(2,'0')}-01`
  try{const n=await adminClosePoints(iso);setNotice(n?`${monthLabel(iso)} fechado: ${n} pessoas no histórico.`:`${monthLabel(iso)} já estava fechado.`);await loadMonths()}catch(err){setError(errorText(err,'Não foi possível fechar o mês.'))}finally{setBusy(false)}}
 return <section className="space-y-3" aria-label="Pontos e ranking (admin)">
  <p className="text-sm text-[#626274]">Pontos = coeficiente × serviços × (indicações ÷ 9 + 1) + nota + meses de casa. O mês anterior fecha sozinho no dia 1 (00h10). O cashback por posição será definido depois.</p>
  <div className="flex flex-wrap items-center gap-2">
   {(['parceiro','aluno'] as Audience[]).map(a=><Button key={a} type="button" variant={audience===a?'default':'outline'} onClick={()=>setAudience(a)}>{a==='parceiro'?'Parceiros':'Alunos'}</Button>)}
   <select aria-label="Mês" className="rounded-md border p-2 text-sm" value={month||''} onChange={e=>setMonth(e.target.value||null)}><option value="">Este mês (ao vivo)</option>{months.map(m=><option key={m} value={m}>{monthLabel(m)}</option>)}</select>
   <Button type="button" variant="outline" disabled={busy} onClick={()=>void closePrevious()}>Fechar o mês anterior agora</Button>
  </div>
  {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
  {!rows&&!error&&<p role="status">Carregando…</p>}
  {rows&&<div className="overflow-x-auto"><table className="w-full min-w-[640px] text-sm"><thead><tr className="text-left text-[#626274]"><th className="py-1">#</th><th>Nome</th><th>Plano</th><th>Coef.</th><th>Serviços</th><th>Indic.</th><th>Nota</th><th>Meses</th><th>Pontos</th></tr></thead>
   <tbody>{rows.map(r=><tr key={r.user_id} className="border-t"><td className="py-1">{r.place}</td><td>{r.name}</td><td>{tierNames[r.tier]||r.tier}</td><td>{pts(r.coefficient)}</td><td>{pts(r.services)}</td><td>{r.referrals}</td><td>{pts(r.rating)}</td><td>{r.months}</td><td className="font-bold tabular-nums">{pts(r.points)}</td></tr>)}</tbody></table>
   {!rows.length&&<p className="text-sm">Ninguém neste ranking ainda.</p>}</div>}
 </section>
}
