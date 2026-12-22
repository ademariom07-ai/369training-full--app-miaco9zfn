import React,{useCallback,useEffect,useState} from 'react'
import {Star} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {VoiceButton,appendSaid} from '@/components/VoiceButton'
import {MODALITIES,assignCoachingPackage,coachingPackage,listMyPackages,myPendingReviews,packagesOf,proCoachingOverview,proSessionsToClose,reviewCoachingMonth,reviewSession,saveProPackage,type CoachingPackage,type Modality,type PendingReview,type ProPackage,type SessionToClose,type StudentOverview} from '@/lib/supabase/coaching'
import {dayLabel,money,parseMoney,proSetAppointment,spDay,timeLabel} from '@/lib/supabase/agenda'

// Pacote do aluno e avaliação por aula / do mês (SQL 80).
const card='rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4'
const field='mt-1 block w-full rounded-md border p-2 text-sm'
const errorText=(err:unknown,fallback:string)=>err instanceof Error&&err.message?err.message:fallback
const RATING_WORDS=['','Ruim','Fraca','Boa','Muito boa','Excelente']

export function StarPicker({value,onChange,label}:{value:number,onChange:(n:number)=>void,label:string}){
 return <div role="radiogroup" aria-label={label} className="flex items-center gap-1">
  {[1,2,3,4,5].map(n=><button key={n} type="button" role="radio" aria-checked={value===n} aria-label={`${n} estrela${n>1?'s':''}`} onClick={()=>onChange(n)}
   className="flex h-11 w-11 items-center justify-center rounded-full !bg-transparent hover:!bg-[#f4f9e8]">
   <Star aria-hidden="true" className={'h-7 w-7 '+(n<=value?'fill-[#f2b705] text-[#f2b705]':'text-[#c9c8d3]')}/></button>)}
  {value>0&&<span className="ml-1 text-sm font-semibold">{RATING_WORDS[value]}</span>}
 </div>
}

// Um cartão por avaliação pendente: aula (estrelas ou "não aconteceu") e acompanhamento do mês.
function ReviewCard({item,onDone}:{item:PendingReview,onDone:(msg:string)=>void}){
 const [rating,setRating]=useState(0),[comment,setComment]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[missed,setMissed]=useState(false)
 const first=item.professional_name.split(' ')[0]
 async function send(happened:boolean){setBusy(true);setError('')
  try{if(item.kind==='aula')await reviewSession(item.ref,happened,happened?rating:null,comment);else await reviewCoachingMonth(item.professional_id,rating,comment)
   onDone(happened?'Obrigado pela avaliação! Ela valida a aula e conta pontos para você e para '+first+'. 💚':`Avisamos ${first} que a aula não aconteceu.`)}
  catch(err){setError(errorText(err,'Não foi possível enviar.'))}finally{setBusy(false)}}
 const when=item.starts_at?`${dayLabel(spDay(item.starts_at))} às ${timeLabel(item.starts_at)}`:''
 return <section className={card+' space-y-3 border-[#f2b705] bg-[#fffbeb]'} aria-label={item.kind==='aula'?'Avaliar aula':'Avaliar acompanhamento do mês'}>
  <div><p className="text-lg font-extrabold">{item.kind==='aula'?`Como foi a aula com ${first}?`:`Como está o seu acompanhamento com ${first} neste mês?`}</p>
   <p className="text-sm text-[#626274]">{item.kind==='aula'?<>{item.title} · <span className="capitalize">{when}</span></>:'Treino, retorno, ajustes e atenção que você recebeu.'}</p></div>
  {!missed?<>
   <StarPicker value={rating} onChange={setRating} label="Sua nota"/>
   {rating>0&&<label className="block text-sm font-semibold">Quer contar mais? (opcional)<span className="flex items-start gap-2"><textarea className={field} rows={2} maxLength={500} value={comment} onChange={e=>setComment(e.target.value)} placeholder={rating>=4?'O que você mais gostou?':'O que pode melhorar?'}/>
    <VoiceButton label="Ditar o comentário" onText={s=>setComment(v=>appendSaid(v,s,500))}/></span></label>}
   <div className="flex flex-wrap gap-2"><Button type="button" disabled={busy||!rating} onClick={()=>void send(true)}>{busy?'Enviando…':'Enviar avaliação'}</Button>
    {item.kind==='aula'&&<Button type="button" variant="outline" disabled={busy} onClick={()=>setMissed(true)}>A aula não aconteceu</Button>}</div>
   <p className="text-xs text-[#626274]">Sua avaliação valida o serviço: conta pontos no ranking para você e para o profissional, e entra na nota dele.</p></>
  :<>
   <label className="block text-sm font-semibold">O que aconteceu? (opcional)<Input maxLength={300} value={comment} onChange={e=>setComment(e.target.value)} placeholder="Ex.: remarcamos, ninguém apareceu…"/></label>
   <div className="flex flex-wrap gap-2"><Button type="button" disabled={busy} onClick={()=>void send(false)}>{busy?'Enviando…':'Confirmar: não aconteceu'}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setMissed(false)}>Voltar</Button></div></>}
  {error&&<p role="alert" className="text-sm">{error}</p>}
 </section>
}

// Avaliações pendentes do aluno. Só aparece quando há algo a avaliar (ou o agradecimento).
export function PendingReviews({onChange}:{onChange?:()=>void}){
 const [list,setList]=useState<PendingReview[]>([]),[thanks,setThanks]=useState('')
 const load=useCallback(()=>{myPendingReviews().then(setList).catch(()=>setList([]))},[])
 useEffect(()=>{load()},[load])
 if(!list.length&&!thanks)return null
 return <div className="space-y-3">
  {thanks&&<p role="status" className="rounded-md bg-[#f4f9e8] p-2 text-sm font-semibold">{thanks}</p>}
  {list.slice(0,3).map(i=><ReviewCard key={i.kind+i.ref} item={i} onDone={msg=>{setThanks(msg);setList(l=>l.filter(x=>!(x.kind===i.kind&&x.ref===i.ref)));onChange?.()}}/>)}
 </div>
}

const priceText=(p:{price_cents:number|null})=>p.price_cents===null?'Valor a combinar':p.price_cents===0?'Gratuito':`${money(p.price_cents)}/mês`
const sessionsText=(p:{modality:Modality,sessions_month:number|null})=>p.modality==='offline'?'sem aulas':p.sessions_month?`${p.sessions_month} aula${p.sessions_month>1?'s':''} por mês`:''

// Linha do pacote em "Meu acompanhamento" do aluno.
export function packageLine(p:CoachingPackage){
 if(!p.modality)return null
 const m=MODALITIES[p.modality]
 return `${m.emoji} ${p.package_name||'Pacote '+m.label.toLowerCase()}`+(p.sessions_month?` · ${p.sessions_done} de ${p.sessions_month} aulas neste mês`:p.sessions_done?` · ${p.sessions_done} aula${p.sessions_done>1?'s':''} neste mês`:'')
}
export function useMyPackage(){
 const [pkg,setPkg]=useState<CoachingPackage|null>(null)
 useEffect(()=>{let live=true;coachingPackage(null).then(p=>{if(live)setPkg(p)}).catch(()=>undefined);return()=>{live=false}},[])
 return pkg
}

function PackageInfo({p}:{p:Pick<ProPackage,'name'|'modality'|'price_cents'|'sessions_month'|'description'>}){
 return <><span className="block font-bold">{p.name}</span>
  <span className="block text-sm">{MODALITIES[p.modality].emoji} {MODALITIES[p.modality].label}{sessionsText(p)?' · '+sessionsText(p):''} · <b>{priceText(p)}</b></span>
  {p.description&&<span className="block text-xs opacity-80">{p.description}</span>}</>
}

// Profissional: catálogo dos próprios pacotes (o que vende, por quanto). Os ativos aparecem na vitrine.
type Draft={id:string|null,name:string,modality:Modality,price:string,sessions:string,description:string,active:boolean}
export function ProPackages({embedded=false}:{embedded?:boolean}){
 const [list,setList]=useState<ProPackage[]|null>(null),[edit,setEdit]=useState<Draft|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[msg,setMsg]=useState('')
 const load=useCallback(()=>{listMyPackages().then(setList).catch(err=>{setList([]);setError(errorText(err,'Não foi possível carregar os pacotes.'))})},[])
 useEffect(()=>{load()},[load])
 async function save(){if(!edit)return
  const price=edit.price.trim()?parseMoney(edit.price):null
  if(edit.price.trim()&&price===null){setError('Confira o preço (ex.: 390,00) ou deixe em branco para "a combinar".');return}
  setBusy(true);setError('');setMsg('')
  try{await saveProPackage({id:edit.id,name:edit.name,modality:edit.modality,price_cents:price,sessions:edit.sessions.trim()?Number(edit.sessions):null,description:edit.description,active:edit.active})
   setMsg(edit.id?'Pacote atualizado. Os alunos nele já veem a mudança (a mensalidade não muda sozinha).':'Pacote criado. Ele já aparece na sua vitrine.');setEdit(null);load()}
  catch(err){setError(errorText(err,'Não foi possível salvar.'))}finally{setBusy(false)}}
 const startEdit=(p?:ProPackage)=>{setMsg('');setError('');setEdit(p?{id:p.package_id,name:p.name,modality:p.modality,price:p.price_cents===null?'':(p.price_cents/100).toFixed(2).replace('.',','),sessions:p.sessions_month?String(p.sessions_month):'',description:p.description??'',active:p.active}
  :{id:null,name:'',modality:'presencial',price:'',sessions:'',description:'',active:true})}
 return <section className="space-y-4" aria-label="Meus pacotes">
  {!embedded&&<h2 className="text-xl font-bold">Meus pacotes</h2>}
  <p className="text-sm text-[#626274]">Monte os pacotes que você vende: nome, tipo de atendimento, preço por mês e o que inclui. Os ativos aparecem na sua vitrine. Na ficha de cada aluno, você escolhe o pacote dele e pode ligar a mensalidade com o preço do pacote. Aula avulsa continua em Minha agenda → Serviços e valores.</p>
  {!edit&&<Button type="button" onClick={()=>startEdit()}>Novo pacote</Button>}
  {edit&&<div className={card+' space-y-3'}>
   <label className="block text-sm font-semibold">Nome do pacote<Input maxLength={60} value={edit.name} onChange={e=>setEdit({...edit,name:e.target.value})} placeholder="Ex.: Consultoria online, Personal 2x por semana"/></label>
   <fieldset><legend className="text-sm font-semibold">Tipo de atendimento</legend><div className="mt-1 grid gap-2 sm:grid-cols-2">{(Object.keys(MODALITIES) as Modality[]).map(k=><button key={k} type="button" aria-pressed={edit.modality===k} onClick={()=>setEdit({...edit,modality:k})}
    className={'rounded-[10px_22px_10px_22px] border p-3 text-left '+(edit.modality===k?'border-[#33325a] bg-[#33325a] !text-white':'border-[#dddee4] bg-white')}>
    <span className="block font-bold">{MODALITIES[k].emoji} {MODALITIES[k].label}</span><span className="block text-xs opacity-80">{MODALITIES[k].hint}</span></button>)}</div></fieldset>
   <div className="grid gap-2 sm:grid-cols-2">
    <label className="block text-sm font-semibold">Preço por mês (R$)<Input inputMode="decimal" value={edit.price} onChange={e=>setEdit({...edit,price:e.target.value})} placeholder="Em branco = a combinar"/></label>
    {edit.modality!=='offline'&&<label className="block text-sm font-semibold">Aulas por mês (opcional)<Input type="number" min={1} max={60} value={edit.sessions} onChange={e=>setEdit({...edit,sessions:e.target.value})} placeholder="Ex.: 8"/></label>}
   </div>
   <label className="block text-sm font-semibold">O que inclui (opcional)<textarea className={field} rows={2} maxLength={300} value={edit.description} onChange={e=>setEdit({...edit,description:e.target.value})} placeholder="Ex.: treino ajustado toda semana, check-in e WhatsApp"/></label>
   <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={edit.active} onChange={e=>setEdit({...edit,active:e.target.checked})}/>Ativo (aparece na vitrine e pode ser escolhido)</label>
   <div className="flex flex-wrap gap-2"><Button type="button" disabled={busy} onClick={()=>void save()}>{busy?'Salvando…':'Salvar pacote'}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setEdit(null)}>Cancelar</Button></div>
  </div>}
  {list===null?<p role="status">Carregando…</p>:!list.length&&!edit?<p className={card}>Você ainda não tem pacotes. Crie o primeiro, por exemplo "Personal presencial 2x por semana".</p>
   :<ul className="space-y-2">{list.map(p=><li key={p.package_id} className={card+' flex flex-wrap items-start justify-between gap-2'+(p.active?'':' opacity-60')}>
    <div className="min-w-0"><PackageInfo p={p}/><span className="block text-xs text-[#626274]">{p.active?'Ativo':'Desativado'} · {p.students} aluno{p.students===1?'':'s'} neste pacote</span></div>
    <Button type="button" variant="outline" onClick={()=>startEdit(p)}>Editar</Button></li>)}</ul>}
  {msg&&<p role="status" className="text-sm font-semibold text-[#3d5410]">{msg}</p>}
  {error&&<p role="alert" className="text-sm">{error}</p>}
 </section>
}

// Vitrine: pacotes ativos do profissional.
export function ShowcasePackages({pro}:{pro:string}){
 const [list,setList]=useState<ProPackage[]>([])
 useEffect(()=>{let live=true;packagesOf(pro).then(l=>{if(live)setList(l)}).catch(()=>undefined);return()=>{live=false}},[pro])
 if(!list.length)return null
 return <section className="space-y-2 rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4" aria-label="Pacotes">
  <h3 className="font-extrabold">Pacotes</h3>
  <ul className="grid gap-2 md:grid-cols-2">{list.map(p=><li key={p.package_id} className="rounded-md bg-slate-50 p-3"><PackageInfo p={p}/></li>)}</ul>
  <p className="text-xs text-[#626274]">Para contratar, peça para ser acompanhado e combine com o profissional pelas mensagens.</p>
 </section>
}

// Profissional: na ficha do aluno, escolhe um dos seus pacotes e, se quiser, liga a mensalidade.
export function PackageEditor({studentId,name,onPackages}:{studentId:string,name:string,onPackages?:()=>void}){
 const [pkg,setPkg]=useState<CoachingPackage|null|undefined>(undefined),[catalog,setCatalog]=useState<ProPackage[]>([]),[choice,setChoice]=useState(''),[note,setNote]=useState(''),[fee,setFee]=useState(false),[due,setDue]=useState('10')
 const [busy,setBusy]=useState(false),[msg,setMsg]=useState(''),[error,setError]=useState('')
 const load=useCallback(()=>{
  Promise.all([coachingPackage(studentId),listMyPackages()]).then(([p,c])=>{setPkg(p);setCatalog(c);setChoice(p?.package_id??'');setNote(p?.note??'');setFee(false)})
   .catch(err=>{setPkg(null);setError(errorText(err,'Não foi possível carregar o pacote.'))})},[studentId])
 useEffect(()=>{load()},[load])
 const picked=catalog.find(c=>c.package_id===choice)
 async function save(remove=false){setBusy(true);setError('');setMsg('')
  try{await assignCoachingPackage({student:studentId,package:remove?null:choice||null,note,feeDueDay:!remove&&fee?Number(due):null})
   setMsg(remove?'Pacote retirado.':fee?'Pacote salvo e mensalidade ligada com o preço do pacote.':'Pacote salvo. O aluno já vê em "Meu acompanhamento".');load()}
  catch(err){setError(errorText(err,'Não foi possível salvar.'))}finally{setBusy(false)}}
 if(pkg===undefined)return <p role="status">Carregando…</p>
 const first=name.split(' ')[0]
 const options=catalog.filter(c=>c.active||c.package_id===pkg?.package_id)
 return <section className={card+' space-y-3'} aria-label="Pacote do aluno">
  <h3 className="font-extrabold">Pacote de {first}</h3>
  {pkg?.modality&&<p className="text-sm font-semibold">Atual: {packageLine(pkg)}{pkg.price_cents!==null?` · ${priceText(pkg)}`:''}</p>}
  {!options.length?<p className="text-sm">Você ainda não criou pacotes. Crie em <b>Meus pacotes</b> (nome, tipo, preço e o que inclui) e volte aqui para escolher.
   {onPackages&&<Button type="button" variant="outline" className="ml-2" onClick={onPackages}>Abrir Meus pacotes</Button>}</p>
  :<div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Pacotes">{options.map(c=><button key={c.package_id} type="button" role="radio" aria-checked={choice===c.package_id} onClick={()=>setChoice(c.package_id)}
    className={'rounded-[10px_22px_10px_22px] border p-3 text-left '+(choice===c.package_id?'border-[#33325a] bg-[#33325a] !text-white':'border-[#dddee4] bg-white')}><PackageInfo p={c}/></button>)}</div>}
  {choice&&<label className="block text-sm font-semibold">Observação para {first} (opcional)<Input maxLength={300} value={note} onChange={e=>setNote(e.target.value)} placeholder="Ex.: terças e quintas às 7h na academia"/></label>}
  {picked&&(picked.price_cents??0)>=1000&&<div className="flex flex-wrap items-center gap-2 text-sm"><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={fee} onChange={e=>setFee(e.target.checked)}/>Cobrar a mensalidade de {money(picked.price_cents??0)} pelo app</label>
   {fee&&<label className="flex items-center gap-1">vence todo dia<Input className="w-20" type="number" min={1} max={28} value={due} onChange={e=>setDue(e.target.value)}/></label>}</div>}
  <div className="flex flex-wrap gap-2"><Button type="button" disabled={busy||!choice} onClick={()=>void save()}>{busy?'Salvando…':'Salvar pacote'}</Button>
   {pkg?.modality&&<Button type="button" variant="outline" disabled={busy} onClick={()=>void save(true)}>Tirar pacote</Button>}</div>
  {pkg&&<p className="text-sm text-[#626274]">Neste mês: {pkg.sessions_done} aula{pkg.sessions_done===1?'':'s'} concluída{pkg.sessions_done===1?'':'s'}{pkg.sessions_month?` de ${pkg.sessions_month}`:''}, {pkg.sessions_reviewed} avaliada{pkg.sessions_reviewed===1?'':'s'} por {first}
   {pkg.modality&&pkg.modality!=='presencial'?` · acompanhamento do mês: ${pkg.month_rating?'★'.repeat(pkg.month_rating):'ainda não avaliado (o app pede a partir do dia 20)'}`:''}.</p>}
  <p className="text-xs text-[#626274]">Só contam pontos as aulas que você marcar como concluídas <b>e</b> que o aluno avaliar. Nos pacotes semipresencial, online e offline, a avaliação do mês também vale 1 serviço.</p>
  {msg&&<p role="status" className="text-sm font-semibold text-[#3d5410]">{msg}</p>}
  {error&&<p role="alert" className="text-sm">{error}</p>}
 </section>
}

// ===================== Painel do profissional (fase 3) =====================
const stars=(n:number|null)=>n?'★'.repeat(n)+'☆'.repeat(5-n):''
const pill='rounded-full px-2 py-0.5 text-xs font-bold'

// Aulas que já passaram: marcar concluída ou faltou (com o que o aluno disse) e as que esperam a avaliação do aluno.
export function SessionsToClose({onChanged,compact=false}:{onChanged?:()=>void,compact?:boolean}){
 const [list,setList]=useState<SessionToClose[]|null>(null),[busy,setBusy]=useState(''),[error,setError]=useState('')
 const load=useCallback(()=>{proSessionsToClose().then(setList).catch(()=>setList([]))},[])
 useEffect(()=>{load()},[load])
 async function close(id:string,status:'concluido'|'faltou'){setBusy(id);setError('')
  try{await proSetAppointment(id,status);load();onChanged?.()}catch(err){setError(errorText(err,'Não foi possível atualizar a aula.'))}finally{setBusy('')}}
 if(list===null)return compact?null:<p role="status">Carregando…</p>
 const open=list.filter(x=>x.status==='confirmado'),waiting=list.filter(x=>x.status==='concluido')
 if(compact&&!open.length)return null
 return <section className={card+' space-y-3'+(open.length?' border-[#f2b705] bg-[#fffbeb]':'')} aria-label="Aulas para fechar">
  <h3 className="font-extrabold">{open.length?`${open.length} aula${open.length>1?'s':''} para fechar`:'Aulas fechadas'}</h3>
  {open.length>0?<p className="text-sm text-[#626274]">Marque como concluída (conta nos pontos quando o aluno avaliar) ou faltou.</p>:!compact&&<p className="text-sm">Nenhuma aula esperando por você. 👍</p>}
  <ul className="space-y-2">{open.slice(0,compact?3:50).map(x=><li key={x.appointment_id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-white p-2 text-sm">
   <span><b>{x.student_name}</b> · {x.service_name} · <span className="capitalize">{dayLabel(spDay(x.starts_at))} {timeLabel(x.starts_at)}</span>
    {x.review_happened===true&&<span className="block text-xs text-[#3d5410]">Aluno avaliou: <span className="text-[#c99600]">{stars(x.review_rating)}</span>{x.review_comment?` · “${x.review_comment}”`:''}</span>}
    {x.review_happened===false&&<span className="block text-xs font-semibold text-[#9a3412]">⚠ O aluno disse que a aula não aconteceu{x.review_comment?`: “${x.review_comment}”`:'.'}</span>}</span>
   <span className="flex gap-2"><Button type="button" disabled={!!busy} onClick={()=>void close(x.appointment_id,'concluido')}>Concluída</Button><Button type="button" variant="outline" disabled={!!busy} onClick={()=>void close(x.appointment_id,'faltou')}>Faltou</Button></span></li>)}</ul>
  {compact&&open.length>3&&<p className="text-xs">E mais {open.length-3} em Pacotes e acompanhamento.</p>}
  {!compact&&waiting.length>0&&<details><summary className="min-h-11 cursor-pointer py-2 text-sm font-bold">{waiting.length} concluída{waiting.length>1?'s':''} esperando a avaliação do aluno</summary>
   <ul className="space-y-1 text-sm">{waiting.map(x=><li key={x.appointment_id}>{x.student_name} · {x.service_name} · <span className="capitalize">{dayLabel(spDay(x.starts_at))}</span></li>)}</ul>
   <p className="text-xs text-[#626274]">O app pede a avaliação ao aluno. Se quiser, lembre-o pelas mensagens: sem a avaliação, a aula não conta pontos.</p></details>}
  {error&&<p role="alert" className="text-sm">{error}</p>}
 </section>
}

// Um cartão por aluno ativo: pacote, aulas do mês, avaliações e mensalidade.
export function CoachingBoard({onStudent}:{onStudent?:(id:string)=>void}){
 const [rows,setRows]=useState<StudentOverview[]|null>(null),[v,setV]=useState(0),[error,setError]=useState('')
 useEffect(()=>{proCoachingOverview().then(setRows).catch(err=>{setRows([]);setError(errorText(err,'Não foi possível carregar o painel.'))})},[v])
 const total=(rows??[]).reduce((a,r)=>({done:a.done+r.sessions_done,rev:a.rev+r.sessions_reviewed,nopkg:a.nopkg+(r.package_id||r.modality?0:1),late:a.late+(r.late_charges?1:0)}),{done:0,rev:0,nopkg:0,late:0})
 return <div className="space-y-4">
  <SessionsToClose onChanged={()=>setV(n=>n+1)}/>
  {rows===null?<p role="status">Carregando…</p>:!rows.length?<p className={card}>{error||'Você ainda não tem alunos ativos.'}</p>:<>
   <div className="grid gap-2 sm:grid-cols-4">{[[`${rows.length}`,'alunos ativos'],[`${total.done}`,'aulas concluídas no mês'],[`${total.rev}`,'avaliadas (contam pontos)'],[`${total.nopkg}`,'sem pacote']].map(([n,l])=>
    <div key={l} className={card+' text-center'}><p className="text-2xl font-extrabold">{n}</p><p className="text-xs text-[#626274]">{l}</p></div>)}</div>
   <ul className="grid gap-3 md:grid-cols-2">{rows.map(r=>{const m=r.modality?MODALITIES[r.modality]:null
    return <li key={r.student_id} className={card+' space-y-2'}>
     <div className="flex items-start justify-between gap-2"><p className="font-extrabold">{r.student_name}</p>{r.last_rating!==null&&<span className="text-sm text-[#c99600]" aria-label={`Última nota ${r.last_rating}`}>{stars(r.last_rating)}</span>}</div>
     <p className="text-sm">{m?<>{m.emoji} {r.package_name||m.label}</>:<span className="text-[#9a3412]">Sem pacote</span>}</p>
     {r.modality!=='offline'&&<p className="text-sm">Aulas no mês: <b>{r.sessions_done}{r.sessions_month?` de ${r.sessions_month}`:''}</b> · {r.sessions_reviewed} avaliada{r.sessions_reviewed===1?'':'s'}</p>}
     {r.modality&&r.modality!=='presencial'&&<p className="text-sm">Acompanhamento do mês: {r.month_rating?<span className="text-[#c99600]">{stars(r.month_rating)}</span>:'ainda não avaliado'}</p>}
     <div className="flex flex-wrap gap-1">
      {r.to_close>0&&<span className={pill+' bg-amber-100 text-amber-900'}>{r.to_close} para fechar</span>}
      {r.awaiting_review>0&&<span className={pill+' bg-slate-100'}>{r.awaiting_review} esperando avaliação</span>}
      {r.missed_reported>0&&<span className={pill+' bg-red-100 text-red-900'}>{r.missed_reported} “não aconteceu”</span>}
      {r.late_charges>0&&<span className={pill+' bg-red-100 text-red-900'}>mensalidade atrasada</span>}
     </div>
     {onStudent&&<Button type="button" variant="outline" onClick={()=>onStudent(r.student_id)}>{r.package_id||r.modality?'Abrir ficha':'Escolher pacote'}</Button>}
    </li>})}</ul>
   {total.late>0&&<p className="text-xs text-[#626274]">Mensalidades: veja e cobre em Check-ins e mensalidades.</p>}
  </>}
 </div>
}

// Tela do profissional: acompanhamento do mês + catálogo de pacotes.
export function ProCoaching({onStudent}:{onStudent?:(id:string)=>void}){
 const [tab,setTab]=useState<'painel'|'pacotes'>('painel')
 return <section className="space-y-4" aria-label="Pacotes e acompanhamento">
  <h2 className="text-xl font-bold">Pacotes e acompanhamento</h2>
  <div className="flex flex-wrap gap-2" role="tablist">{([['painel','Acompanhamento do mês'],['pacotes','Meus pacotes']] as const).map(([k,l])=>
   <Button key={k} type="button" role="tab" aria-selected={tab===k} variant={tab===k?'default':'outline'} onClick={()=>setTab(k)}>{l}</Button>)}</div>
  {tab==='painel'?<CoachingBoard onStudent={onStudent}/>:<ProPackages embedded/>}
 </section>
}
