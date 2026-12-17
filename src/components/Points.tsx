import React,{useEffect,useState} from 'react'
import {Button} from '@/components/ui/button'
import {adminClosePoints,adminPoints,brl,cashbackMonths,cashbackSettings,confirmCashback,memberNo,monthLabel,myMemberNo,myPoints,myReferral,pointsMonths,pointsRanking,pts,recalculatePoints,referralLink,saveCashbackSettings,setCashbackTotal,
 type AdminRankRow,type CashbackMonth,type CashbackSettings,type PointsRow,type RankRow,type Referral} from '@/lib/supabase/points'

// Pontos do mês, posição no ranking único, cashback, link de indicação e histórico (aluno e parceiro); ranking e cashback no admin.
const card='rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4'
const errorText=(err:unknown,fallback:string)=>err instanceof Error&&err.message?err.message:fallback
const tierNames:Record<string,string>={gratis:'Grátis',basico:'Básico',pro:'Pro',premium:'Premium',pro_parceiro:'Pro Parceiro'}
const statusNames:Record<string,string>={estimado:'estimado',previa:'em conferência',confirmado:'confirmado'}
const FORMULA='Pontos = plano × serviços no mês × indicações + nota + meses de casa (+1 ponto para o aluno por aula concluída que ele pagou pelo app). Sem indicação conta 1; sem avaliação a nota é 5; quem entra já começa com 1 mês.'

function servicesText(r:PointsRow){
 if(r.tier==='gratis')return 'No plano grátis o coeficiente é 0: contam a nota e o tempo de casa.'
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
  <p className="text-sm">Cada pessoa que criar a conta pelo seu link soma nas suas indicações do mês. As indicações multiplicam plano × serviços: 0 ou 1 indicação = ×1, 2 indicações = ×2, 3 = ×3…</p>
  <p className="break-all rounded-lg bg-slate-50 p-2 text-sm font-mono">{link}</p>
  <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" onClick={()=>void copy()}>{copied?'Link copiado':'Copiar link'}</Button>
   <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center rounded-md bg-[#25D366] px-4 text-sm font-bold text-white">Enviar pelo WhatsApp</a></div>
  <p className="text-sm text-[#626274]">Indicações neste mês: <b>{ref.month_count}</b> · no total: <b>{ref.total}</b></p>
 </div>
}

function RankingList(){
 const [months,setMonths]=useState<string[]>([]),[month,setMonth]=useState<string|null>(null),[rows,setRows]=useState<RankRow[]|null>(null),[error,setError]=useState('')
 const [mine,setMine]=useState<number|null>(null)
 useEffect(()=>{pointsMonths().then(setMonths).catch(()=>undefined);myMemberNo().then(setMine).catch(()=>undefined)},[])
 useEffect(()=>{let live=true;setRows(null);setError('');pointsRanking(month).then(r=>{if(live)setRows(r)}).catch(err=>{if(live)setError(errorText(err,'Não foi possível carregar o ranking.'))});return()=>{live=false}},[month])
 return <section className={card+' space-y-2'} aria-label="Ranking">
  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-extrabold">Ranking da rede 369</h3>
   <label className="text-sm">Mês <select className="ml-1 rounded-md border p-1" value={month||''} onChange={e=>setMonth(e.target.value||null)}>
    <option value="">Este mês (ao vivo)</option>{months.map(m=><option key={m} value={m}>{monthLabel(m)}</option>)}</select></label></div>
  <p className="text-xs text-[#626274]">Alunos e parceiros na mesma rede. Para proteger a privacidade, cada pessoa aparece pelo nº de inscrição (ordem de cadastro) e as iniciais; você vê o seu nome{mine?` (${memberNo(mine)})`:''}, o do seu profissional e, se for profissional, o dos seus alunos. {month?'Cashback do mês fechado.':'Cashback estimado com a receita do mês até agora.'}</p>
  {error&&<p role="alert">{error}</p>}
  {!rows&&!error&&<p role="status">Carregando…</p>}
  {rows&&(rows.length?<ol className="divide-y">{rows.map((r,i)=><li key={r.member_no||i} className={'flex items-center gap-3 py-2 '+(r.me?'font-bold text-[#33325a] ':r.my_pro||r.my_student?'font-semibold ':'')+(i>0&&r.place>rows[i-1].place+1?'border-t-4 border-dotted':'')}>
   <span className={'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-extrabold '+(r.place<=3?'bg-[#a5ce41] text-[#33325a]':'bg-slate-100')}>{r.place}</span>
   <span className="flex-1">{r.name?<>{r.name}{r.me?' (você)':r.my_pro?' (seu profissional)':' (seu aluno)'}</>:<><span className="tabular-nums">{memberNo(r.member_no)}</span> · {r.initials}</>}</span><span className="tabular-nums">{pts(r.points)} pts</span>
   <span className="w-24 text-right text-sm tabular-nums text-[#4d6b14]">{r.cashback_cents>0?brl(r.cashback_cents):'—'}</span></li>)}</ol>
   :<p className="text-sm">Ainda sem ranking neste mês.</p>)}
 </section>
}

function MyCashback({now,history}:{now:PointsRow,history:PointsRow[]}){
 const confirmed=history.filter(h=>h.cashback_status==='confirmado').reduce((t,h)=>t+h.cashback_cents,0)
 const review=history.filter(h=>h.cashback_status==='previa').reduce((t,h)=>t+h.cashback_cents,0)
 return <section className={card+' space-y-3 border-[#a5ce41]'} aria-label="Meu cashback">
  <h3 className="font-extrabold">Meu cashback</h3>
  <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-3">
   <div className="rounded-lg bg-[#f4f9e8] p-3"><p className="text-[#626274]">Estimado em {monthLabel(now.month)}</p><p className="text-2xl font-extrabold text-[#33325a]">{brl(now.cashback_cents)}</p>
    <p className="text-xs">{now.place!==null?`${now.place}º lugar · ${now.grp==='topo'?'no topo da rede':'na rede'}`:''}</p></div>
   <div className="rounded-lg bg-slate-50 p-3"><p className="text-[#626274]">Em conferência</p><p className="text-2xl font-extrabold">{brl(review)}</p><p className="text-xs">Mês fechado, aguardando a 369 confirmar.</p></div>
   <div className="rounded-lg bg-slate-50 p-3"><p className="text-[#626274]">Confirmado (12 meses)</p><p className="text-2xl font-extrabold">{brl(confirmed)}</p></div>
  </div>
  <p className="text-xs text-[#626274]">Todo mês uma parte da receita da 369 vira cashback e é dividida pelo ranking: os 20% melhor colocados dividem 80% do valor e o resto da rede divide os outros 20%, sempre diminuindo do 1º para o último. O valor estimado muda até o mês fechar no dia 1.</p>
 </section>
}

export default function MyPoints(){
 const [rows,setRows]=useState<PointsRow[]|null>(null),[error,setError]=useState('')
 useEffect(()=>{let live=true;myPoints().then(r=>{if(live)setRows(r)}).catch(err=>{if(live)setError(errorText(err,'Não foi possível carregar seus pontos.'))});return()=>{live=false}},[])
 if(error)return <p role="alert">{error}</p>
 if(!rows)return <p role="status">Carregando seus pontos…</p>
 const now=rows.find(r=>!r.closed),history=rows.filter(r=>r.closed)
 if(!now)return <p className={card}>Pontos e ranking valem para alunos e parceiros aprovados.</p>
 const base=now.coefficient*now.services*Math.max(1,now.referrals)
 return <section className="space-y-4" aria-label="Pontos e ranking">
  <div className={card+' space-y-3'}>
   <div className="flex flex-wrap items-end justify-between gap-2"><div><p className="text-sm text-[#626274]">Seus pontos em {monthLabel(now.month)} (até agora)</p>
    <p className="text-4xl font-extrabold text-[#33325a]">{pts(now.points)}</p></div>
    {now.place!==null&&<p className="rounded-full bg-[#f4f9e8] px-3 py-1 font-extrabold">{now.place}º de {now.participants}</p>}</div>
   <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
    <div className="rounded-lg bg-slate-50 p-2"><dt className="text-[#626274]">Plano · coeficiente</dt><dd className="font-bold">{tierNames[now.tier]||now.tier} · {pts(now.coefficient)}</dd></div>
    <div className="rounded-lg bg-slate-50 p-2"><dt className="text-[#626274]">Serviços no mês</dt><dd className="font-bold">{pts(now.services)}</dd></div>
    <div className="rounded-lg bg-slate-50 p-2"><dt className="text-[#626274]">Indicações no mês</dt><dd className="font-bold">{now.referrals}</dd></div>
    <div className="rounded-lg bg-slate-50 p-2"><dt className="text-[#626274]">Nota (sem as 3 piores; 5 sem avaliação)</dt><dd className="font-bold">{pts(now.rating)}</dd></div>
    <div className="rounded-lg bg-slate-50 p-2"><dt className="text-[#626274]">Tempo de casa</dt><dd className="font-bold">{now.months} {now.months===1?'mês':'meses'}</dd></div>
    {now.audience==='aluno'&&<div className="rounded-lg bg-[#f4f9e8] p-2"><dt className="text-[#626274]">Aulas pagas pelo app (+1 cada)</dt><dd className="font-bold">+{pts(now.bonus)}</dd></div>}
    <div className="rounded-lg bg-slate-50 p-2"><dt className="text-[#626274]">Plano × serviços × indicações</dt><dd className="font-bold">{pts(Math.round(base*100)/100)}</dd></div>
   </dl>
   <p className="text-xs text-[#626274]">{FORMULA} {servicesText(now)} Empate: ganha quem tem mais meses e depois a maior nota. O mês fecha no dia 1 e vai para o histórico.</p>
  </div>
  <MyCashback now={now} history={history}/>
  <ReferralCard/>
  <RankingList/>
  <section className={card+' space-y-2'} aria-label="Histórico"><h3 className="font-extrabold">Histórico</h3>
   {history.length?<table className="w-full text-sm"><thead><tr className="text-left text-[#626274]"><th className="py-1">Mês</th><th>Pontos</th><th>Posição</th><th>Cashback</th></tr></thead>
    <tbody>{history.map(h=><tr key={h.month} className="border-t"><td className="py-1">{monthLabel(h.month)}</td><td className="tabular-nums">{pts(h.points)}</td><td>{h.place}º de {h.participants}</td><td>{brl(h.cashback_cents)} <span className="text-xs text-[#626274]">({statusNames[h.cashback_status]||h.cashback_status})</span></td></tr>)}</tbody></table>
    :<p className="text-sm">O primeiro mês fecha no dia 1 do mês que vem.</p>}
  </section>
 </section>
}

const numText=(v:string)=>Number(v.replace(',','.'))
function CashbackAdmin({onChanged}:{onChanged:()=>void}){
 const [cfg,setCfg]=useState<CashbackSettings|null>(null),[form,setForm]=useState<Record<string,string>>({}),[months,setMonths]=useState<CashbackMonth[]>([]),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false)
 const load=()=>{cashbackSettings().then(c=>{setCfg(c);setForm({percent:String(c.percent),top_network:String(c.top_network),top_share:String(c.top_share),ratio_top:String(c.ratio_top),ratio_rest:String(c.ratio_rest),referral_cap:String(c.referral_cap)})}).catch(err=>setError(errorText(err,'Não foi possível carregar.')))
  cashbackMonths().then(setMonths).catch(()=>undefined)}
 useEffect(load,[])
 async function run(task:()=>Promise<string>){setBusy(true);setError('');setNotice('');try{setNotice(await task());load();onChanged()}catch(err){setError(errorText(err,'Não foi possível salvar.'))}finally{setBusy(false)}}
 const save=()=>run(async()=>{await saveCashbackSettings({percent:numText(form.percent),top_network:numText(form.top_network),top_share:numText(form.top_share),ratio_top:numText(form.ratio_top),ratio_rest:numText(form.ratio_rest),referral_cap:Math.round(numText(form.referral_cap))});return 'Regras do cashback salvas.'})
 const adjust=(m:CashbackMonth)=>{const v=window.prompt(`Valor total do cashback de ${monthLabel(m.month)} (R$). A receita da 369 no mês foi ${brl(m.revenue_cents)}.`,(m.total_cents/100).toFixed(2).replace('.',','));if(v===null)return
  const cents=Math.round(numText(v.replace(/\./g,'').replace(/[^\d,]/g,''))*100);if(!Number.isFinite(cents)||cents<0){setError('Valor inválido.');return}
  void run(async()=>{await setCashbackTotal(m.month,cents);return `${monthLabel(m.month)}: ${brl(cents)} redistribuídos.`})}
 const confirm=(m:CashbackMonth)=>{if(!window.confirm(`Confirmar o cashback de ${monthLabel(m.month)} (${brl(m.total_cents)})? Depois não dá para mudar, e quem recebeu é avisado.`))return
  void run(async()=>`${monthLabel(m.month)} confirmado: ${await confirmCashback(m.month)} pessoas avisadas.`)}
 const redo=(m:CashbackMonth|string)=>{const iso=typeof m==='string'?m:m.month;if(!window.confirm(`Recalcular ${monthLabel(iso)} com as regras atuais? O ranking e o cashback desse mês são refeitos.`))return
  void run(async()=>`${monthLabel(iso)} recalculado: ${await recalculatePoints(iso)} pessoas.`)}
 const field=(k:string,label:string,hint:string)=><label className="block text-sm font-semibold">{label}<input inputMode="decimal" className="mt-1 w-full rounded-md border p-2" value={form[k]??''} onChange={e=>setForm({...form,[k]:e.target.value})}/><span className="block text-xs font-normal text-[#626274]">{hint}</span></label>
 return <section className={card+' space-y-3'} aria-label="Cashback (admin)">
  <h3 className="font-extrabold">Cashback</h3>
  {cfg&&<p className="text-sm">Receita da 369 neste mês até agora: <b>{brl(cfg.month_revenue_cents)}</b> · cashback estimado: <b>{brl(cfg.month_pool_cents)}</b> ({pts(cfg.percent)}%).</p>}
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
   {field('percent','% da receita da 369','planos, créditos de IA e taxa por serviço')}
   {field('top_network','% da rede no topo','padrão 20')}
   {field('top_share','% do cashback para o topo','padrão 80')}
   {field('ratio_top','Razão no topo','1º recebe X vezes o último do topo (10)')}
   {field('ratio_rest','Razão no resto','1º do resto ÷ último colocado (10)')}
   {field('referral_cap','Teto de indicações','0 = sem teto')}
  </div>
  <Button type="button" disabled={busy||!cfg} onClick={()=>void save()}>Salvar regras</Button>
  {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
  <h4 className="font-bold">Meses fechados</h4>
  {months.length?<div className="overflow-x-auto"><table className="w-full min-w-[640px] text-sm"><thead><tr className="text-left text-[#626274]"><th className="py-1">Mês</th><th>Receita 369</th><th>%</th><th>Cashback</th><th>Pessoas</th><th>Situação</th><th></th></tr></thead>
   <tbody>{months.map(m=><tr key={m.month} className="border-t"><td className="py-1">{monthLabel(m.month)}</td><td>{brl(m.revenue_cents)}</td><td>{pts(m.percent)}%</td><td className="font-bold">{brl(m.total_cents)}</td><td>{m.paid_people} de {m.people}</td>
    <td>{m.status==='confirmado'?'Confirmado':'Prévia'}</td>
    <td className="space-x-1 whitespace-nowrap">{m.status==='previa'&&<><Button type="button" variant="outline" disabled={busy} onClick={()=>adjust(m)}>Ajustar valor</Button>
     <Button type="button" variant="outline" disabled={busy} onClick={()=>redo(m)}>Recalcular</Button><Button type="button" disabled={busy} onClick={()=>confirm(m)}>Confirmar</Button></>}</td></tr>)}</tbody></table></div>
   :<p className="text-sm">Nenhum mês fechado com cashback ainda.</p>}
  <RedoOld months={months} onRedo={redo} busy={busy}/>
 </section>
}
// Meses fechados antes desta regra (sem linha de cashback) podem ser recalculados.
function RedoOld({months,onRedo,busy}:{months:CashbackMonth[],onRedo:(iso:string)=>void,busy:boolean}){
 const [closed,setClosed]=useState<string[]>([])
 useEffect(()=>{pointsMonths().then(setClosed).catch(()=>undefined)},[months])
 const old=closed.filter(m=>!months.some(x=>x.month===m))
 if(!old.length)return null
 return <p className="text-sm">Fechado antes das regras de cashback: {old.map(m=><Button key={m} type="button" variant="outline" className="ml-1" disabled={busy} onClick={()=>onRedo(m)}>Recalcular {monthLabel(m)}</Button>)}</p>
}

export function AdminPoints(){
 const [months,setMonths]=useState<string[]>([]),[month,setMonth]=useState<string|null>(null),[v,setV]=useState(0)
 const [rows,setRows]=useState<AdminRankRow[]|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false)
 const loadMonths=()=>pointsMonths().then(setMonths).catch(()=>undefined)
 useEffect(()=>{void loadMonths()},[v])
 useEffect(()=>{let live=true;setRows(null);setError('');adminPoints(month).then(r=>{if(live)setRows(r)}).catch(err=>{if(live)setError(errorText(err,'Não foi possível carregar.'))});return()=>{live=false}},[month,v])
 async function closePrevious(){setBusy(true);setError('');setNotice('')
  const d=new Date();const prev=new Date(d.getFullYear(),d.getMonth()-1,1);const iso=`${prev.getFullYear()}-${String(prev.getMonth()+1).padStart(2,'0')}-01`
  try{const n=await adminClosePoints(iso);setNotice(n?`${monthLabel(iso)} fechado como prévia: ${n} pessoas no histórico.`:`${monthLabel(iso)} já estava fechado.`);setV(x=>x+1)}catch(err){setError(errorText(err,'Não foi possível fechar o mês.'))}finally{setBusy(false)}}
 return <section className="space-y-3" aria-label="Pontos e ranking (admin)">
  <p className="text-sm text-[#626274]">{FORMULA} Rede única (alunos e parceiros). O mês anterior fecha sozinho no dia 1 (00h10) como prévia; ajuste o valor se quiser e confirme.</p>
  <CashbackAdmin onChanged={()=>setV(x=>x+1)}/>
  <div className="flex flex-wrap items-center gap-2">
   <select aria-label="Mês" className="rounded-md border p-2 text-sm" value={month||''} onChange={e=>setMonth(e.target.value||null)}><option value="">Este mês (ao vivo)</option>{months.map(m=><option key={m} value={m}>{monthLabel(m)}</option>)}</select>
   <Button type="button" variant="outline" disabled={busy} onClick={()=>void closePrevious()}>Fechar o mês anterior agora</Button>
  </div>
  {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
  {!rows&&!error&&<p role="status">Carregando…</p>}
  {rows&&<div className="overflow-x-auto"><table className="w-full min-w-[760px] text-sm"><thead><tr className="text-left text-[#626274]"><th className="py-1">#</th><th>Nome</th><th>Tipo</th><th>Plano</th><th>Coef.</th><th>Serviços</th><th>Indic.</th><th>Nota</th><th>Meses</th><th>Pontos</th><th>Cashback</th></tr></thead>
   <tbody>{rows.map(r=><tr key={r.user_id} className={'border-t'+(r.grp==='topo'?' bg-[#f4f9e8]':'')}><td className="py-1">{r.place}</td><td>{r.name}</td><td>{r.audience==='parceiro'?'Parceiro':'Aluno'}</td><td>{tierNames[r.tier]||r.tier}</td><td>{pts(r.coefficient)}</td><td>{pts(r.services)}</td><td>{r.referrals}</td><td>{pts(r.rating)}</td><td>{r.months}</td><td className="font-bold tabular-nums">{pts(r.points)}</td><td className="tabular-nums">{brl(r.cashback_cents)}</td></tr>)}</tbody></table>
   {!rows.length&&<p className="text-sm">Ninguém neste ranking ainda.</p>}</div>}
 </section>
}
