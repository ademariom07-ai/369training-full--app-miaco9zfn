import React,{useCallback,useEffect,useMemo,useState} from 'react'
import {CalendarClock,Columns3,List,MessageCircle,Phone,Plus,Search,StickyNote,UserRound} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {SMART,STATUSES,adminCrmList,adminCrmSave,countLists,crmDelete,crmEvents,crmList,crmLog,crmSave,eventLabels,fieldsFor,firstName,fromLocalInput,notesLabel,originLabels,
 parseTags,segmentLabels,smartLabels,statusLabels,toLocalInput,whatsappUrl,type AdminContact,type AdminSegment,type AdminStatus,type Contact,type ContactInput,type CrmEvent,type CrmStatus} from '@/lib/supabase/crm'

const errorText=(err:unknown,fallback:string)=>err instanceof Error&&err.message?err.message:fallback
const card='rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4'
const field='mt-1 block min-h-11 w-full rounded-md border border-[#dddee4] bg-white px-2'
const pill=(on:boolean)=>'min-h-11 rounded-[8px_16px_8px_16px] border px-3 text-sm font-semibold '+(on?'border-[#33325a] bg-[#33325a] !text-white':'border-[#dddee4] bg-white text-[#33325a]')
const statusColor:Record<AdminStatus,string>={novo:'bg-sky-100 text-sky-900',em_contato:'bg-amber-100 text-amber-900',ativo:'bg-[#e6f2c8] text-[#33325a]',inativo:'bg-slate-200 text-slate-700',risco:'bg-red-100 text-red-900'}
const fmtDate=(iso:string|null)=>iso?new Date(iso).toLocaleDateString('pt-BR'):''
const fmtDateTime=(iso:string|null)=>iso?new Date(iso).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):''
const ago=(day:string|null)=>{if(!day)return 'nunca';const d=Math.floor((Date.now()-Date.parse(day+'T12:00:00'))/86400000);return d<=0?'hoje':d===1?'ontem':`há ${d} dias`}

const empty=(status:CrmStatus='novo'):ContactInput=>({id:null,name:'',phone:'',email:'',status,tags:[],fields:{},notes:'',birthday:null,due_day:null,next_followup_at:null,followup_note:''})
const toInput=(c:Contact):ContactInput=>({id:c.id,name:c.name,phone:c.phone||'',email:c.email||'',status:c.status,tags:c.tags,fields:c.fields,notes:c.notes,birthday:c.birthday,due_day:c.due_day,next_followup_at:c.next_followup_at,followup_note:c.followup_note})

function ContactEditor({value,specialty,onSaved,onCancel}:{value:ContactInput,specialty?:string|null,onSaved:()=>void,onCancel:()=>void}){
 const [c,setC]=useState(value),[tags,setTags]=useState(value.tags.join(', ')),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const set=<K extends keyof ContactInput>(k:K,v:ContactInput[K])=>setC(x=>({...x,[k]:v}))
 async function save(){setBusy(true);setError('');try{await crmSave({...c,tags:parseTags(tags)});onSaved()}catch(err){setError(errorText(err,'Não foi possível salvar o contato.'))}finally{setBusy(false)}}
 return <form className={card+' space-y-3'} aria-label={c.id?'Editar contato':'Novo contato'} onSubmit={e=>{e.preventDefault();void save()}}>
  <h3 className="text-lg font-extrabold">{c.id?'Editar contato':'Novo contato'}</h3>
  <div className="grid gap-2 sm:grid-cols-2">
   <label className="text-sm font-semibold">Nome<Input required maxLength={120} value={c.name} onChange={e=>set('name',e.target.value)}/></label>
   <label className="text-sm font-semibold">Situação<select className={field} value={c.status} onChange={e=>set('status',e.target.value as CrmStatus)}>{STATUSES.map(s=><option key={s} value={s}>{statusLabels[s]}</option>)}</select></label>
   <label className="text-sm font-semibold">Celular (WhatsApp)<Input type="tel" inputMode="tel" maxLength={20} placeholder="(11) 98765-4321" value={c.phone} onChange={e=>set('phone',e.target.value)}/></label>
   <label className="text-sm font-semibold">E-mail<Input type="email" maxLength={254} value={c.email} onChange={e=>set('email',e.target.value)}/></label>
   {fieldsFor(specialty).map(f=><label key={f.key} className="text-sm font-semibold">{f.label}
    {f.type==='select'?<select className={field} value={c.fields[f.key]||''} onChange={e=>set('fields',{...c.fields,[f.key]:e.target.value})}><option value="">—</option>{f.options!.map(o=><option key={o}>{o}</option>)}</select>
     :<Input type={f.type==='date'?'date':'text'} inputMode={f.type==='number'?'numeric':undefined} maxLength={f.type==='text'?f.max:10} value={c.fields[f.key]||''}
       onChange={e=>{const v=f.type==='number'?e.target.value.replace(/\D/g,'').slice(0,4):e.target.value;set('fields',{...c.fields,[f.key]:f.type==='number'&&v&&f.max&&Number(v)>f.max?String(f.max):v})}}/>}</label>)}
   <label className="text-sm font-semibold">Aniversário<Input type="date" value={c.birthday||''} onChange={e=>set('birthday',e.target.value||null)}/></label>
   <label className="text-sm font-semibold">Dia de vencimento da mensalidade<Input inputMode="numeric" maxLength={2} placeholder="Ex.: 10" value={c.due_day??''} onChange={e=>{const n=Number(e.target.value.replace(/\D/g,''));set('due_day',n>=1&&n<=31?n:null)}}/></label>
   <label className="text-sm font-semibold">Próximo retorno (com aviso no celular)<Input type="datetime-local" value={toLocalInput(c.next_followup_at)} onChange={e=>set('next_followup_at',fromLocalInput(e.target.value))}/></label>
   <label className="text-sm font-semibold">Lembrete do retorno<Input maxLength={200} placeholder="Ex.: oferecer o pacote trimestral" value={c.followup_note} onChange={e=>set('followup_note',e.target.value)}/></label>
  </div>
  <label className="block text-sm font-semibold">Etiquetas (separadas por vírgula)<Input maxLength={300} placeholder="Ex.: indicação, pacote mensal" value={tags} onChange={e=>setTags(e.target.value)}/></label>
  <label className="block text-sm font-semibold">{notesLabel(specialty)}<textarea className="mt-1 w-full rounded-md border border-[#dddee4] p-2" rows={3} maxLength={4000} value={c.notes} onChange={e=>set('notes',e.target.value)}/></label>
  {error&&<p role="alert">{error}</p>}
  <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>Salvar</Button><Button type="button" variant="outline" onClick={onCancel}>Cancelar</Button></div>
 </form>
}

function History({contact,onChanged}:{contact:Contact,onChanged:()=>void}){
 const [events,setEvents]=useState<CrmEvent[]|null>(null),[note,setNote]=useState(''),[kind,setKind]=useState<CrmEvent['kind']>('nota'),[error,setError]=useState('')
 const load=useCallback(()=>{crmEvents(contact.id).then(setEvents).catch(err=>setError(errorText(err,'Não foi possível carregar o histórico.')))},[contact.id])
 useEffect(load,[load])
 async function add(){try{await crmLog(contact.id,kind,note);setNote('');load();onChanged()}catch(err){setError(errorText(err,'Não foi possível registrar.'))}}
 return <div className="space-y-2 border-t border-[#ececf1] pt-3">
  <form className="flex flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault();void add()}}>
   <label className="text-sm font-semibold">Registrar<select className={field} value={kind} onChange={e=>setKind(e.target.value as CrmEvent['kind'])}>{(Object.keys(eventLabels) as CrmEvent['kind'][]).map(k=><option key={k} value={k}>{eventLabels[k]}</option>)}</select></label>
   <label className="min-w-48 flex-1 text-sm font-semibold">O que aconteceu<Input maxLength={1000} value={note} onChange={e=>setNote(e.target.value)}/></label>
   <Button type="submit">Registrar</Button></form>
  {error&&<p role="alert">{error}</p>}
  {events===null?<p role="status">Carregando…</p>:events.length===0?<p className="text-sm text-[#626274]">Nenhum registro ainda.</p>:
   <ul className="space-y-1 text-sm">{events.map(e=><li key={e.id}><b>{eventLabels[e.kind]}</b> · {fmtDateTime(e.created_at)}{e.note&&<> — {e.note}</>}</li>)}</ul>}
 </div>
}

function ContactCard({c,specialty,open,onToggle,onEdit,onChat,onChanged,onStatus}:{c:Contact,specialty?:string|null,open:boolean,onToggle:()=>void,onEdit:()=>void,onChat?:(id:string)=>void,onChanged:()=>void,onStatus:(s:CrmStatus)=>void}){
 const wa=whatsappUrl(c.phone,`Olá, ${firstName(c.name)}! Tudo bem?`)
 const facts=fieldsFor(specialty).filter(f=>c.fields[f.key]).map(f=>`${f.label}: ${c.fields[f.key]}`)
 return <article className="space-y-2 rounded-[10px_22px_10px_22px] border border-[#dddee4] bg-white p-3" id={'crm-'+c.id}>
  <div className="flex flex-wrap items-start justify-between gap-2">
   <button type="button" className="min-h-11 text-left" onClick={onToggle} aria-expanded={open}><span className="block font-extrabold">{c.name}</span>
    <span className="text-xs text-[#626274]">{originLabels[c.origin]}{c.linked&&<> · último treino {ago(c.last_activity)}</>}{c.next_appointment&&<> · próximo atendimento {fmtDateTime(c.next_appointment)}</>}</span></button>
   <select aria-label={'Situação de '+c.name} className={'min-h-9 rounded-full px-2 text-xs font-bold '+statusColor[c.status]} value={c.status} onChange={e=>onStatus(e.target.value as CrmStatus)}>{STATUSES.map(s=><option key={s} value={s}>{statusLabels[s]}</option>)}</select>
  </div>
  {(c.lists.length>0||c.tags.length>0)&&<div className="flex flex-wrap gap-1">{c.lists.map(l=><span key={l} className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900">{smartLabels[l]}</span>)}{c.tags.map(t=><span key={t} className="rounded-full bg-[#f4f9e8] px-2 py-0.5 text-xs font-semibold">{t}</span>)}</div>}
  {c.next_followup_at&&<p className="flex items-center gap-1 text-sm font-semibold"><CalendarClock aria-hidden="true" className="h-4 w-4 text-[#6a8a27]"/>Retorno {fmtDateTime(c.next_followup_at)}{c.followup_note&&<> · {c.followup_note}</>}</p>}
  <div className="flex flex-wrap gap-2">
   {wa&&<a className="inline-flex min-h-11 items-center gap-1 rounded-[8px_16px_8px_16px] bg-[#25d366] px-3 text-sm font-semibold !text-white" href={wa} target="_blank" rel="noreferrer" onClick={()=>{void crmLog(c.id,'whatsapp','Abriu o WhatsApp').then(onChanged).catch(()=>{})}}><MessageCircle aria-hidden="true" className="h-4 w-4"/>WhatsApp</a>}
   {c.phone&&<a className="inline-flex min-h-11 items-center gap-1 rounded-[8px_16px_8px_16px] border border-[#dddee4] px-3 text-sm font-semibold" href={'tel:'+c.phone.replace(/[^\d+]/g,'')} onClick={()=>{void crmLog(c.id,'ligacao','').then(onChanged).catch(()=>{})}}><Phone aria-hidden="true" className="h-4 w-4"/>Ligar</a>}
   {c.student_id&&onChat&&<Button type="button" variant="outline" onClick={()=>onChat(c.student_id!)}>Mensagem no app</Button>}
   <Button type="button" variant="outline" onClick={onEdit}>Editar</Button>
   <Button type="button" variant="outline" onClick={onToggle}><StickyNote aria-hidden="true" className="mr-1 h-4 w-4"/>{open?'Fechar':'Histórico'}</Button>
  </div>
  {open&&<>{(facts.length>0||c.notes||c.birthday||c.due_day||c.email)&&<div className="space-y-1 text-sm">{facts.length>0&&<p>{facts.join(' · ')}</p>}
   {(c.email||c.birthday||c.due_day)&&<p className="text-[#626274]">{[c.email,c.birthday&&`Aniversário ${new Date(c.birthday+'T12:00:00').toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'})}`,c.due_day&&`Vence todo dia ${c.due_day}`,c.last_assessment&&`Última avaliação ${fmtDate(c.last_assessment+'T12:00:00')}`].filter(Boolean).join(' · ')}</p>}
   {c.notes&&<p className="whitespace-pre-wrap rounded-md bg-[#f7f6f2] p-2">{c.notes}</p>}</div>}
   <History contact={c} onChanged={onChanged}/>
   {!c.student_id&&<button type="button" className="text-sm text-red-700 underline" onClick={()=>{if(window.confirm(`Apagar ${c.name} do seu CRM?`))void crmDelete(c.id).then(onChanged).catch(()=>{})}}>Apagar contato</button>}</>}
 </article>
}

export default function ProCrm({owner,specialty,onChat}:{owner:string,specialty?:string|null,onChat?:(studentId:string)=>void}){
 const [list,setList]=useState<Contact[]|null>(null),[filter,setFilter]=useState<string>('todos'),[query,setQuery]=useState(''),[mode,setMode]=useState<'lista'|'funil'>('lista')
 const [edit,setEdit]=useState<ContactInput|null>(null),[open,setOpen]=useState<string|null>(null),[error,setError]=useState('')
 const load=useCallback(()=>{crmList().then(setList).catch(err=>setError(errorText(err,'Não foi possível carregar os contatos.')))},[])
 useEffect(()=>{
  load()
  // Aviso de retorno no celular abre o contato (?crm=<id>).
  try{const u=new URL(window.location.href),id=u.searchParams.get('crm');if(id){setOpen(id);setFilter('todos');u.searchParams.delete('crm');window.history.replaceState(null,'',u.pathname+u.search+u.hash)}}catch{/* sem endereço */}
 },[owner,load])
 useEffect(()=>{if(open&&list)document.getElementById('crm-'+open)?.scrollIntoView({block:'center'})},[open,list])
 const counts=useMemo(()=>countLists(list||[]),[list])
 const shown=useMemo(()=>{const q=query.trim().toLowerCase();return (list||[]).filter(c=>(filter==='todos'||c.status===filter||c.lists.includes(filter as never))
  &&(!q||c.name.toLowerCase().includes(q)||(c.email||'').includes(q)||(c.phone||'').includes(q)||c.tags.some(t=>t.toLowerCase()===q)))},[list,filter,query])
 async function setStatus(c:Contact,status:CrmStatus){try{await crmSave({...toInput(c),status});load()}catch(err){setError(errorText(err,'Não foi possível salvar.'))}}
 if(edit)return <ContactEditor value={edit} specialty={specialty} onCancel={()=>setEdit(null)} onSaved={()=>{setEdit(null);load()}}/>
 const cardOf=(c:Contact)=><ContactCard key={c.id} c={c} specialty={specialty} open={open===c.id} onToggle={()=>setOpen(open===c.id?null:c.id)} onEdit={()=>setEdit(toInput(c))} onChat={onChat} onChanged={load} onStatus={s=>void setStatus(c,s)}/>
 return <section className="space-y-4" aria-label="CRM">
  <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-bold">CRM — meus contatos</h2>
   <div className="flex gap-2"><Button type="button" variant="outline" aria-pressed={mode==='funil'} onClick={()=>setMode(mode==='lista'?'funil':'lista')}>{mode==='lista'?<><Columns3 aria-hidden="true" className="mr-1 h-4 w-4"/>Funil</>:<><List aria-hidden="true" className="mr-1 h-4 w-4"/>Lista</>}</Button>
    <Button type="button" onClick={()=>setEdit(empty())}><Plus aria-hidden="true" className="mr-1 h-4 w-4"/>Novo contato</Button></div></div>
  <p className="text-sm text-[#626274]">Seus alunos vinculados e quem agendou com você entram sozinhos. Cadastre também interessados de fora do app. Só você vê estes dados.</p>
  {error&&<p role="alert">{error}</p>}
  <div className="flex flex-wrap gap-2" role="group" aria-label="Listas inteligentes">{SMART.map(l=><button key={l} type="button" aria-pressed={filter===l} className={pill(filter===l)} onClick={()=>setFilter(filter===l?'todos':l)}>{smartLabels[l]} ({counts[l]||0})</button>)}</div>
  {mode==='lista'&&<div className="flex flex-wrap gap-2" role="group" aria-label="Situação">{(['todos',...STATUSES] as string[]).map(s=><button key={s} type="button" aria-pressed={filter===s} className={pill(filter===s)} onClick={()=>setFilter(s)}>{s==='todos'?'Todos':statusLabels[s as CrmStatus]} ({counts[s]||0})</button>)}</div>}
  <label className="relative block"><span className="sr-only">Buscar</span><Search aria-hidden="true" className="absolute left-3 top-3 h-5 w-5 text-[#626274]"/><Input className="pl-10" placeholder="Buscar por nome, telefone, e-mail ou etiqueta" value={query} onChange={e=>setQuery(e.target.value)}/></label>
  {list===null?<p role="status">Carregando…</p>:shown.length===0?<div className={card+' text-center'}><UserRound aria-hidden="true" className="mx-auto h-8 w-8 text-[#6a8a27]"/><p className="mt-2">Nenhum contato nesta lista.</p></div>
   :mode==='lista'?<div className="space-y-2">{shown.map(cardOf)}</div>
   :<div className="flex gap-3 overflow-x-auto pb-2">{STATUSES.map(s=><div key={s} className="w-72 shrink-0 space-y-2 rounded-[12px_24px_12px_24px] bg-[#f4f4f7] p-2"><h3 className="px-1 font-extrabold">{statusLabels[s]} ({shown.filter(c=>c.status===s).length})</h3>{shown.filter(c=>c.status===s).map(cardOf)}</div>)}</div>}
 </section>
}

// ADMIN -----------------------------------------------------------------------------------------------------
const ADMIN_STATUSES:AdminStatus[]=['novo','em_contato','ativo','inativo','risco']
const tierNames:Record<string,string>={gratis:'Grátis',basico:'Básico',pro:'Pro',premium:'Premium',pro_parceiro:'Pro Parceiro'}
const sourceNames:Record<string,string>={teste:'teste',assinatura:'assinatura',vinculo:'vínculo',escolhido:'escolhido',gratis:'sem plano',admin:'admin'}

function AdminRow({c,onSaved}:{c:AdminContact,onSaved:()=>void}){
 const [open,setOpen]=useState(false),[status,setStatus]=useState(c.status),[tags,setTags]=useState(c.tags.join(', ')),[notes,setNotes]=useState(c.notes),[fu,setFu]=useState(toLocalInput(c.next_followup_at)),[msg,setMsg]=useState('')
 const wa=whatsappUrl(c.phone,`Olá, ${firstName(c.name)}! Aqui é da equipe 369 WELLNESS.`)
 async function save(){setMsg('');try{await adminCrmSave({user_id:c.user_id,status,tags:parseTags(tags),notes,next_followup_at:fromLocalInput(fu)});setMsg('Salvo.');onSaved()}catch(err){setMsg(errorText(err,'Não foi possível salvar.'))}}
 return <article className="space-y-2 rounded-[10px_22px_10px_22px] border border-[#dddee4] bg-white p-3">
  <div className="flex flex-wrap items-start justify-between gap-2"><button type="button" className="min-h-11 text-left" aria-expanded={open} onClick={()=>setOpen(!open)}>
   <span className="block font-extrabold">{c.name||'Sem nome'} <span className="text-sm font-semibold text-[#626274]">· {c.role==='aluno'?'Aluno':c.approved?'Parceiro':'Parceiro pendente'}</span></span>
   <span className="text-xs text-[#626274]">{tierNames[c.tier]??c.tier} ({sourceNames[c.source]??c.source}){c.source==='teste'&&c.trial_ends_at&&<> até {fmtDate(c.trial_ends_at)}</>}{c.source==='assinatura'&&c.valid_until&&<> até {fmtDate(c.valid_until)}</>} · último acesso {c.last_sign_in_at?fmtDate(c.last_sign_in_at):'nunca'} · {c.active_links} vínculo(s)</span></button>
   <span className={'rounded-full px-2 py-1 text-xs font-bold '+statusColor[c.status]}>{statusLabels[c.status]}</span></div>
  {c.next_followup_at&&<p className="text-sm font-semibold">Retorno {fmtDateTime(c.next_followup_at)}</p>}
  <div className="flex flex-wrap gap-2">{wa&&<a className="inline-flex min-h-11 items-center gap-1 rounded-[8px_16px_8px_16px] bg-[#25d366] px-3 text-sm font-semibold !text-white" href={wa} target="_blank" rel="noreferrer"><MessageCircle aria-hidden="true" className="h-4 w-4"/>WhatsApp</a>}
   {c.email&&<a className="inline-flex min-h-11 items-center rounded-[8px_16px_8px_16px] border border-[#dddee4] px-3 text-sm font-semibold" href={'mailto:'+c.email}>E-mail</a>}
   <Button type="button" variant="outline" onClick={()=>setOpen(!open)}>{open?'Fechar':'Anotar'}</Button></div>
  {open&&<form className="space-y-2 border-t border-[#ececf1] pt-3" onSubmit={e=>{e.preventDefault();void save()}}>
   <p className="text-sm text-[#626274]">{c.email}{c.phone&&<> · {c.phone}</>} · conta criada em {fmtDate(c.created_at)}</p>
   <div className="grid gap-2 sm:grid-cols-3"><label className="text-sm font-semibold">Situação<select className={field} value={status} onChange={e=>setStatus(e.target.value as AdminStatus)}>{ADMIN_STATUSES.map(s=><option key={s} value={s}>{statusLabels[s]}</option>)}</select></label>
    <label className="text-sm font-semibold">Próximo retorno<Input type="datetime-local" value={fu} onChange={e=>setFu(e.target.value)}/></label>
    <label className="text-sm font-semibold">Etiquetas<Input maxLength={300} value={tags} onChange={e=>setTags(e.target.value)}/></label></div>
   <label className="block text-sm font-semibold">Observações da equipe<textarea className="mt-1 w-full rounded-md border border-[#dddee4] p-2" rows={3} maxLength={4000} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
   <div className="flex items-center gap-3"><Button type="submit">Salvar</Button>{msg&&<span role="status" className="text-sm">{msg}</span>}</div></form>}
 </article>
}

export function AdminCrm({owner}:{owner:string}){
 const [segment,setSegment]=useState<AdminSegment>('todos'),[query,setQuery]=useState(''),[typed,setTyped]=useState(''),[list,setList]=useState<AdminContact[]|null>(null),[error,setError]=useState('')
 const load=useCallback(()=>{setError('');adminCrmList(segment,query).then(setList).catch(err=>setError(errorText(err,'Não foi possível carregar.')))},[segment,query])
 useEffect(load,[owner,load])
 return <section className="space-y-4" aria-label="CRM da plataforma"><h2 className="text-xl font-bold">CRM da plataforma</h2>
  <p className="text-sm text-[#626274]">Alunos e parceiros com plano, teste, último acesso e vínculos. Anote, marque retornos (com aviso no celular) e fale pelo WhatsApp.</p>
  <div className="flex flex-wrap gap-2" role="group" aria-label="Segmentos">{(Object.keys(segmentLabels) as AdminSegment[]).map(s=><button key={s} type="button" aria-pressed={segment===s} className={pill(segment===s)} onClick={()=>{setList(null);setSegment(s)}}>{segmentLabels[s]}</button>)}</div>
  <form className="flex gap-2" onSubmit={e=>{e.preventDefault();setList(null);setQuery(typed.trim())}}><Input placeholder="Nome ou e-mail" value={typed} onChange={e=>setTyped(e.target.value)}/><Button type="submit">Buscar</Button></form>
  {error&&<p role="alert">{error}</p>}
  {list===null?<p role="status">Carregando…</p>:list.length===0?<p>Ninguém neste segmento.</p>:<><p className="text-sm text-[#626274]">{list.length} conta(s){list.length>=300&&' (mostrando as primeiras 300)'}</p><div className="space-y-2">{list.map(c=><AdminRow key={c.user_id+c.status+c.notes+c.next_followup_at} c={c} onSaved={load}/>)}</div></>}
 </section>
}
