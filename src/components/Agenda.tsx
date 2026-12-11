import React,{useCallback,useEffect,useMemo,useState} from 'react'
import {CalendarCheck,CalendarDays,ChevronLeft,ChevronRight,Clock,Settings2,Tag} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {confirmMpReturn,takeMpReturn,adminPaymentSettings,adminSetPaymentFee,connectPayments,disconnectPayments,myPaymentAccount,myPaymentOptions,myPaymentStatement,payBooking,payClass,payDeposit,providerLabels,takeReturnFlag,type PaymentAccount,type PaymentOption,type StatementRow} from '@/lib/supabase/payments'
import {Input} from '@/components/ui/input'
import {ALL_HOURS,addDays,bookAppointment,bookableServices,bookableSlots,busyHours,cancelMyAppointment,dayLabel,depositOf,hourLabel,lateCancel,listMyServices,modeLabels,money,myAgendaSettings,
 myAppointments,parseMoney,proAgendaDays,proAppointments,proBook,proSetAppointment,saveAgendaDay,saveAgendaSettings,saveService,spDay,spToday,statusLabels,timeLabel,
 type AgendaDay,type AgendaSettings,type BookableService,type MyAppointment,type ProAppointment,type ProService,type ServiceMode} from '@/lib/supabase/agenda'

const errorText=(err:unknown,fallback:string)=>err instanceof Error&&err.message?err.message:fallback
const card='rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4'
const field='mt-1 block w-full rounded-md border p-2 text-sm'
const statusColor:Record<string,string>={aguardando_sinal:'bg-amber-100 text-amber-900',confirmado:'bg-[#eef6dc] text-[#4d6b14]',cancelado:'bg-[#f7f6f2] text-[#626274]',concluido:'bg-sky-50 text-sky-800',faltou:'bg-red-100 text-[#b42318]'}
const Badge=({status}:{status:string})=><span className={'rounded-full px-2 py-0.5 text-xs font-bold '+(statusColor[status]||'')}>{statusLabels[status as keyof typeof statusLabels]||status}</span>
const DURATIONS=[15,30,45,60,75,90,120,150,180,240]
const centsText=(c:number)=>(c/100).toFixed(2).replace('.',',')

type Student={student_id:string,participant_name:string|null,state:string}

// ---------- PARCEIRO ----------
function Services({onChanged}:{onChanged:()=>void}){
 const [list,setList]=useState<ProService[]>([]),[edit,setEdit]=useState<null|{service_id:string|null,name:string,description:string,duration_min:number,price:string,deposit_percent:string,mode:ServiceMode,active:boolean}>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 const load=useCallback(()=>{listMyServices().then(setList).catch(err=>setError(errorText(err,'Não foi possível carregar.')))},[])
 useEffect(()=>{load()},[load])
 const price=edit?parseMoney(edit.price):null,pct=edit?Number(edit.deposit_percent):0
 async function save(){if(!edit)return;if(price===null||!Number.isInteger(pct)||pct<0||pct>100){setError('Confira o valor (ex.: 150,00) e o sinal (0 a 100%).');return}
  setBusy(true);setError('');try{await saveService({...edit,price_cents:price,deposit_percent:pct});setEdit(null);load();onChanged()}catch(err){setError(errorText(err,'Não foi possível salvar.'))}finally{setBusy(false)}}
 return <div className="space-y-3">
  <p className="text-sm text-[#626274]">Cadastre o que você oferece. O aluno escolhe o serviço e vê só os horários em que ele cabe inteiro. O sinal é a parte do valor paga adiantado para garantir o horário.</p>
  {!edit&&<Button type="button" onClick={()=>setEdit({service_id:null,name:'',description:'',duration_min:60,price:'',deposit_percent:'0',mode:'presencial',active:true})}>Novo serviço</Button>}
  {edit&&<form className={card+' space-y-3 border-[#a5ce41]'} onSubmit={e=>{e.preventDefault();void save()}}>
   <h3 className="font-extrabold">{edit.service_id?'Editar serviço':'Novo serviço'}</h3>
   <label className="block text-sm font-semibold">Nome (ex.: Aula individual, Consulta nutricional, Sessão de fisioterapia)<Input maxLength={80} value={edit.name} onChange={e=>setEdit({...edit,name:e.target.value})}/></label>
   <label className="block text-sm font-semibold">Descrição (opcional)<textarea className={field} rows={2} maxLength={300} value={edit.description} onChange={e=>setEdit({...edit,description:e.target.value})}/></label>
   <div className="grid grid-cols-2 gap-3">
    <label className="block text-sm font-semibold">Duração<select className={field} value={edit.duration_min} onChange={e=>setEdit({...edit,duration_min:Number(e.target.value)})}>{DURATIONS.map(d=><option key={d} value={d}>{d<60?`${d} min`:`${Math.floor(d/60)}h${d%60?String(d%60).padStart(2,'0'):''}`}</option>)}</select></label>
    <label className="block text-sm font-semibold">Atendimento<select className={field} value={edit.mode} onChange={e=>setEdit({...edit,mode:e.target.value as ServiceMode})}>{Object.entries(modeLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    <label className="block text-sm font-semibold">Valor (R$)<Input inputMode="decimal" maxLength={14} placeholder="150,00" value={edit.price} onChange={e=>setEdit({...edit,price:e.target.value})}/></label>
    <label className="block text-sm font-semibold">Sinal adiantado (% do valor; mínimo R$ 1)<Input inputMode="numeric" maxLength={3} value={edit.deposit_percent} onChange={e=>setEdit({...edit,deposit_percent:e.target.value.replace(/\D/g,'')})}/></label>
   </div>
   {price!==null&&<p className="rounded-md bg-[#f4f9e8] p-2 text-sm">Valor {money(price)} · sinal {pct||0}% = <b>{money(depositOf(price,pct||0))}</b>{pct>0?' (o horário fica "aguardando sinal" até você confirmar que recebeu)':' (sem sinal: o agendamento já entra confirmado)'}</p>}
   {edit.service_id&&<label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={edit.active} onChange={e=>setEdit({...edit,active:e.target.checked})}/>Ativo (aparece para agendamento)</label>}
   {error&&<p role="alert">{error}</p>}
   <div className="flex gap-2"><Button type="submit" disabled={busy}>Salvar serviço</Button><Button type="button" variant="outline" onClick={()=>{setEdit(null);setError('')}}>Cancelar</Button></div>
  </form>}
  {!edit&&error&&<p role="alert">{error}</p>}
  {list.length===0?<p className={card+' text-sm'}>Nenhum serviço ainda. Sem serviço ativo, os alunos não conseguem agendar.</p>:<ul className="space-y-2">{list.map(s=><li key={s.service_id} className={card+' flex flex-wrap items-center justify-between gap-2'+(s.active?'':' opacity-60')}>
   <div><p className="font-bold">{s.name}{!s.active&&' (inativo)'}</p><p className="text-sm text-[#626274]">{s.duration_min} min · {modeLabels[s.mode]} · {money(s.price_cents)}{s.deposit_percent>0&&depositOf(s.price_cents,s.deposit_percent)>100?` · sinal ${s.deposit_percent}% (${money(depositOf(s.price_cents,s.deposit_percent))})`:s.price_cents>=100?' · adiantamento mínimo R$ 1':' · sem sinal'}</p></div>
   <Button type="button" variant="outline" onClick={()=>setEdit({service_id:s.service_id,name:s.name,description:s.description??'',duration_min:s.duration_min,price:centsText(s.price_cents),deposit_percent:String(s.deposit_percent),mode:s.mode,active:s.active})}>Editar</Button></li>)}</ul>}
 </div>
}

function OnlinePayments({flag}:{flag:string|null}){
 const [acc,setAcc]=useState<PaymentAccount|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const load=useCallback(()=>{myPaymentAccount().then(setAcc).catch(()=>setAcc(null))},[])
 useEffect(()=>{load()},[load])
 const on=acc?.status==='conectado'
 async function connect(){setBusy(true);setError('');try{await connectPayments()}catch(err){setError(errorText(err,'Não foi possível iniciar a conexão.'));setBusy(false)}}
 async function disconnect(){if(!window.confirm('Desconectar? Os alunos voltam a combinar o sinal com você por fora.'))return;setBusy(true);try{await disconnectPayments();load()}catch(err){setError(errorText(err,'Não foi possível desconectar.'))}finally{setBusy(false)}}
 return <section className={card+' space-y-2'+(on?' border-[#a5ce41]':'')} aria-label="Receber online">
  <h3 className="font-extrabold">Receber online (sinal ou aula inteira)</h3>
  {flag==='ok'&&<p role="status" className="rounded-md bg-[#f4f9e8] p-2 text-sm font-semibold">Conta conectada! Agora o aluno paga o sinal pelo app e o horário confirma sozinho.</p>}
  {flag==='erro'&&<p role="alert" className="rounded-md bg-amber-50 p-2 text-sm">A conexão não foi concluída. Tente de novo.</p>}
  {on?<><p className="text-sm">✓ Conectado ao <b>{providerLabels[acc!.provider||'']||acc!.provider}</b>. O aluno paga o sinal ou a aula inteira por Pix ou cartão e o dinheiro cai <b>direto na sua conta</b>, já sem a taxa por serviço do seu plano (cobrada uma vez por aula). O agendamento confirma sozinho quando o pagamento é aprovado. Veja tudo no extrato abaixo.</p>
    <Button type="button" variant="outline" disabled={busy} onClick={()=>void disconnect()}>Desconectar</Button></>
   :<><p className="text-sm">Conecte sua conta do <b>Mercado Pago</b> para o aluno pagar o sinal ou a aula inteira pelo app (Pix ou cartão). O dinheiro cai direto na sua conta, já sem a taxa da 369, e o horário confirma sozinho. Sem conectar, continua como hoje: o sinal é combinado por fora e você confirma à mão.</p>
    <Button type="button" disabled={busy} onClick={()=>void connect()}>{busy?'Abrindo…':'Conectar Mercado Pago'}</Button></>}
  {error&&<p role="alert" className="text-sm">{error}</p>}
 </section>
}

const monthIso=(back:number)=>{const d=new Date();const m=new Date(d.getFullYear(),d.getMonth()-back,1);return `${m.getFullYear()}-${String(m.getMonth()+1).padStart(2,'0')}-01`}
const monthName=(iso:string)=>{const [y,m]=iso.split('-');return `${['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'][Number(m)-1]}/${y}`}
// Extrato do parceiro: o que o aluno pagou, a taxa da 369 e o que caiu na conta.
export function Statement(){
 const months=[0,1,2,3,4,5].map(monthIso)
 const [month,setMonth]=useState(months[0]),[rows,setRows]=useState<StatementRow[]|null>(null),[error,setError]=useState('')
 useEffect(()=>{let live=true;setRows(null);setError('');myPaymentStatement(month).then(r=>{if(live)setRows(r)}).catch(err=>{if(live){setRows([]);setError(errorText(err,'Não foi possível carregar o extrato.'))}});return()=>{live=false}},[month])
 const ok=(rows||[]).filter(r=>r.status==='pago'),sum=(k:'amount_cents'|'fee_cents'|'net_cents')=>ok.reduce((t,r)=>t+r[k],0)
 return <section className={card+' space-y-2'} aria-label="Extrato">
  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-extrabold">Extrato dos pagamentos online</h3>
   <select aria-label="Mês do extrato" className="rounded-md border p-1 text-sm" value={month} onChange={e=>setMonth(e.target.value)}>{months.map(m=><option key={m} value={m}>{monthName(m)}</option>)}</select></div>
  {error&&<p role="alert" className="text-sm">{error}</p>}
  {!rows&&!error&&<p role="status">Carregando…</p>}
  {rows&&<><dl className="grid grid-cols-3 gap-2 text-sm">
    <div className="rounded-lg bg-slate-50 p-2"><dt className="text-[#626274]">Alunos pagaram</dt><dd className="font-bold">{money(sum('amount_cents'))}</dd></div>
    <div className="rounded-lg bg-slate-50 p-2"><dt className="text-[#626274]">Taxa 369</dt><dd className="font-bold">− {money(sum('fee_cents'))}</dd></div>
    <div className="rounded-lg bg-[#f4f9e8] p-2"><dt className="text-[#626274]">Você recebeu</dt><dd className="font-extrabold">{money(sum('net_cents'))}</dd></div></dl>
   {rows.length?<div className="overflow-x-auto"><table className="w-full min-w-[520px] text-sm"><thead><tr className="text-left text-[#626274]"><th className="py-1">Data</th><th>Aluno</th><th>Serviço</th><th>Pago</th><th>Taxa 369</th><th>Líquido</th></tr></thead>
    <tbody>{rows.map(r=><tr key={r.payment_id} className={'border-t'+(r.status!=='pago'?' line-through opacity-60':'')}><td className="py-1">{new Date(r.paid_at).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit'})}</td>
     <td>{r.student_name}</td><td>{r.service_name} · {r.kind==='aula'?'aula':'sinal'}{r.status==='estornado'&&' (estornado)'}</td><td>{money(r.amount_cents)}</td><td>− {money(r.fee_cents)}</td><td className="font-bold">{money(r.net_cents)}</td></tr>)}</tbody></table></div>
    :<p className="text-sm">Nenhum pagamento online neste mês.</p>}
   <p className="text-xs text-[#626274]">A tarifa do Mercado Pago (Pix ou cartão) é descontada por ele e aparece na sua conta do Mercado Pago.</p></>}
 </section>
}

function Rules(){
 const [s,setS]=useState<AgendaSettings|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[note,setNote]=useState('')
 useEffect(()=>{myAgendaSettings().then(setS).catch(err=>setError(errorText(err,'Não foi possível carregar.')))},[])
 if(!s)return error?<p role="alert">{error}</p>:<p role="status">Carregando…</p>
 async function save(){setBusy(true);setError('');setNote('');try{await saveAgendaSettings(s!);setNote('Regras salvas.')}catch(err){setError(errorText(err,'Não foi possível salvar.'))}finally{setBusy(false)}}
 return <form className={card+' space-y-3'} onSubmit={e=>{e.preventDefault();void save()}}>
  <fieldset><legend className="text-sm font-semibold">Quem pode agendar</legend>
   <label className="mt-1 flex min-h-11 items-center gap-2 text-sm"><input type="radio" className="h-5 w-5" checked={s.public_booking} onChange={()=>setS({...s,public_booking:true})}/>Qualquer aluno da 369 (pela sua vitrine)</label>
   <label className="flex min-h-11 items-center gap-2 text-sm"><input type="radio" className="h-5 w-5" checked={!s.public_booking} onChange={()=>setS({...s,public_booking:false})}/>Só os meus alunos (vínculo ativo)</label></fieldset>
  <div className="grid grid-cols-2 gap-3">
   <label className="block text-sm font-semibold">Antecedência mínima (horas)<Input inputMode="numeric" maxLength={3} value={s.min_notice_hours} onChange={e=>setS({...s,min_notice_hours:Number(e.target.value.replace(/\D/g,'')||0)})}/></label>
   <label className="block text-sm font-semibold">Cancelar sem perder o sinal até (horas antes)<Input inputMode="numeric" maxLength={3} value={s.cancel_hours} onChange={e=>setS({...s,cancel_hours:Number(e.target.value.replace(/\D/g,'')||0)})}/></label></div>
  <label className="block text-sm font-semibold">Como pagar o sinal por fora (só se o pagamento pelo app estiver fora do ar)<textarea className={field} rows={2} maxLength={400} placeholder="ex.: PIX para a chave seu@email.com e envie o comprovante pelo chat." value={s.payment_info??''} onChange={e=>setS({...s,payment_info:e.target.value})}/></label>
  <div className="space-y-1 rounded-md bg-[#f7f6f2] p-3 text-xs text-[#33325a]"><p className="font-bold">Reserva e tarifa da 369</p>
   <p>O <b>sinal (adiantamento) é você quem define</b> em cada serviço, em % do valor. O mínimo é <b>R$ 1</b>: com 0% (ou um sinal menor que R$ 1), o aluno paga só a reserva de R$ 1 por Pix ou cartão no app para garantir o horário.</p>
   <p>Esse R$ 1 vai para a 369 e <b>faz parte do preço</b> da aula (aula de R$ 100 = R$ 1 para a 369 + R$ 99 para você). Ele já é a primeira parte da sua tarifa por serviço.</p>
   <p>Quando você marca a aula como <b>concluída</b>, o que faltar da tarifa do seu plano sai da sua <b>Carteira</b>: Básico (R$ 1) nada mais; Pro (R$ 2) mais R$ 1; Premium (R$ 3) mais R$ 2. No <b>Pro Parceiro</b> não há reserva nem tarifa.</p>
   <p>O aluno paga o sinal <b>pelo app</b> (Pix ou cartão) e o horário confirma sozinho. Com Mercado Pago conectado, o dinheiro cai direto na sua conta. Sem Mercado Pago, a 369 recebe e coloca o sinal (menos o R$ 1) na sua <b>Carteira</b>, de onde você saca por Pix.</p>
   <p>Cancelamentos: se você cancelar, tudo o que o aluno pagou volta para a carteira dele. Se o aluno cancelar dentro do seu prazo, o sinal volta para ele (menos o R$ 1); fora do prazo, o sinal fica com você.</p>
   <p>O aluno que paga a aula pelo app ganha <b>+1 ponto</b> no ranking quando ela é concluída. O seu cashback do ranking também cai na Carteira.</p></div>
  {error&&<p role="alert">{error}</p>}{note&&<p role="status">{note}</p>}
  <Button type="submit" disabled={busy}>Salvar regras</Button>
 </form>
}

function AppointmentCard({a,onChanged}:{a:ProAppointment,onChanged:()=>void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),past=new Date(a.starts_at).getTime()<=Date.now()
 async function set(status:'confirmado'|'cancelado'|'concluido'|'faltou'){let reason='';if(status==='cancelado'){const r=window.prompt('Motivo do cancelamento (o aluno recebe):','');if(r===null)return;reason=r}
  setBusy(true);setError('');try{await proSetAppointment(a.appointment_id,status,reason);onChanged()}catch(err){setError(errorText(err,'Não foi possível alterar.'))}finally{setBusy(false)}}
 return <li className={card+' space-y-1 p-3'+(a.status==='cancelado'?' opacity-60':'')}>
  <p className="flex flex-wrap items-center gap-2"><b>{timeLabel(a.starts_at)}–{timeLabel(a.ends_at)}</b><span>{a.student_name}</span><Badge status={a.status}/></p>
  <p className="text-sm text-[#626274]">{a.service_name} · {modeLabels[a.mode]} · {money(a.price_cents)}{a.deposit_cents>0&&` · sinal ${money(a.deposit_cents)}`}{a.origin==='isis'&&' · agendado pela Ísis'}{a.origin==='profissional'&&' · agendado por você'}</p>
  {(a.paid_cents??0)>0&&<p className="text-sm font-semibold text-[#4d6b14]">✓ Pago pelo app: {money(a.paid_cents!)}{a.booking_paid&&' (inclui a reserva)'}</p>}
  {a.status==='aguardando_sinal'&&(a.booking_fee_cents??0)>0&&!a.booking_paid&&<p className="text-xs text-[#626274]">Aguardando o aluno pagar pelo app (o sinal cai na sua Carteira). Se ele pagar direto a você, confirme abaixo.</p>}
  {a.note&&<p className="text-sm">“{a.note}”</p>}{a.cancel_reason&&<p className="text-sm">Motivo: {a.cancel_reason}</p>}
  {error&&<p role="alert" className="text-sm">{error}</p>}
  <div className="flex flex-wrap gap-2">
   {a.status==='aguardando_sinal'&&<Button type="button" disabled={busy} onClick={()=>void set('confirmado')}>Recebi o sinal — confirmar</Button>}
   {a.status==='confirmado'&&past&&<><Button type="button" variant="outline" disabled={busy} onClick={()=>void set('concluido')}>Concluído</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>void set('faltou')}>Faltou</Button></>}
   {(a.status==='aguardando_sinal'||a.status==='confirmado')&&!past&&<Button type="button" variant="outline" disabled={busy} onClick={()=>void set('cancelado')}>Cancelar</Button>}
  </div>
 </li>
}

function BookStudent({day,students,services,busy:taken,onDone}:{day:string,students:Student[],services:ProService[],busy:Set<number>,onDone:()=>void}){
 const active=services.filter(s=>s.active),[f,setF]=useState({student:students[0]?.student_id??'',service:active[0]?.service_id??'',hour:9,note:''}),[busy,setBusy]=useState(false),[error,setError]=useState('')
 if(!students.length)return <p className="text-sm text-[#626274]">Para agendar um aluno aqui, ele precisa ter vínculo ativo com você.</p>
 if(!active.length)return <p className="text-sm text-[#626274]">Cadastre um serviço na aba “Serviços” para agendar.</p>
 async function book(){setBusy(true);setError('');try{await proBook({...f,day});onDone()}catch(err){setError(errorText(err,'Não foi possível agendar.'))}finally{setBusy(false)}}
 return <form className="space-y-2 rounded-md bg-[#f7f6f2] p-3" onSubmit={e=>{e.preventDefault();void book()}}>
  <h4 className="font-bold">Agendar um aluno neste dia</h4>
  <div className="grid gap-2 sm:grid-cols-3">
   <label className="block text-sm font-semibold">Aluno<select className={field} value={f.student} onChange={e=>setF({...f,student:e.target.value})}>{students.map(s=><option key={s.student_id} value={s.student_id}>{s.participant_name||'Aluno'}</option>)}</select></label>
   <label className="block text-sm font-semibold">Serviço<select className={field} value={f.service} onChange={e=>setF({...f,service:e.target.value})}>{active.map(s=><option key={s.service_id} value={s.service_id}>{s.name} ({s.duration_min} min)</option>)}</select></label>
   <label className="block text-sm font-semibold">Horário<select className={field} value={f.hour} onChange={e=>setF({...f,hour:Number(e.target.value)})}>{ALL_HOURS.map(h=><option key={h} value={h} disabled={taken.has(h)}>{hourLabel(h)}{taken.has(h)?' (ocupado)':''}</option>)}</select></label></div>
  <label className="block text-sm font-semibold">Observação (opcional)<Input maxLength={300} value={f.note} onChange={e=>setF({...f,note:e.target.value})}/></label>
  {error&&<p role="alert" className="text-sm">{error}</p>}
  <Button type="submit" disabled={busy}>Agendar</Button><p className="text-xs text-[#626274]">Você pode agendar seus alunos em qualquer horário livre, mesmo fora dos horários liberados ao público. O aluno recebe um aviso.</p>
 </form>
}

function DayPlanner({students}:{students:Student[]}){
 const today=spToday(),[start,setStart]=useState(today),[day,setDay]=useState(today)
 const [days,setDays]=useState<AgendaDay[]>([]),[apps,setApps]=useState<ProAppointment[]>([]),[services,setServices]=useState<ProService[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[note,setNote]=useState('')
 const [draft,setDraft]=useState<Set<number>|null>(null)
 const load=useCallback(()=>{const to=addDays(start,13);Promise.all([proAgendaDays(start,to),proAppointments(start,to),listMyServices()]).then(([d,a,s])=>{setDays(d);setApps(a);setServices(s);setError('')}).catch(err=>setError(errorText(err,'Não foi possível carregar a agenda.')))},[start])
 useEffect(()=>{load()},[load])
 useEffect(()=>{setDraft(null);setNote('')},[day])
 const strip=useMemo(()=>Array.from({length:14},(_,i)=>addDays(start,i)),[start])
 const current=days.find(d=>d.day===day),dayApps=apps.filter(a=>spDay(a.starts_at)===day),taken=busyHours(dayApps,day)
 const free=draft??new Set(current?.available_hours??[]),released=!!current?.released
 const nowHour=day===today?Number(new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',hourCycle:'h23'}).format(new Date())):-1
 async function persist(hours:number[],rel:boolean,msg:string){setBusy(true);setError('');setNote('');try{await saveAgendaDay(day,hours,rel);setDraft(null);setNote(msg);load()}catch(err){setError(errorText(err,'Não foi possível salvar.'))}finally{setBusy(false)}}
 const toggle=(h:number)=>{const n=new Set(free);if(n.has(h))n.delete(h);else n.add(h);setDraft(n)}
 return <div className="space-y-3">
  <div className="flex items-center gap-2"><Button type="button" variant="outline" aria-label="Semanas anteriores" disabled={start<=today} onClick={()=>{const s=addDays(start,-14)<today?today:addDays(start,-14);setStart(s);setDay(s)}}><ChevronLeft className="h-4 w-4"/></Button>
   <div className="flex flex-1 gap-1 overflow-x-auto pb-1">{strip.map(d=>{const info=days.find(x=>x.day===d),n=apps.filter(a=>spDay(a.starts_at)===d&&a.status!=='cancelado').length
    return <button key={d} type="button" aria-pressed={d===day} onClick={()=>setDay(d)} className={'min-w-16 shrink-0 rounded-[8px_16px_8px_16px] border px-2 py-2 text-center text-xs '+(d===day?'border-[#33325a] bg-[#33325a] !text-white':info?.released?'border-[#a5ce41] bg-[#f4f9e8]':'border-[#dddee4] bg-white')}>
     <span className="block font-bold capitalize">{dayLabel(d)}</span><span className="block">{info?.released?'Liberado':'—'}</span>{n>0&&<span className="block font-bold">{n} agend.</span>}</button>})}</div>
   <Button type="button" variant="outline" aria-label="Próximas semanas" onClick={()=>{const s=addDays(start,14);setStart(s);setDay(s)}}><ChevronRight className="h-4 w-4"/></Button></div>
  <section className={card+' space-y-3'}>
   <h3 className="flex flex-wrap items-center gap-2 text-lg font-extrabold capitalize"><CalendarDays aria-hidden="true" className="h-5 w-5"/>{dayLabel(day)}<span className="text-sm font-normal normal-case text-[#626274]">{released?`liberado · ${free.size} horário(s) livre(s)`:'não liberado para agendamento'}</span></h3>
   {!released&&!draft&&<div className="space-y-2"><Button type="button" disabled={busy||day<today} onClick={()=>void persist(ALL_HOURS,true,'Dia liberado das 00:00 às 23:00. Agora toque nos horários que quer bloquear e clique em "Atualizar dia".')}>Liberar dia (00:00 às 23:00)</Button>
    <p className="text-xs text-[#626274]">Libera todos os horários do dia. Depois você bloqueia os que não quer atender.</p></div>}
   {(released||draft)&&<>
    <p className="text-sm">Toque para <b>bloquear</b> ou <b>liberar</b> cada horário. Depois clique em <b>Atualizar dia</b>.</p>
    <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">{ALL_HOURS.map(h=>{const busyH=taken.has(h),on=free.has(h),pastH=h<=nowHour
     return <button key={h} type="button" disabled={busy||busyH||pastH} aria-pressed={on} onClick={()=>toggle(h)} className={'min-h-11 rounded-md border text-sm font-semibold '+(busyH?'border-[#33325a] bg-[#33325a] !text-white':on?'border-[#a5ce41] bg-[#eef6dc] text-[#33325a]':'border-dashed border-[#b0b0bb] bg-[#f7f6f2] text-[#9a9aa8] line-through')+(pastH?' opacity-40':'')}>
      {hourLabel(h)}<span className="block text-[10px] font-normal no-underline">{busyH?'agendado':on?'livre':'bloqueado'}</span></button>})}</div>
    <div className="flex flex-wrap gap-2"><Button type="button" disabled={busy||!draft} onClick={()=>void persist([...free].sort((a,b)=>a-b),true,'Dia atualizado. Os horários livres já aparecem para agendamento.')}>Atualizar dia</Button>
     {draft&&<Button type="button" variant="outline" disabled={busy} onClick={()=>setDraft(null)}>Desfazer</Button>}
     <Button type="button" variant="outline" disabled={busy} onClick={()=>setDraft(new Set())}>Bloquear todos</Button>
     {released&&<Button type="button" variant="outline" disabled={busy} onClick={()=>{if(window.confirm('Retirar este dia da agenda? Os agendamentos já feitos continuam.'))void persist(current?.available_hours??[],false,'Dia retirado da agenda.')}}>Retirar dia da agenda</Button>}</div>
   </>}
   {error&&<p role="alert">{error}</p>}{note&&<p role="status">{note}</p>}
   <h4 className="font-bold">Agendamentos do dia</h4>
   {dayApps.length?<ul className="space-y-2">{dayApps.map(a=><AppointmentCard key={a.appointment_id} a={a} onChanged={load}/>)}</ul>:<p className="text-sm text-[#626274]">Nenhum agendamento neste dia.</p>}
   {day>=today&&<BookStudent key={day+services.length+students.length} day={day} students={students} services={services} busy={taken} onDone={load}/>}
  </section>
 </div>
}

function Upcoming(){
 const today=spToday(),[apps,setApps]=useState<ProAppointment[]|null>(null)
 useEffect(()=>{proAppointments(today,addDays(today,30)).then(setApps).catch(()=>setApps([]))},[today])
 const open=(apps||[]).filter(a=>a.status==='aguardando_sinal'||a.status==='confirmado').filter(a=>new Date(a.ends_at).getTime()>Date.now())
 if(!apps)return null
 return <section className={card+' space-y-2'} aria-label="Próximos atendimentos"><h3 className="flex items-center gap-2 font-extrabold"><CalendarCheck aria-hidden="true" className="h-5 w-5"/>Próximos atendimentos</h3>
  {open.length?<ul className="space-y-1 text-sm">{open.slice(0,8).map(a=><li key={a.appointment_id} className="flex flex-wrap items-center gap-2"><b className="capitalize">{dayLabel(spDay(a.starts_at))} {timeLabel(a.starts_at)}</b>{a.student_name} · {a.service_name}<Badge status={a.status}/></li>)}</ul>
   :<p className="text-sm text-[#626274]">Nenhum atendimento marcado nos próximos 30 dias.</p>}
  {open.some(a=>a.status==='aguardando_sinal')&&<p className="text-sm font-semibold text-amber-800">Há agendamentos aguardando o sinal: confirme quando receber.</p>}</section>
}

export default function ProAgenda({owner,students}:{owner:string,students:Student[]}){
 const [flag]=useState(()=>takeReturnFlag('mp'))
 const [tab,setTab]=useState<'agenda'|'servicos'|'regras'>(flag?'regras':'agenda'),[v,setV]=useState(0)
 const tabs=[['agenda','Agenda',CalendarDays],['servicos','Serviços e valores',Tag],['regras','Regras',Settings2]] as const
 return <section className="space-y-4" aria-label="Minha agenda" key={owner}>
  <h2 className="text-xl font-bold">Minha agenda</h2>
  <Upcoming key={'up'+v}/>
  <div className="flex flex-wrap gap-2" role="tablist">{tabs.map(([id,label,Icon])=><Button key={id} type="button" role="tab" aria-selected={tab===id} variant={tab===id?'default':'outline'} onClick={()=>setTab(id)}><Icon aria-hidden="true" className="mr-1 h-4 w-4"/>{label}</Button>)}</div>
  {tab==='agenda'?<DayPlanner key={'dp'+v} students={students.filter(s=>s.state==='active')}/>:tab==='servicos'?<Services onChanged={()=>setV(n=>n+1)}/>:<div className="space-y-3"><OnlinePayments flag={flag}/><Statement/><Rules/></div>}
  <p className="text-xs text-[#626274]">Dica: peça à Ísis, por exemplo, “agenda a Célia quinta às 7h na aula individual” ou “libera sábado das 8h às 12h”.</p>
 </section>
}

// ---------- ALUNO ----------
// Na vitrine do profissional: escolher serviço, dia e horário.
export function BookingPicker({professionalId,professionalName,onBooked}:{professionalId:string,professionalName:string,onBooked?:()=>void}){
 const today=spToday(),[services,setServices]=useState<BookableService[]|null>(null),[svc,setSvc]=useState<BookableService|null>(null),[from,setFrom]=useState(today)
 const [slots,setSlots]=useState<{day:string,hours:number[]}[]|null>(null),[pick,setPick]=useState<{day:string,hour:number}|null>(null),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[done,setDone]=useState<{id:string,status:string,deposit:number,opt:PaymentOption|undefined}|null>(null)
 useEffect(()=>{bookableServices(professionalId).then(setServices).catch(()=>setServices([]))},[professionalId])
 useEffect(()=>{if(!svc)return;setSlots(null);setPick(null);bookableSlots(professionalId,svc.service_id,from).then(setSlots).catch(err=>{setSlots([]);setError(errorText(err,'Não foi possível carregar os horários.'))})},[svc,from,professionalId])
 if(!services)return null
 if(!services.length)return onBooked?<p className={card+' text-sm'}>{professionalName} ainda não cadastrou serviços e horários na agenda. Mande uma mensagem para combinar.</p>:null
 if(!services[0].can_book)return <section className={card+' text-sm'}><h3 className="font-extrabold">Agendar</h3><p>{professionalName} agenda só os próprios alunos. Peça o acompanhamento ou mande uma mensagem.</p></section>
 async function book(){if(!svc||!pick)return;setBusy(true);setError('');try{const r=await bookAppointment({pro:professionalId,service:svc.service_id,day:pick.day,hour:pick.hour,note});const opt=(await myPaymentOptions())[r.appointment_id];setDone({id:r.appointment_id,status:r.status,deposit:r.deposit_cents,opt});onBooked?.()}catch(err){setError(errorText(err,'Não foi possível agendar.'));if(svc)bookableSlots(professionalId,svc.service_id,from).then(setSlots).catch(()=>{})}finally{setBusy(false)}}
 if(done&&svc)return <section className={card+' space-y-2 border-[#a5ce41]'} role="status"><h3 className="font-extrabold">Agendado! ✓</h3>
  <p>{svc.name} · <span className="capitalize">{dayLabel(pick!.day)}</span> às {hourLabel(pick!.hour)}.</p>
  {done.status==='aguardando_sinal'?<StillDue id={done.id} deposit={done.deposit} o={done.opt} info={svc.payment_info}/>
   :<div className="space-y-2"><p className="text-sm">Já está confirmado. Você recebe um aviso se algo mudar.</p>{done.opt?.can_pay_full&&<PayButton id={done.id} amount={done.opt.full_cents} full outline/>}</div>}
  <p className="text-xs text-[#626274]">Acompanhe em “Minha agenda”. Cancelamento sem perder o sinal até {svc.cancel_hours}h antes.</p></section>
 return <section className={card+' space-y-3'} aria-label="Agendar horário"><h3 className="flex items-center gap-2 font-extrabold"><Clock aria-hidden="true" className="h-5 w-5"/>Agendar um horário</h3>
  <div className="space-y-2">{services.map(s=><button key={s.service_id} type="button" aria-pressed={svc?.service_id===s.service_id} onClick={()=>{setSvc(s);setFrom(today);setError('')}} className={'block w-full rounded-[10px_22px_10px_22px] border p-3 text-left '+(svc?.service_id===s.service_id?'border-[#33325a] bg-[#33325a] !text-white':'border-[#dddee4] bg-white')}>
   <span className="block font-bold">{s.name}</span><span className="block text-sm">{s.duration_min} min · {modeLabels[s.mode]} · {money(s.price_cents)}{s.deposit_percent>0?` · sinal ${s.deposit_percent}% (${money(depositOf(s.price_cents,s.deposit_percent))})`:''}</span>{s.description&&<span className="block text-xs opacity-80">{s.description}</span>}</button>)}</div>
  {svc&&<div className="space-y-2">
   <div className="flex items-center justify-between gap-2"><Button type="button" variant="outline" disabled={from<=today} onClick={()=>setFrom(addDays(from,-14)<today?today:addDays(from,-14))}><ChevronLeft className="h-4 w-4"/></Button><span className="text-sm font-semibold">Próximos 14 dias a partir de {dayLabel(from)}</span><Button type="button" variant="outline" onClick={()=>setFrom(addDays(from,14))}><ChevronRight className="h-4 w-4"/></Button></div>
   {slots===null?<p role="status">Carregando horários…</p>:!slots.length?<p className="text-sm text-[#626274]">Sem horários livres nesse período. Tente as próximas semanas ou mande uma mensagem.</p>
    :<div className="space-y-2">{slots.map(d=><div key={d.day}><p className="text-sm font-bold capitalize">{dayLabel(d.day)}</p><div className="mt-1 flex flex-wrap gap-1.5">{d.hours.map(h=><button key={h} type="button" aria-pressed={pick?.day===d.day&&pick.hour===h} onClick={()=>setPick({day:d.day,hour:h})} className={'min-h-11 min-w-16 rounded-md border px-2 text-sm font-semibold '+(pick?.day===d.day&&pick.hour===h?'border-[#33325a] bg-[#33325a] !text-white':'border-[#a5ce41] bg-[#f4f9e8]')}>{hourLabel(h)}</button>)}</div></div>)}</div>}
  </div>}
  {svc&&pick&&<div className="space-y-2 rounded-md bg-[#f7f6f2] p-3 text-sm">
   <p><b>{svc.name}</b> · <span className="capitalize">{dayLabel(pick.day)}</span> às {hourLabel(pick.hour)} · {money(svc.price_cents)}</p>
   {svc.deposit_percent>0&&<p>Para garantir o horário, paga-se adiantado o sinal de <b>{svc.deposit_percent}% ({money(depositOf(svc.price_cents,svc.deposit_percent))})</b>. O restante é acertado com o profissional.</p>}
   <p>Cancelamento sem perder o sinal até {svc.cancel_hours}h antes.</p>
   <label className="block font-semibold">Recado (opcional)<Input maxLength={300} value={note} onChange={e=>setNote(e.target.value)}/></label>
   <Button type="button" disabled={busy} onClick={()=>void book()}>Confirmar agendamento</Button></div>}
  {error&&<p role="alert">{error}</p>}
 </section>
}

// Depois de agendar fora do BookingPicker (ex.: pela Ísis): pagamento do sinal ou confirmação.
export function BookedNext({id,status,deposit,info}:{id:string,status:string,deposit:number,info:string|null|undefined}){
 const [opt,setOpt]=useState<PaymentOption|undefined|null>(null)
 useEffect(()=>{myPaymentOptions().then(o=>setOpt(o[id])).catch(()=>setOpt(undefined))},[id])
 if(opt===null)return <p role="status" className="text-sm">Carregando o pagamento…</p>
 return status==='aguardando_sinal'?<StillDue id={id} deposit={deposit} o={opt} info={info}/>
  :<div className="space-y-2"><p className="text-sm">Já está confirmado. Você recebe um aviso se algo mudar.</p>{opt?.can_pay_full&&<PayButton id={id} amount={opt.full_cents} full outline/>}</div>
}

// O que falta para o horário confirmar: reserva de R$ 1 (à 369, faz parte do preço) e/ou o sinal (ao profissional).
function StillDue({id,deposit,o,info}:{id:string,deposit:number,o:PaymentOption|undefined,info:string|null|undefined}){
 const rest=Math.max(0,deposit-(o?.paid_cents??0)),manual=info||'Combine o pagamento pelo chat com o profissional.'
 if(o?.can_pay_online)return <div className="space-y-2 rounded-md bg-amber-50 p-2 text-sm"><p>Falta o sinal de <b>{money(rest)}</b> para confirmar. Pague agora por Pix ou cartão: o horário confirma sozinho.{o.booking_due&&' A reserva já vai junto.'}</p>
  <PayButton id={id} amount={rest}/>{o.can_pay_full&&<PayButton id={id} amount={o.full_cents} full outline/>}<p className="text-xs font-semibold text-[#4d6b14]">⭐ Pagando pelo app você ganha +1 ponto no ranking quando a aula for concluída.</p></div>
 if(o?.booking_due){const due=o.advance_cents||o.booking_fee_cents,sinal=due>o.booking_fee_cents
  return <div className="space-y-2 rounded-md bg-amber-50 p-2 text-sm">{sinal?<p>Falta o sinal de <b>{money(due)}</b> para confirmar. Pague agora por Pix ou cartão: o horário confirma sozinho.</p>
   :<p>Para garantir o horário, pague a <b>reserva de {money(due)}</b> (Pix ou cartão). Ela já faz parte do valor da aula.</p>}
   <BookingButton id={id} amount={due} sinal={sinal}/>{sinal&&<p className="text-xs font-semibold text-[#4d6b14]">⭐ Pagando pelo app você ganha +1 ponto no ranking quando a aula for concluída.</p>}</div>}
 return <div className="space-y-1 rounded-md bg-amber-50 p-2 text-sm">{o&&o.booking_fee_cents>0&&<p className="font-semibold text-[#4d6b14]">✓ Reserva paga</p>}
  <p>Falta o sinal de <b>{money(rest)}</b>. {manual} Assim que o profissional confirmar, você recebe um aviso.</p></div>
}
function BookingButton({id,amount,sinal=false}:{id:string,amount:number,sinal?:boolean}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('')
 async function pay(){setBusy(true);setError('');try{await payBooking(id)}catch(err){setError(errorText(err,'Não foi possível abrir o pagamento.'));setBusy(false)}}
 return <div className="space-y-1"><Button type="button" disabled={busy} onClick={()=>void pay()}>{busy?'Abrindo o pagamento…':`Pagar ${sinal?'sinal':'reserva'} de ${money(amount)} (Pix ou cartão)`}</Button>{error&&<p role="alert" className="text-sm">{error}</p>}
  <p className="text-xs text-[#626274]">Você vai para a página segura do Mercado Pago (369 WELLNESS){sinal?'. A 369 repassa ao profissional.':'.'}</p></div>
}

function PayButton({id,amount,full=false,rest=false,outline=false}:{id:string,amount:number,full?:boolean,rest?:boolean,outline?:boolean}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('')
 async function pay(){setBusy(true);setError('');try{await (full?payClass(id):payDeposit(id))}catch(err){setError(errorText(err,'Não foi possível abrir o pagamento.'));setBusy(false)}}
 const label=full?(rest?`Pagar o restante: ${money(amount)}`:`Pagar a aula inteira: ${money(amount)}`):`Pagar sinal de ${money(amount)}`
 return <div className="space-y-1"><Button type="button" variant={outline?'outline':'default'} disabled={busy} onClick={()=>void pay()}>{busy?'Abrindo o pagamento…':`${label} (Pix ou cartão)`}</Button>{error&&<p role="alert" className="text-sm">{error}</p>}
  <p className="text-xs text-[#626274]">Você vai para a página segura do Mercado Pago. O valor vai direto para o profissional.</p></div>
}

// "Minha agenda" do aluno.
export function MyAppointments({owner,pros=[]}:{owner:string,pros?:{id:string,name:string}[]}){
 const [list,setList]=useState<MyAppointment[]|null>(null),[error,setError]=useState(''),[opts,setOpts]=useState<Record<string,PaymentOption>>({}),[flag]=useState(()=>takeReturnFlag('pagamento'))
 const load=useCallback(()=>{myAppointments().then(setList).catch(err=>{setList([]);setError(errorText(err,'Não foi possível carregar.'))});myPaymentOptions().then(setOpts).catch(()=>{})},[])
 const [ret]=useState(()=>takeMpReturn()),[bookWith,setBookWith]=useState(pros.length===1?pros[0].id:'')
 const onlyPro=pros.length===1?pros[0].id:''
 useEffect(()=>{if(onlyPro)setBookWith(b=>b||onlyPro)},[onlyPro])
 useEffect(()=>{if(ret)void confirmMpReturn(ret,false).then(load)},[ret,load])
 useEffect(()=>{if(flag!=='ok'&&flag!=='pendente')return;const t=setInterval(load,8000);const stop=setTimeout(()=>clearInterval(t),90000);return()=>{clearInterval(t);clearTimeout(stop)}},[flag,load])
 useEffect(()=>{load()},[owner,load])
 async function cancel(a:MyAppointment){const late=lateCancel(a.starts_at,a.cancel_hours)
  const r=window.prompt((late&&a.deposit_cents>0?`Atenção: faltam menos de ${a.cancel_hours}h. O sinal pode não ser devolvido.\n\n`:'')+'Motivo do cancelamento (opcional):','');if(r===null)return
  try{await cancelMyAppointment(a.appointment_id,r);load()}catch(err){setError(errorText(err,'Não foi possível cancelar.'))}}
 if(!list)return <p role="status">Carregando…</p>
 const now=Date.now(),next=list.filter(a=>new Date(a.ends_at).getTime()>now&&a.status!=='cancelado'),past=list.filter(a=>!next.includes(a))
 const item=(a:MyAppointment)=><li key={a.appointment_id} className={card+' space-y-1 p-3'+(a.status==='cancelado'?' opacity-60':'')}>
  <p className="flex flex-wrap items-center gap-2"><b className="capitalize">{dayLabel(spDay(a.starts_at))} · {timeLabel(a.starts_at)}</b><Badge status={a.status}/></p>
  <p className="text-sm">{a.service_name} com <b>{a.professional_name}</b> · {modeLabels[a.mode]} · {money(a.price_cents)}</p>
  {(()=>{const o=opts[a.appointment_id];if(!o)return null;if(o.paid_cents>=a.price_cents&&a.price_cents>0)return <p className="text-sm font-semibold text-[#4d6b14]">✓ Aula paga</p>
   return <>{o.paid?<p className="text-sm font-semibold text-[#4d6b14]">✓ Sinal pago ({money(o.paid_cents)})</p>:o.paid_cents>0&&a.status!=='aguardando_sinal'&&<p className="text-sm font-semibold text-[#4d6b14]">✓ Reserva paga ({money(o.paid_cents)})</p>}
    {o.can_pay_full&&a.status!=='aguardando_sinal'&&<PayButton id={a.appointment_id} amount={o.full_cents} full rest={o.paid_cents>0} outline/>}</>})()}
  {a.status==='aguardando_sinal'&&new Date(a.starts_at).getTime()>now&&(!opts[a.appointment_id]?.paid||opts[a.appointment_id]?.booking_due)&&<StillDue id={a.appointment_id} deposit={a.deposit_cents} o={opts[a.appointment_id]} info={a.payment_info}/>}
  {a.cancel_reason&&<p className="text-sm">Motivo: {a.cancel_reason}</p>}
  {(a.status==='aguardando_sinal'||a.status==='confirmado')&&new Date(a.starts_at).getTime()>now&&<Button type="button" variant="outline" onClick={()=>void cancel(a)}>Cancelar</Button>}</li>
 const pro=pros.find(p=>p.id===bookWith)
 return <section className="space-y-3" aria-label="Minha agenda"><h2 className="text-xl font-bold">Minha agenda</h2>
  {pros.length>0&&<div className="space-y-2">{pros.length>1&&<div className="flex flex-wrap gap-2">{pros.map(p=><Button key={p.id} type="button" variant={bookWith===p.id?'default':'outline'} onClick={()=>setBookWith(bookWith===p.id?'':p.id)}>Agendar com {p.name}</Button>)}</div>}
   {pro&&<div key={pro.id}><p className="mb-1 text-sm font-semibold text-[#626274]">Seu profissional: {pro.name} — escolha o serviço, o dia e o horário livre na agenda dele.</p><BookingPicker professionalId={pro.id} professionalName={pro.name} onBooked={load}/></div>}</div>}
  {error&&<p role="alert">{error}</p>}
  {flag==='ok'&&<p role="status" className="rounded-md bg-[#f4f9e8] p-3 font-semibold">Pagamento recebido! A confirmação do horário aparece aqui em instantes.</p>}
  {flag==='pendente'&&<p role="status" className="rounded-md bg-amber-50 p-3">Pagamento em análise (ex.: Pix aguardando). Assim que for aprovado, o horário confirma sozinho.</p>}
  {flag==='erro'&&<p role="alert" className="rounded-md bg-amber-50 p-3">O pagamento não foi concluído. Você pode tentar de novo abaixo.</p>}
  {next.length?<ul className="space-y-2">{next.map(item)}</ul>:<p className={card+' text-sm'}>Nenhum horário marcado. Para agendar, abra a vitrine de um profissional em “Encontrar profissionais”.</p>}
  {past.length>0&&<details><summary className="min-h-11 cursor-pointer py-2 font-bold">Anteriores e cancelados</summary><ul className="space-y-2">{past.map(item)}</ul></details>}
 </section>
}

// Admin: comissão da 369 sobre o sinal pago online.
export function AdminPayments(){
 const [s,setS]=useState<{fee_percent:number,connected_partners:number,paid_last_30d:number}|null>(null),[fee,setFee]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[note,setNote]=useState('')
 useEffect(()=>{adminPaymentSettings().then(r=>{setS(r);setFee(String(r.fee_percent))}).catch(err=>setError(errorText(err,'Não foi possível carregar.')))},[])
 async function save(){const n=Number(fee);if(!Number.isInteger(n)||n<0||n>30){setError('Comissão de 0 a 30%.');return}setBusy(true);setError('');setNote('');try{await adminSetPaymentFee(n);setNote('Comissão salva. Vale para os próximos pagamentos.')}catch(err){setError(errorText(err,'Não foi possível salvar.'))}finally{setBusy(false)}}
 return <section className="space-y-3" aria-label="Pagamentos online"><h2 className="text-xl font-bold">Pagamentos online do sinal</h2>
  <p className="text-sm">O aluno paga o sinal pelo app e o dinheiro cai direto na conta do parceiro que conectou o Mercado Pago. A 369 pode reter uma comissão sobre o sinal.</p>
  {s&&<p className="text-sm text-[#626274]">{s.connected_partners} parceiro(s) com conta conectada · {s.paid_last_30d} sinal(is) pago(s) nos últimos 30 dias.</p>}
  <form className="flex flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault();void save()}}><label className="block text-sm font-semibold">Comissão da 369 sobre o sinal (%)<Input inputMode="numeric" maxLength={2} value={fee} onChange={e=>setFee(e.target.value.replace(/\D/g,''))}/></label><Button type="submit" disabled={busy||!s}>Salvar</Button></form>
  {error&&<p role="alert">{error}</p>}{note&&<p role="status">{note}</p>}
 </section>
}
