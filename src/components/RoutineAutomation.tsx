import React,{useCallback,useEffect,useMemo,useState} from 'react'
import {ArrowDown,ArrowUp,ClipboardCheck,Plus,Trash2,Wallet} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {EVERY,QUESTION_TYPES,TEMPLATES,WEEKDAYS,answerText,brl,checkinPeriod,cleanAnswers,dm,firstDue,monthLabel,newQuestionId,parseBrl,scheduleText,trend,type Every,type Question} from '@/lib/checkin'
import {answerCheckin,checkinOverview,deleteCheckinForm,listCheckinAnswers,listCoachingCharges,myCheckinForms,myPendingCheckins,proCoachingFees,saveCheckinForm,saveCoachingFee,setCoachingCharge,
 type CheckinAnswer,type CheckinForm,type CheckinOverview,type CoachingCharge,type CoachingFee,type PendingCheckin} from '@/lib/supabase/routineAutomation'
import {confirmMpReturn,connectPayments,payCoachingFee,takeMpReturn,takeReturnFlag} from '@/lib/supabase/payments'
import {todayInfo} from '@/lib/supabase/routines'
import type {ParticipantLink} from '@/lib/supabase/participantLinks'

const errorText=(err:unknown,fallback:string)=>err instanceof Error&&err.message?err.message:fallback
const card='rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4'
const field='mt-1 block w-full rounded-md border p-2 text-sm'
const muted='text-sm text-[#626274]'

// Texto que vai para a Ísis quando o profissional pede o resumo (ela já recebe as respostas no contexto).
export function summaryPrompt(name:string){
 return `Resuma os últimos check-ins de ${name}: o que melhorou, o que piorou, sinais de alerta (dor, sono, energia, dieta) e o que você sugere ajustar no treino. Se fizer sentido, prepare uma mensagem curta para eu mandar no chat.`
}

// ===================== Profissional =====================
export default function ProRoutineAutomation({links,onIsis}:{links:ParticipantLink[],onIsis?:(text:string)=>void}){
 const [tab,setTab]=useState<'checkin'|'mensalidade'>('checkin')
 const students=useMemo(()=>links.filter(l=>l.state==='active').map(l=>({id:l.student_id,name:l.participant_name||'Aluno'})),[links])
 return <section className="space-y-4" aria-label="Check-ins e mensalidades">
  <div><h2 className="text-xl font-extrabold">Check-ins e mensalidades</h2><p className={muted}>Tudo dentro do app: o check-in chega sozinho para o aluno no dia certo e a mensalidade é cobrada todo mês, com aviso no celular.</p></div>
  <div className="flex flex-wrap gap-2" role="tablist">
   <Button type="button" role="tab" aria-selected={tab==='checkin'} variant={tab==='checkin'?'default':'outline'} onClick={()=>setTab('checkin')}><ClipboardCheck aria-hidden="true" className="mr-2 h-4 w-4"/>Check-ins</Button>
   <Button type="button" role="tab" aria-selected={tab==='mensalidade'} variant={tab==='mensalidade'?'default':'outline'} onClick={()=>setTab('mensalidade')}><Wallet aria-hidden="true" className="mr-2 h-4 w-4"/>Mensalidades</Button>
  </div>
  {!students.length?<p className={card}>Quando você aceitar alunos em "Meus alunos", poderá enviar check-ins e cobrar a mensalidade aqui.</p>
   :tab==='checkin'?<ProCheckins students={students} onIsis={onIsis}/>:<ProFees students={students}/>}
 </section>
}

type Student={id:string,name:string}
function ProCheckins({students,onIsis}:{students:Student[],onIsis?:(text:string)=>void}){
 const [forms,setForms]=useState<CheckinForm[]>([]),[rows,setRows]=useState<CheckinOverview[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('')
 const [editing,setEditing]=useState<CheckinForm|null>(null),[viewing,setViewing]=useState<Student|null>(null)
 const load=useCallback(async()=>{setLoading(true);setError('');try{const [f,o]=await Promise.all([myCheckinForms(),checkinOverview()]);setForms(f);setRows(o)}catch(err){setError(errorText(err,'Não foi possível carregar.'))}finally{setLoading(false)}},[])
 useEffect(()=>{void load()},[load])
 if(editing)return <FormEditor initial={editing} students={students} onDone={()=>{setEditing(null);void load()}} onCancel={()=>setEditing(null)}/>
 if(viewing)return <AnswersView student={viewing} onBack={()=>{setViewing(null);void load()}} onIsis={onIsis}/>
 const blank=(t:typeof TEMPLATES[number]):CheckinForm=>({id:'',title:t.title,questions:t.questions.map(q=>({...q})),every:t.every,weekday:1,monthday:1,active:true,students:students.map(s=>s.id),answers_count:0})
 const byStudent=students.map(s=>({...s,items:rows.filter(r=>r.student_id===s.id)})).filter(s=>s.items.length)
 return <div className="space-y-4">
  {error&&<p role="alert">{error}</p>}
  <div className={card+' space-y-2'}><h3 className="font-extrabold">Respostas dos alunos</h3>
   {loading?<p role="status">Carregando…</p>:!byStudent.length?<p className={muted}>Nenhum aluno recebe check-in ainda. Crie o primeiro abaixo.</p>:
   <ul className="space-y-2">{byStudent.map(s=>{const unseen=s.items[0].unseen,waiting=s.items.filter(i=>i.period_start&&!i.answered)
    return <li key={s.id}><button type="button" onClick={()=>setViewing(s)} className="flex w-full items-center gap-3 rounded-lg border p-3 text-left hover:border-[#a5ce41]">
     <span className="flex-1"><span className="block font-bold">{s.name}</span><span className={'block '+muted}>{s.items.map(i=>`${i.title}: ${!i.period_start?'ainda não abriu':i.answered?'respondido':'aguardando desde '+dm(i.period_start)}`).join(' · ')}</span></span>
     {unseen>0?<span className="rounded-full bg-[#a5ce41] px-2 py-1 text-xs font-bold">{unseen} nova{unseen>1?'s':''}</span>:waiting.length?<span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-bold">pendente</span>:null}
    </button></li>})}</ul>}
  </div>
  <div className={card+' space-y-2'}><h3 className="font-extrabold">Meus check-ins</h3>
   {forms.map(f=><div key={f.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-3"><span className="flex-1"><span className="block font-bold">{f.title}{!f.active&&' (pausado)'}</span>
    <span className={'block '+muted}>{scheduleText(f.every,f.weekday,f.monthday)} · {f.questions.length} perguntas · {f.students.length} aluno{f.students.length===1?'':'s'} · {f.answers_count} respostas</span></span>
    <Button type="button" variant="outline" onClick={()=>setEditing(f)}>Editar</Button></div>)}
   <p className="text-sm font-semibold">Novo check-in a partir de um modelo:</p>
   <div className="flex flex-wrap gap-2">{TEMPLATES.map(t=><Button key={t.title} type="button" variant="outline" disabled={forms.length>=10} onClick={()=>setEditing(blank(t))}><Plus aria-hidden="true" className="mr-1 h-4 w-4"/>{t.title}</Button>)}</div>
  </div>
 </div>
}

function FormEditor({initial,students,onDone,onCancel}:{initial:CheckinForm,students:Student[],onDone:()=>void,onCancel:()=>void}){
 const [title,setTitle]=useState(initial.title),[every,setEvery]=useState<Every>(initial.every),[weekday,setWeekday]=useState(initial.weekday),[monthday,setMonthday]=useState(initial.monthday)
 const [qs,setQs]=useState<Question[]>(initial.questions),[chosen,setChosen]=useState<string[]>(initial.students.filter(id=>students.some(s=>s.id===id))),[active,setActive]=useState(initial.active)
 const [busy,setBusy]=useState(false),[error,setError]=useState('')
 const today=todayInfo().iso,opens=checkinPeriod(every,weekday,monthday,today,today)
 const patch=(i:number,p:Partial<Question>)=>setQs(list=>list.map((q,k)=>k===i?{...q,...p}:q))
 const move=(i:number,d:number)=>setQs(list=>{const n=[...list],j=i+d;if(j<0||j>=n.length)return list;[n[i],n[j]]=[n[j],n[i]];return n})
 async function save(){setBusy(true);setError('');try{await saveCheckinForm({id:initial.id||null,title,questions:qs,every,weekday,monthday,active,students:chosen});onDone()}catch(err){setError(errorText(err,'Não foi possível salvar.'))}finally{setBusy(false)}}
 async function remove(){if(!window.confirm('Apagar este check-in? As respostas já recebidas continuam guardadas.'))return;setBusy(true);try{await deleteCheckinForm(initial.id);onDone()}catch(err){setError(errorText(err,'Não foi possível apagar.'));setBusy(false)}}
 return <div className={card+' space-y-3'}>
  <h3 className="text-lg font-extrabold">{initial.id?'Editar check-in':'Novo check-in'}</h3>
  <label className="block font-semibold">Nome<Input value={title} maxLength={80} onChange={e=>setTitle(e.target.value)}/></label>
  <div className="grid gap-2 sm:grid-cols-2">
   <label className="block font-semibold">Frequência<select className={field} value={every} onChange={e=>setEvery(e.target.value as Every)}>{EVERY.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
   {every==='mensal'?<label className="block font-semibold">Dia do mês<select className={field} value={monthday} onChange={e=>setMonthday(Number(e.target.value))}>{Array.from({length:28},(_,i)=>i+1).map(d=><option key={d} value={d}>{d}</option>)}</select></label>
    :<label className="block font-semibold">Dia da semana<select className={field} value={weekday} onChange={e=>setWeekday(Number(e.target.value))}>{WEEKDAYS.map((d,i)=><option key={d} value={i}>{d}</option>)}</select></label>}
  </div>
  <p className={muted}>{scheduleText(every,weekday,monthday)}. {!initial.id&&(opens?'Para alunos novos, abre hoje.':'Para alunos novos, abre no próximo dia marcado.')} O aluno recebe um aviso no celular às 9h do dia e outro 2 dias depois, se não responder.</p>
  <fieldset className="space-y-2"><legend className="font-semibold">Perguntas ({qs.length} de 12)</legend>
   {qs.map((q,i)=><div key={q.id} className="space-y-2 rounded-lg border p-2">
    <div className="flex items-center gap-1"><span className="w-6 text-sm font-bold">{i+1}.</span><Input aria-label={`Pergunta ${i+1}`} value={q.label} maxLength={140} onChange={e=>patch(i,{label:e.target.value})}/></div>
    <div className="flex flex-wrap items-center gap-2"><select aria-label={`Tipo da pergunta ${i+1}`} className="rounded-md border p-2 text-sm" value={q.type} onChange={e=>patch(i,{type:e.target.value as Question['type']})}>{QUESTION_TYPES.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select>
     {q.type==='numero'&&<Input aria-label={`Unidade da pergunta ${i+1}`} className="w-24" placeholder="kg, cm…" value={q.unit||''} maxLength={10} onChange={e=>patch(i,{unit:e.target.value})}/>}
     <Button type="button" variant="outline" aria-label="Subir" disabled={i===0} onClick={()=>move(i,-1)}><ArrowUp className="h-4 w-4"/></Button>
     <Button type="button" variant="outline" aria-label="Descer" disabled={i===qs.length-1} onClick={()=>move(i,1)}><ArrowDown className="h-4 w-4"/></Button>
     <Button type="button" variant="outline" aria-label="Tirar pergunta" disabled={qs.length===1} onClick={()=>setQs(list=>list.filter((_,k)=>k!==i))}><Trash2 className="h-4 w-4"/></Button></div>
   </div>)}
   <Button type="button" variant="outline" disabled={qs.length>=12} onClick={()=>setQs(list=>[...list,{id:newQuestionId(list),label:'',type:'escala'}])}><Plus aria-hidden="true" className="mr-1 h-4 w-4"/>Pergunta</Button>
  </fieldset>
  <fieldset><legend className="font-semibold">Alunos que recebem</legend>
   <div className="mt-1 flex flex-wrap gap-2"><Button type="button" variant="outline" onClick={()=>setChosen(chosen.length===students.length?[]:students.map(s=>s.id))}>{chosen.length===students.length?'Nenhum':'Todos'}</Button>
    {students.map(s=><label key={s.id} className="flex min-h-11 items-center gap-2 rounded-full border px-3 text-sm"><input type="checkbox" checked={chosen.includes(s.id)} onChange={e=>setChosen(c=>e.target.checked?[...c,s.id]:c.filter(x=>x!==s.id))}/>{s.name}</label>)}</div>
  </fieldset>
  <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={active} onChange={e=>setActive(e.target.checked)}/>Ativo (desmarque para pausar)</label>
  {error&&<p role="alert">{error}</p>}
  <div className="flex flex-wrap gap-2"><Button type="button" disabled={busy} onClick={()=>void save()}>{busy?'Salvando…':'Salvar check-in'}</Button><Button type="button" variant="outline" onClick={onCancel}>Cancelar</Button>
   {initial.id&&<Button type="button" variant="outline" disabled={busy} onClick={()=>void remove()}>Apagar</Button>}</div>
 </div>
}

function AnswersView({student,onBack,onIsis}:{student:Student,onBack:()=>void,onIsis?:(text:string)=>void}){
 const [rows,setRows]=useState<CheckinAnswer[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('')
 useEffect(()=>{let live=true;listCheckinAnswers(student.id,20).then(r=>{if(live)setRows(r)}).catch(err=>{if(live)setError(errorText(err,'Não foi possível carregar.'))}).finally(()=>{if(live)setLoading(false)});return()=>{live=false}},[student.id])
 return <div className="space-y-3">
  <Button type="button" variant="outline" onClick={onBack}>← Voltar</Button>
  <h3 className="text-lg font-extrabold">Check-ins de {student.name}</h3>
  {onIsis&&rows.length>0&&<Button type="button" onClick={()=>onIsis(summaryPrompt(student.name))}>Pedir resumo à Ísis</Button>}
  {error&&<p role="alert">{error}</p>}
  {loading?<p role="status">Carregando…</p>:!rows.length?<p className={card}>Nenhuma resposta ainda.</p>:
  <ul className="space-y-2">{rows.map((r,i)=>{const prev=rows.slice(i+1).find(x=>x.title===r.title)
   return <li key={r.id} className={card}><p className="font-bold">{r.title} · {dm(r.period_start)}{!r.seen&&<span className="ml-2 rounded-full bg-[#a5ce41] px-2 py-0.5 text-xs">nova</span>}</p>
    <dl className="mt-2 space-y-1 text-sm">{r.questions.map(q=>{const t=prev?trend(q,r.answers[q.id],prev.answers[q.id]):''
     return <div key={q.id} className="flex flex-wrap gap-x-2"><dt className="text-[#626274]">{q.label}:</dt><dd className="font-semibold">{answerText(q,r.answers[q.id])}{t&&<span className="ml-1 font-normal text-[#626274]">({t})</span>}</dd></div>})}</dl></li>})}</ul>}
 </div>
}

function ProFees({students}:{students:Student[]}){
 const [fees,setFees]=useState<CoachingFee[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[editing,setEditing]=useState<string|null>(null),[viewing,setViewing]=useState<Student|null>(null)
 const load=useCallback(async()=>{setLoading(true);setError('');try{setFees(await proCoachingFees())}catch(err){setError(errorText(err,'Não foi possível carregar.'))}finally{setLoading(false)}},[])
 useEffect(()=>{void load()},[load])
 const online=fees[0]?.receives_online
 const without=students.filter(s=>!fees.some(f=>f.student_id===s.id))
 if(editing!==null)return <FeeEditor fee={fees.find(f=>f.student_id===editing)||null} student={students.find(s=>s.id===editing)!} onDone={()=>{setEditing(null);void load()}} onCancel={()=>setEditing(null)}/>
 if(viewing)return <ChargesView student={viewing} onBack={()=>{setViewing(null);void load()}}/>
 const totals=fees.reduce((a,f)=>({open:a.open+f.open_cents,paid:a.paid+f.paid_month_cents,late:a.late+f.late_count}),{open:0,paid:0,late:0})
 return <div className="space-y-4">
  {error&&<p role="alert">{error}</p>}
  {!loading&&fees.length>0&&!online&&<div className={card+' space-y-2 border-amber-300 bg-amber-50'}><p className="text-sm">Para o aluno pagar a mensalidade pelo app (Pix ou cartão, direto na sua conta), conecte o <b>Mercado Pago</b>. Sem conectar, o aluno recebe o aviso e você marca "Recebido" quando ele pagar por fora.</p>
   <Button type="button" onClick={()=>void connectPayments().catch(err=>setError(errorText(err,'Não foi possível iniciar a conexão.')))}>Conectar Mercado Pago</Button></div>}
  {fees.length>0&&<div className="grid gap-2 sm:grid-cols-3">
   <p className={card}><span className={'block '+muted}>Recebido neste mês</span><span className="text-xl font-extrabold">{brl(totals.paid)}</span></p>
   <p className={card}><span className={'block '+muted}>Em aberto</span><span className="text-xl font-extrabold">{brl(totals.open)}</span></p>
   <p className={card}><span className={'block '+muted}>Em atraso</span><span className="text-xl font-extrabold">{totals.late} cobrança{totals.late===1?'':'s'}</span></p></div>}
  <div className={card+' space-y-2'}><h3 className="font-extrabold">Mensalidades</h3>
   {loading?<p role="status">Carregando…</p>:!fees.length?<p className={muted}>Defina o valor e o dia do vencimento de cada aluno. A cobrança do mês aparece sozinha 5 dias antes, com aviso no celular dele.</p>:
   <ul className="space-y-2">{fees.map(f=><li key={f.fee_id} className="flex flex-wrap items-center gap-2 rounded-lg border p-3">
    <span className="flex-1"><span className="block font-bold">{f.student_name}{!f.active&&' (pausada)'}</span><span className={'block '+muted}>{brl(f.amount_cents)} · vence todo dia {f.due_day}{f.note?` · ${f.note}`:''}</span>
     <span className="block text-sm">{f.late_count?<b className="text-red-700">{f.late_count} em atraso</b>:f.open_cents?`${brl(f.open_cents)} em aberto`:f.paid_month_cents?'✓ Pago neste mês':'Sem cobrança aberta'}</span></span>
    <Button type="button" variant="outline" onClick={()=>setViewing({id:f.student_id,name:f.student_name})}>Cobranças</Button>
    <Button type="button" variant="outline" onClick={()=>setEditing(f.student_id)}>Editar</Button></li>)}</ul>}
   {without.length>0&&<label className="block font-semibold">Nova mensalidade para<select className={field} value="" onChange={e=>{if(e.target.value)setEditing(e.target.value)}}><option value="">Escolha o aluno…</option>{without.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
  </div>
 </div>
}

function FeeEditor({fee,student,onDone,onCancel}:{fee:CoachingFee|null,student:Student,onDone:()=>void,onCancel:()=>void}){
 const today=todayInfo().iso
 const [amount,setAmount]=useState(fee?String(fee.amount_cents/100).replace('.',','):''),[day,setDay]=useState(fee?.due_day??Math.min(Number(today.slice(8)),28)),[start,setStart]=useState(fee?.starts_on??today)
 const [note,setNote]=useState(fee?.note??''),[active,setActive]=useState(fee?.active??true),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const cents=parseBrl(amount),first=firstDue(day,start>today?start:today)
 async function save(){setBusy(true);setError('');try{await saveCoachingFee({student:student.id,amountCents:cents,dueDay:day,start,active,note});onDone()}catch(err){setError(errorText(err,'Não foi possível salvar.'))}finally{setBusy(false)}}
 return <div className={card+' space-y-3'}>
  <h3 className="text-lg font-extrabold">Mensalidade · {student.name}</h3>
  <div className="grid gap-2 sm:grid-cols-3">
   <label className="block font-semibold">Valor (R$)<Input inputMode="decimal" placeholder="250,00" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
   <label className="block font-semibold">Vence todo dia<select className={field} value={day} onChange={e=>setDay(Number(e.target.value))}>{Array.from({length:28},(_,i)=>i+1).map(d=><option key={d} value={d}>{d}</option>)}</select></label>
   <label className="block font-semibold">Começa em<Input type="date" value={start} onChange={e=>setStart(e.target.value)}/></label>
  </div>
  <label className="block font-semibold">Observação (opcional)<Input value={note} maxLength={120} placeholder="Ex.: consultoria online com 2 check-ins por mês" onChange={e=>setNote(e.target.value)}/></label>
  <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={active} onChange={e=>setActive(e.target.checked)}/>Cobrança ativa (desmarque para pausar)</label>
  {cents>=1000&&<p className="rounded-md bg-[#f4f9e8] p-2 text-sm">{fee?'Próximas cobranças':'Primeira cobrança'}: {brl(cents)}, vence em {dm(first)}. O aluno vê e recebe o aviso 5 dias antes; se atrasar 3 dias, vocês dois recebem um lembrete. Pelo app, a 369 não cobra nada: sai só a tarifa do Mercado Pago.</p>}
  {error&&<p role="alert">{error}</p>}
  <div className="flex flex-wrap gap-2"><Button type="button" disabled={busy||!(cents>=1000)} onClick={()=>void save()}>{busy?'Salvando…':'Salvar mensalidade'}</Button><Button type="button" variant="outline" onClick={onCancel}>Cancelar</Button></div>
 </div>
}

const statusText=(c:CoachingCharge)=>c.status==='pago'?`✓ Pago${c.paid_via==='manual'?' (marcado por você)':' pelo app'}${c.paid_at?' em '+dm(c.paid_at):''}`:c.status==='cancelada'?'Cancelada':c.late?'Em atraso':'Em aberto'
function ChargesView({student,onBack}:{student:Student,onBack:()=>void}){
 const [rows,setRows]=useState<CoachingCharge[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('')
 const load=useCallback(async()=>{setLoading(true);setError('');try{setRows(await listCoachingCharges(student.id))}catch(err){setError(errorText(err,'Não foi possível carregar.'))}finally{setLoading(false)}},[student.id])
 useEffect(()=>{void load()},[load])
 async function act(c:CoachingCharge,a:'recebido'|'reabrir'|'cancelar'){if(a==='cancelar'&&!window.confirm('Cancelar esta cobrança? O aluno deixa de ver.'))return;setError('');try{await setCoachingCharge(c.id,a);await load()}catch(err){setError(errorText(err,'Não foi possível atualizar.'))}}
 return <div className="space-y-3">
  <Button type="button" variant="outline" onClick={onBack}>← Voltar</Button>
  <h3 className="text-lg font-extrabold">Cobranças de {student.name}</h3>
  {error&&<p role="alert">{error}</p>}
  {loading?<p role="status">Carregando…</p>:!rows.length?<p className={card}>Nenhuma cobrança ainda. Ela aparece 5 dias antes do vencimento.</p>:
  <ul className="space-y-2">{rows.map(c=><li key={c.id} className={card+' flex flex-wrap items-center gap-2'}>
   <span className="flex-1"><span className="block font-bold capitalize">{monthLabel(c.month)}</span><span className={'block '+muted}>{brl(c.amount_cents)} · vence {dm(c.due_on)}</span><span className={'block text-sm font-semibold'+(c.late?' text-red-700':'')}>{statusText(c)}</span></span>
   {c.status==='aberta'&&<><Button type="button" onClick={()=>void act(c,'recebido')}>Recebido</Button><Button type="button" variant="outline" onClick={()=>void act(c,'cancelar')}>Cancelar</Button></>}
   {(c.status==='cancelada'||(c.status==='pago'&&c.paid_via==='manual'))&&<Button type="button" variant="outline" onClick={()=>void act(c,'reabrir')}>Reabrir</Button>}
  </li>)}</ul>}
 </div>
}

// ===================== Aluno =====================
// Check-ins pendentes e mensalidades em aberto. compact: só aparece quando há algo a fazer (tela inicial).
export function StudentRoutineAutomation({compact=false,onChat}:{compact?:boolean,onChat?:(pro:string)=>void}){
 const [pending,setPending]=useState<PendingCheckin[]>([]),[charges,setCharges]=useState<CoachingCharge[]>([]),[history,setHistory]=useState<CheckinAnswer[]>([]),[loaded,setLoaded]=useState(false)
 const [notice,setNotice]=useState(()=>{const f=takeReturnFlag('pagamento');return f==='ok'?'Pagamento recebido! A confirmação chega em instantes.':f==='pendente'?'Pagamento em análise. Avisamos quando confirmar.':f==='erro'?'O pagamento não foi concluído. Tente de novo.':''})
 const [ret]=useState(()=>takeMpReturn())
 const load=useCallback(async()=>{const [p,c,h]=await Promise.all([myPendingCheckins().catch(()=>[]),listCoachingCharges(null).catch(()=>[]),compact?Promise.resolve([]):listCheckinAnswers(null,10).catch(()=>[])]);setPending(p);setCharges(c);setHistory(h);setLoaded(true)},[compact])
 useEffect(()=>{if(ret)void confirmMpReturn(ret,false).then(load);else void load()},[ret,load])
 const open=charges.filter(c=>c.status==='aberta')
 if(!loaded)return compact?null:<p role="status">Carregando…</p>
 if(compact&&!pending.length&&!open.length&&!notice)return null
 return <div className="space-y-3">
  {notice&&<p role="status" className="rounded-md bg-[#f4f9e8] p-2 text-sm font-semibold">{notice}</p>}
  {pending.map(p=><CheckinCard key={p.form_id} item={p} onDone={()=>{setNotice('Check-in enviado. Obrigado! 💚');void load()}}/>)}
  {open.map(c=><ChargeCard key={c.id} charge={c} onChat={onChat} onError={setNotice}/>)}
  {!compact&&<>
   {!pending.length&&!open.length&&<p className={card}>Tudo em dia: nenhum check-in pendente e nenhuma mensalidade em aberto.</p>}
   {history.length>0&&<details className={card}><summary className="min-h-11 cursor-pointer py-2 font-bold">Check-ins que você já respondeu</summary><ul className="mt-2 space-y-2">{history.map(h=><li key={h.id} className="text-sm"><b>{h.title} · {dm(h.period_start)}</b><br/>{h.questions.filter(q=>h.answers[q.id]!==undefined).map(q=>`${q.label}: ${answerText(q,h.answers[q.id])}`).join(' · ')}</li>)}</ul></details>}
   {charges.some(c=>c.status==='pago')&&<details className={card}><summary className="min-h-11 cursor-pointer py-2 font-bold">Mensalidades pagas</summary><ul className="mt-2 space-y-1 text-sm">{charges.filter(c=>c.status==='pago').map(c=><li key={c.id} className="capitalize">{monthLabel(c.month)}: {brl(c.amount_cents)} · {c.professional_name}</li>)}</ul></details>}
  </>}
 </div>
}

function CheckinCard({item,onDone}:{item:PendingCheckin,onDone:()=>void}){
 const [raw,setRaw]=useState<Record<string,string|boolean|undefined>>({}),[busy,setBusy]=useState(false),[error,setError]=useState(''),[open,setOpen]=useState(false)
 async function send(){const c=cleanAnswers(item.questions,raw);if('error' in c){setError(c.error);return}
  setBusy(true);setError('');try{await answerCheckin(item.form_id,c.answers);onDone()}catch(err){setError(errorText(err,'Não foi possível enviar.'))}finally{setBusy(false)}}
 return <section className={card+' space-y-2 border-[#a5ce41]'} aria-label={item.title}>
  <p className="font-extrabold">📝 {item.title}</p><p className={muted}>{item.professional_name||'Seu profissional'} quer saber como você está. Leva 1 minuto.</p>
  {!open?<Button type="button" onClick={()=>setOpen(true)}>Responder agora</Button>:<>
   {item.questions.map(q=><div key={q.id}><p className="text-sm font-semibold">{q.label}</p>
    {q.type==='escala'?<div className="mt-1 flex flex-wrap gap-1">{Array.from({length:11},(_,n)=><button key={n} type="button" aria-pressed={raw[q.id]===String(n)} onClick={()=>setRaw(r=>({...r,[q.id]:String(n)}))} className={'h-10 w-10 rounded-full border text-sm font-bold'+(raw[q.id]===String(n)?' bg-[#a5ce41]':'')}>{n}</button>)}</div>
    :q.type==='sim_nao'?<div className="mt-1 flex gap-2">{[true,false].map(v=><Button key={String(v)} type="button" variant={raw[q.id]===v?'default':'outline'} aria-pressed={raw[q.id]===v} onClick={()=>setRaw(r=>({...r,[q.id]:v}))}>{v?'Sim':'Não'}</Button>)}</div>
    :q.type==='numero'?<div className="mt-1 flex items-center gap-2"><Input aria-label={q.label} inputMode="decimal" className="w-32" value={String(raw[q.id]??'')} onChange={e=>setRaw(r=>({...r,[q.id]:e.target.value}))}/>{q.unit&&<span className="text-sm">{q.unit}</span>}</div>
    :<textarea aria-label={q.label} className={field} rows={3} maxLength={500} value={String(raw[q.id]??'')} onChange={e=>setRaw(r=>({...r,[q.id]:e.target.value}))}/>}
   </div>)}
   {error&&<p role="alert" className="text-sm">{error}</p>}
   <Button type="button" disabled={busy} onClick={()=>void send()}>{busy?'Enviando…':'Enviar check-in'}</Button></>}
 </section>
}

function ChargeCard({charge,onChat,onError}:{charge:CoachingCharge,onChat?:(pro:string)=>void,onError:(t:string)=>void}){
 const [busy,setBusy]=useState(false)
 async function pay(){setBusy(true);try{window.location.assign(await payCoachingFee(charge.id))}catch(err){onError(errorText(err,'Não foi possível abrir o pagamento.'));setBusy(false)}}
 return <section className={card+' space-y-2'+(charge.late?' border-red-300':' border-amber-300')} aria-label="Mensalidade">
  <p className="font-extrabold">💳 Mensalidade de <span className="capitalize">{monthLabel(charge.month)}</span></p>
  <p className="text-sm">{brl(charge.amount_cents)} · {charge.professional_name} · {charge.late?<b className="text-red-700">venceu em {dm(charge.due_on)}</b>:`vence em ${dm(charge.due_on)}`}</p>
  <div className="flex flex-wrap gap-2">{charge.can_pay_online?<Button type="button" disabled={busy} onClick={()=>void pay()}>{busy?'Abrindo…':'Pagar pelo app (Pix ou cartão)'}</Button>
   :<p className={muted}>Combine o pagamento com {charge.professional_name||'seu profissional'}; ele marca como recebido.</p>}
   {onChat&&<Button type="button" variant="outline" onClick={()=>onChat(charge.professional_id)}>Falar com {charge.professional_name||'o profissional'}</Button>}</div>
 </section>
}
