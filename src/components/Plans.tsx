import React,{useCallback,useEffect,useState} from 'react'
import {Check,Crown,Lock,Sparkles} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {confirmMpReturn,takeMpReturn,takeReturnFlag} from '@/lib/supabase/payments'
import {FEATURES,adminGrant,adminListOrders,adminPlanSettings,adminSavePlan,adminSetPlanSettings,buyCredits,centsText,choosePartnerPlan,daysLeft,featureLabels,forgetPlan,
 listPlans,money,myOrders,myPlan,parseCents,sourceLabels,subscribe,type AdminOrder,type Feature,type MyPlan,type Order,type Plan,type PlanSettings,type Tier} from '@/lib/supabase/plans'

const errorText=(err:unknown,fallback:string)=>err instanceof Error&&err.message?err.message:fallback
// Recursos escondidos do app (a carteira do piloto) não aparecem na lista dos planos.
const HIDDEN:Feature[]=['carteira']
const card='rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4'
const chip='inline-flex items-center gap-1 rounded-full bg-[#f4f9e8] px-2 py-0.5 text-xs font-semibold text-[#33325a]'
const statusLabels:Record<string,string>={pago:'Pago',pendente:'Aguardando pagamento',recusado:'Recusado',cancelado:'Cancelado',estornado:'Estornado'}
const tierOptions:Tier[]=['gratis','basico','pro','premium']
const tierNames:Record<Tier,string>={gratis:'Grátis',basico:'Básico',pro:'Pro',premium:'Premium',pro_parceiro:'Pro Parceiro'}

// Barra de uso de IA do mês (cota do plano + créditos avulsos).
export function AiUsage({plan}:{plan:MyPlan}){
 if(plan.ai_quota===null)return <p className="text-sm text-[#626274]">Uso de IA sem limite (administrador).</p>
 const pct=plan.ai_quota>0?Math.min(100,Math.round(plan.ai_used/plan.ai_quota*100)):100
 return <div className="space-y-1"><p className="text-sm font-semibold">Usos de IA neste mês: {plan.ai_used} de {plan.ai_quota}{plan.ai_credits>0&&<> · {plan.ai_credits} extra(s)</>}</p>
  <div className="h-2 w-full overflow-hidden rounded-full bg-[#ececf1]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Uso de IA no mês"><div className="h-full bg-[#a5ce41]" style={{width:pct+'%'}}/></div>
  <p className="text-xs text-[#626274]">Treinos e dietas por IA e mensagens para a Ísis contam juntos. A cota renova no dia 1.</p></div>
}

// Mostra o conteúdo só se o plano tiver o recurso; senão, convite para evoluir de plano.
export function PlanGate({feature,onUpgrade,children}:{feature:Feature,onUpgrade:()=>void,children:React.ReactNode}){
 const [state,setState]=useState<'loading'|'ok'|'locked'>('loading')
 useEffect(()=>{let live=true;myPlan().then(p=>{if(live)setState(p.features.includes(feature)?'ok':'locked')}).catch(()=>{if(live)setState('ok')});return()=>{live=false}},[feature])
 if(state==='loading')return <p role="status">Carregando…</p>
 if(state==='ok')return <>{children}</>
 return <section className={card+' space-y-3'} aria-label="Recurso do plano"><p className="flex items-center gap-2 text-lg font-extrabold"><Lock aria-hidden="true" className="h-5 w-5 text-[#6a8a27]"/>{featureLabels[feature]} faz parte de outros planos</p>
  <p>Evolua seu plano para liberar {featureLabels[feature].toLowerCase()} e mais usos de IA por mês.</p>
  <Button type="button" onClick={onUpgrade}><Crown aria-hidden="true" className="mr-2 h-4 w-4"/>Ver planos</Button></section>
}

function PlanCard({p,current,me,busy,onAct}:{p:Plan,current:boolean,me:MyPlan,busy:boolean,onAct:(a:{kind:'assinar',period:'mensal'|'anual'}|{kind:'escolher'})=>void}){
 const partnerChoice=p.audience==='parceiro'&&p.tier!=='pro_parceiro'
 const blockedChange=partnerChoice&&!!me.chosen_tier&&!me.can_change&&me.chosen_tier!==p.tier
 return <article className={'space-y-2 rounded-[10px_22px_10px_22px] border p-4 '+(current?'border-[#33325a] bg-[#f4f9e8]':'border-[#dddee4] bg-white')}>
  <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="text-lg font-extrabold">{p.name}{current&&<span className="ml-2 text-sm font-semibold text-[#6a8a27]">· seu plano</span>}</h3>
   <p className="text-sm font-bold">{p.price_month_cents>0?<>{money(p.price_month_cents)}/mês{p.price_year_cents>0&&<> ou {money(p.price_year_cents)}/ano</>}</>:p.fee_per_service_cents>0?<>{money(p.fee_per_service_cents)} por serviço</>:'Sem custo'}</p></div>
  {p.description&&<p className="text-sm">{p.description}</p>}
  <div className="flex flex-wrap gap-1"><span className={chip}><Sparkles aria-hidden="true" className="h-3 w-3"/>{p.ai_quota} usos de IA/mês</span>{p.features.filter(f=>!HIDDEN.includes(f)).map(f=><span key={f} className={chip}><Check aria-hidden="true" className="h-3 w-3"/>{featureLabels[f]}</span>)}</div>
  {partnerChoice?<Button type="button" disabled={busy||current||blockedChange} onClick={()=>onAct({kind:'escolher'})}>{current?'Plano atual':'Escolher este plano'}</Button>
   :p.price_month_cents>0&&<div className="flex flex-wrap gap-2"><Button type="button" disabled={busy} onClick={()=>onAct({kind:'assinar',period:'mensal'})}>{current?'Renovar':'Assinar'} mensal</Button>
    {p.price_year_cents>0&&<Button type="button" variant="outline" disabled={busy} onClick={()=>onAct({kind:'assinar',period:'anual'})}>{current?'Renovar':'Assinar'} anual</Button>}</div>}
  {blockedChange&&<p className="text-xs text-[#626274]">Trocas de plano do dia 1 ao dia 3 de cada mês.</p>}
 </article>
}

export default function MyPlanView({owner}:{owner:string}){
 const [me,setMe]=useState<MyPlan|null>(null),[plans,setPlans]=useState<Plan[]>([]),[orders,setOrders]=useState<Order[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[note,setNote]=useState('')
 const load=useCallback(()=>{
  forgetPlan()
  Promise.all([myPlan(undefined,true),listPlans(),myOrders()]).then(([m,p,o])=>{setMe(m);setPlans(p.filter(x=>x.tier!=='gratis'));setOrders(o)}).catch(err=>setError(errorText(err,'Não foi possível carregar o seu plano.')))
 },[])
 useEffect(()=>{
  const flag=takeReturnFlag('plano')
  const ret=takeMpReturn();if(ret)void confirmMpReturn(ret,true).then(load)
  if(flag==='ok')setNote('Pagamento aprovado. Seu plano ou seus créditos são liberados em instantes.')
  else if(flag==='pendente')setNote('Pagamento em análise. Avisamos quando for aprovado.')
  else if(flag==='erro')setError('O pagamento não foi concluído. Tente de novo.')
  load()
 },[owner,load])
 async function act(p:Plan,a:{kind:'assinar',period:'mensal'|'anual'}|{kind:'escolher'}){
  setBusy(true);setError('');setNote('')
  try{
   if(a.kind==='escolher'){if(!window.confirm(`Escolher o plano ${p.name}? ${p.fee_per_service_cents>0?`A 369 recebe ${money(p.fee_per_service_cents)} por serviço pago online.`:''} Depois, trocas só do dia 1 ao dia 3 de cada mês.`)){setBusy(false);return}
    await choosePartnerPlan(p.tier);setNote(`Plano ${p.name} escolhido.`);load();setBusy(false)}
   else await subscribe(p.tier,a.period)
  }catch(err){setError(errorText(err,'Não foi possível concluir.'));setBusy(false)}
 }
 async function credits(n:number){setBusy(true);setError('');try{await buyCredits(n)}catch(err){setError(errorText(err,'Não foi possível abrir o pagamento.'));setBusy(false)}}
 if(!me)return <section className="space-y-2"><h2 className="text-xl font-bold">Meu plano</h2>{error?<p role="alert">{error}</p>:<p role="status">Carregando…</p>}</section>
 const until=me.source==='teste'?me.trial_ends_at:me.valid_until,left=daysLeft(until)
 return <section className="space-y-4" aria-label="Meu plano"><h2 className="text-xl font-bold">Meu plano</h2>
  {note&&<p role="status" className="rounded-xl bg-[#f4f9e8] p-3">{note}</p>}{error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-red-800">{error}</p>}
  <div className={card+' space-y-3'}>
   <p className="flex flex-wrap items-baseline gap-2"><Crown aria-hidden="true" className="h-5 w-5 text-[#6a8a27]"/><span className="text-2xl font-extrabold">{me.name}</span><span className="text-sm text-[#626274]">{sourceLabels[me.source]}{left!==null&&<> · {left===0?'termina hoje':`${left} dia(s) restante(s)`}</>}</span></p>
   {me.source==='vinculo'&&<p className="text-sm">Enquanto você estiver vinculado ao seu profissional, usa o plano dele e não paga mensalidade.</p>}
   {me.source==='teste'&&<p className="text-sm">Aproveite o período de teste. {me.audience==='parceiro'?'Escolha um plano antes do fim para continuar com os recursos.':'Depois dele, continue grátis vinculado a um profissional ou escolha um plano.'}</p>}
   {me.source==='gratis'&&me.audience==='parceiro'&&<p className="text-sm font-semibold">Seu período de teste terminou. Escolha um plano abaixo para continuar.</p>}
   <AiUsage plan={me}/>
   {me.ai_quota!==null&&<div className="flex flex-wrap items-center gap-2"><span className="text-sm font-semibold">Usos extras de IA:</span>{[1,5,10].map(n=><Button key={n} type="button" variant="outline" disabled={busy} onClick={()=>void credits(n)}>{n} por {money(n*me.credit_cents)}</Button>)}</div>}
   <p className="text-xs text-[#626274]">Coeficiente no ranking: {me.coefficient.toLocaleString('pt-BR')}{me.audience==='parceiro'&&me.fee_per_service_cents>0&&<> · taxa de {money(me.fee_per_service_cents)} por serviço pago online</>}.</p>
  </div>
  <h3 className="text-lg font-extrabold">{me.audience==='parceiro'?'Planos para parceiros':'Planos'}</h3>
  <div className="grid gap-3 md:grid-cols-2">{plans.map(p=><PlanCard key={p.tier} p={p} me={me} busy={busy} current={p.tier===me.tier&&me.source!=='teste'} onAct={a=>void act(p,a)}/>)}</div>
  <p className="text-xs text-[#626274]">Pagamentos pela conta da 369 no Mercado Pago (Pix ou cartão). O plano vale 30 dias (mensal) ou 365 dias (anual) a partir da aprovação; renovar antes do fim soma ao período.</p>
  {orders.length>0&&<details><summary className="min-h-11 cursor-pointer py-2 font-bold">Histórico de pagamentos</summary><ul className="space-y-1 text-sm">{orders.map(o=><li key={o.id}>
   {new Date(o.created_at).toLocaleDateString('pt-BR')} · {o.kind==='plano'?`Plano ${tierNames[o.tier as Tier]??o.tier} (${o.period})`:`${o.credits} uso(s) extra(s) de IA`} · {o.amount_cents>0?money(o.amount_cents):'cortesia'} · {statusLabels[o.status]??o.status}
   {o.ends_at&&o.status==='pago'&&<> · até {new Date(o.ends_at).toLocaleDateString('pt-BR')}</>}</li>)}</ul></details>}
 </section>
}

// ADMIN ----------------------------------------------------------------------------------------------------------
function PlanEditor({plan,onSaved}:{plan:Plan,onSaved:()=>void}){
 const [p,setP]=useState(plan),[month,setMonth]=useState(centsText(plan.price_month_cents)),[year,setYear]=useState(centsText(plan.price_year_cents)),[fee,setFee]=useState(centsText(plan.fee_per_service_cents))
 const [busy,setBusy]=useState(false),[msg,setMsg]=useState('')
 const set=<K extends keyof Plan>(k:K,v:Plan[K])=>setP(x=>({...x,[k]:v}))
 async function save(){
  const m=parseCents(month),y=parseCents(year),f=parseCents(fee)
  if(m===null||y===null||f===null){setMsg('Confira os valores (ex.: 10,00).');return}
  setBusy(true);setMsg('')
  try{await adminSavePlan({...p,price_month_cents:m,price_year_cents:y,fee_per_service_cents:f});setMsg('Salvo.');onSaved()}catch(err){setMsg(errorText(err,'Não foi possível salvar.'))}finally{setBusy(false)}
 }
 return <details className="rounded-[10px_22px_10px_22px] border border-[#dddee4] bg-white p-3"><summary className="min-h-11 cursor-pointer py-2 font-bold">{p.audience==='aluno'?'Aluno':'Parceiro'} · {plan.name} <span className="font-normal text-[#626274]">· {plan.price_month_cents>0?money(plan.price_month_cents)+'/mês':plan.fee_per_service_cents>0?money(plan.fee_per_service_cents)+'/serviço':'sem custo'} · {plan.ai_quota} IA · coef. {plan.coefficient}{!plan.active&&' · inativo'}</span></summary>
  <form className="mt-2 space-y-3" onSubmit={e=>{e.preventDefault();void save()}}>
   <div className="grid gap-2 sm:grid-cols-2">
    <label className="text-sm font-semibold">Nome<Input maxLength={40} value={p.name} onChange={e=>set('name',e.target.value)}/></label>
    <label className="text-sm font-semibold">Coeficiente no ranking<Input inputMode="decimal" value={String(p.coefficient)} onChange={e=>set('coefficient',Number(e.target.value.replace(',','.'))||0)}/></label>
    <label className="text-sm font-semibold">Mensal (R$)<Input inputMode="decimal" value={month} onChange={e=>setMonth(e.target.value)}/></label>
    <label className="text-sm font-semibold">Anual (R$)<Input inputMode="decimal" value={year} onChange={e=>setYear(e.target.value)}/></label>
    {p.audience==='parceiro'&&<label className="text-sm font-semibold">Taxa por serviço (R$, no split do sinal)<Input inputMode="decimal" value={fee} onChange={e=>setFee(e.target.value)}/></label>}
    {p.audience==='parceiro'&&<label className="text-sm font-semibold">Serviços fixos no ranking (vazio = reais)<Input inputMode="numeric" value={p.fixed_services??''} onChange={e=>set('fixed_services',e.target.value===''?null:Number(e.target.value.replace(/\D/g,'')))}/></label>}
    <label className="text-sm font-semibold">Usos de IA por mês<Input inputMode="numeric" value={String(p.ai_quota)} onChange={e=>set('ai_quota',Number(e.target.value.replace(/\D/g,''))||0)}/></label>
   </div>
   <label className="block text-sm font-semibold">Descrição<textarea className="mt-1 w-full rounded-md border border-[#dddee4] p-2" maxLength={500} rows={2} value={p.description} onChange={e=>set('description',e.target.value)}/></label>
   <fieldset><legend className="text-sm font-semibold">Recursos liberados</legend><div className="mt-1 flex flex-wrap gap-3">{FEATURES.map(f=><label key={f} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={p.features.includes(f)} onChange={e=>set('features',e.target.checked?[...p.features,f]:p.features.filter(x=>x!==f))}/>{featureLabels[f]}</label>)}</div></fieldset>
   {p.tier!=='gratis'&&<label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={p.active} onChange={e=>set('active',e.target.checked)}/>Plano à venda</label>}
   <div className="flex items-center gap-3"><Button type="submit" disabled={busy}>Salvar plano</Button>{msg&&<span role="status" className="text-sm">{msg}</span>}</div>
  </form></details>
}

export function AdminPlans({owner}:{owner:string}){
 const [plans,setPlans]=useState<Plan[]>([]),[s,setS]=useState<PlanSettings|null>(null),[orders,setOrders]=useState<AdminOrder[]>([]),[error,setError]=useState('')
 const [days,setDays]=useState(''),[credit,setCredit]=useState(''),[ta,setTa]=useState<Tier>('basico'),[tp,setTp]=useState<Tier>('pro'),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false)
 const [email,setEmail]=useState(''),[gKind,setGKind]=useState<'plano'|'creditos'>('plano'),[gTier,setGTier]=useState<Tier>('pro'),[gDays,setGDays]=useState('30'),[gCredits,setGCredits]=useState('10'),[gMsg,setGMsg]=useState('')
 const load=useCallback(()=>{
  Promise.all([listPlans(),adminPlanSettings(),adminListOrders()]).then(([p,st,o])=>{setPlans(p);setS(st);setOrders(o);setDays(String(st.trial_days));setCredit(centsText(st.credit_cents));setTa(st.trial_tier_aluno);setTp(st.trial_tier_parceiro)})
   .catch(err=>setError(errorText(err,'Não foi possível carregar.')))
 },[])
 useEffect(load,[owner,load])
 async function saveSettings(){
  const c=parseCents(credit),d=Number(days)
  if(c===null||!Number.isInteger(d)){setMsg('Confira os valores.');return}
  setBusy(true);setMsg('');try{await adminSetPlanSettings({trial_days:d,trial_tier_aluno:ta,trial_tier_parceiro:tp,credit_cents:c});setMsg('Salvo.');load()}catch(err){setMsg(errorText(err,'Não foi possível salvar.'))}finally{setBusy(false)}
 }
 async function grant(){
  setBusy(true);setGMsg('')
  try{const name=await adminGrant(email.trim(),gKind==='plano'?{tier:gTier,days:Number(gDays)}:{credits:Number(gCredits)});setGMsg(`Concedido para ${name||email}.`);load()}catch(err){setGMsg(errorText(err,'Não foi possível conceder.'))}finally{setBusy(false)}
 }
 const field='mt-1 block min-h-11 w-full rounded-md border border-[#dddee4] bg-white px-2'
 return <section className="space-y-4" aria-label="Planos e cotas"><h2 className="text-xl font-bold">Planos e cotas</h2>
  {error&&<p role="alert">{error}</p>}
  {s&&<p className="text-sm text-[#626274]">{s.subscribers} assinante(s) com plano pago em vigor · {s.partners_chosen} parceiro(s) com plano escolhido · {money(s.revenue_30d_cents)} recebidos nos últimos 30 dias.</p>}
  <form className={card+' space-y-3'} onSubmit={e=>{e.preventDefault();void saveSettings()}}><h3 className="font-extrabold">Período de teste e usos extras</h3>
   <div className="grid gap-2 sm:grid-cols-4">
    <label className="text-sm font-semibold">Dias de teste<Input inputMode="numeric" value={days} onChange={e=>setDays(e.target.value.replace(/\D/g,''))}/></label>
    <label className="text-sm font-semibold">Plano no teste (aluno)<select className={field} value={ta} onChange={e=>setTa(e.target.value as Tier)}>{tierOptions.map(t=><option key={t} value={t}>{tierNames[t]}</option>)}</select></label>
    <label className="text-sm font-semibold">Plano no teste (parceiro)<select className={field} value={tp} onChange={e=>setTp(e.target.value as Tier)}>{tierOptions.map(t=><option key={t} value={t}>{tierNames[t]}</option>)}</select></label>
    <label className="text-sm font-semibold">Uso extra de IA (R$)<Input inputMode="decimal" value={credit} onChange={e=>setCredit(e.target.value)}/></label>
   </div><div className="flex items-center gap-3"><Button type="submit" disabled={busy}>Salvar</Button>{msg&&<span role="status" className="text-sm">{msg}</span>}</div></form>
  <div className="space-y-2"><h3 className="font-extrabold">Planos</h3>{plans.map(p=><PlanEditor key={p.audience+p.tier+p.price_month_cents+p.ai_quota+p.features.join()} plan={p} onSaved={load}/>)}</div>
  <form className={card+' space-y-3'} onSubmit={e=>{e.preventDefault();void grant()}}><h3 className="font-extrabold">Cortesia</h3><p className="text-sm">Dê um plano por alguns dias ou usos extras de IA a uma conta (testes, parcerias, compensações).</p>
   <div className="grid gap-2 sm:grid-cols-4">
    <label className="text-sm font-semibold sm:col-span-2">E-mail da conta<Input type="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label>
    <label className="text-sm font-semibold">O que dar<select className={field} value={gKind} onChange={e=>setGKind(e.target.value as 'plano'|'creditos')}><option value="plano">Plano</option><option value="creditos">Usos de IA</option></select></label>
    {gKind==='plano'?<><label className="text-sm font-semibold">Plano<select className={field} value={gTier} onChange={e=>setGTier(e.target.value as Tier)}>{(['basico','pro','premium','pro_parceiro'] as Tier[]).map(t=><option key={t} value={t}>{tierNames[t]}</option>)}</select></label>
     <label className="text-sm font-semibold">Dias<Input inputMode="numeric" value={gDays} onChange={e=>setGDays(e.target.value.replace(/\D/g,''))}/></label></>
     :<label className="text-sm font-semibold">Quantidade<Input inputMode="numeric" value={gCredits} onChange={e=>setGCredits(e.target.value.replace(/\D/g,''))}/></label>}
   </div><div className="flex items-center gap-3"><Button type="submit" disabled={busy}>Conceder</Button>{gMsg&&<span role="status" className="text-sm">{gMsg}</span>}</div></form>
  {orders.length>0&&<div className={card}><h3 className="font-extrabold">Últimos pedidos</h3><ul className="mt-2 space-y-1 text-sm">{orders.map(o=><li key={o.id}>{new Date(o.created_at).toLocaleDateString('pt-BR')} · {o.user_name||'Conta'} · {o.kind==='plano'?`Plano ${tierNames[o.tier as Tier]??o.tier} (${o.period})`:`${o.credits} uso(s) de IA`} · {o.amount_cents>0?money(o.amount_cents):'cortesia'} · {statusLabels[o.status]??o.status}</li>)}</ul></div>}
 </section>
}
