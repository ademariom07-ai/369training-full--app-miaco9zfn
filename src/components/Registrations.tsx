import React,{useCallback,useEffect,useState} from 'react'
import {Award,Pencil,Plus,Trash2} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {adminListRegistrations,adminReviewRegistration,councilLookup,deleteRegistration,myRegistrations,registrationKinds,registrationLabel,registrationProblem,saveRegistration,
 type Registration,type RegistrationInput,type RegistrationKind} from '@/lib/supabase/verification'
import {ufs} from '@/lib/supabase/videoFeed'
import {specialtyLabels} from '@/lib/supabase/adminUsers'

// Registros profissionais (SQL 65): CREF, CRP, CRN, CREFITO e filiação de artes marciais.
// Cada registro novo ou alterado vai para a análise da equipe 369.
const errorText=(err:unknown,fallback:string)=>err instanceof Error&&err.message?err.message:fallback
const card='rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4'
const empty:RegistrationInput={kind:'cref',number:'',uf:'',entity:'',modality:'',graduation:''}
const statusText:Record<Registration['status'],string>={em_analise:'Em análise',aprovado:'Aprovado',recusado:'Recusado',exclusao:'Exclusão em análise'}
const statusTone:Record<Registration['status'],string>={em_analise:'bg-amber-100 text-amber-900',aprovado:'bg-[#eef6dc] text-[#4d6b14]',recusado:'bg-red-100 text-red-800',exclusao:'bg-amber-100 text-amber-900'}
const entities=['CBJJ','IBJJF','CBJ','CBK','CBTKD','CBMT','CBBoxe','CBC (Capoeira)','Federação estadual']
const modalities=['Jiu-jitsu','Judô','Karatê','Taekwondo','Muay Thai','Boxe','Capoeira','Kung fu','MMA','Kickboxing']
const numberHints:Record<Exclude<RegistrationKind,'arte_marcial'>,string>={cref:'Ex.: 123456-G',crp:'Ex.: 06/123456',crn:'Ex.: 12345',crefito:'Ex.: 123456-F'}

export default function ProfessionalRegistrations({owner,disabled=false}:{owner:string,disabled?:boolean}){
 const [rows,setRows]=useState<Registration[]|null>(null),[editing,setEditing]=useState<string|'new'|null>(null),[form,setForm]=useState<RegistrationInput>(empty)
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const load=useCallback(()=>{myRegistrations().then(setRows).catch(err=>{setRows([]);setError(errorText(err,'Não foi possível carregar os registros.'))})},[])
 useEffect(()=>{load()},[load,owner])
 const set=(k:keyof RegistrationInput,v:string)=>setForm(f=>({...f,[k]:v}))
 function edit(r:Registration|null){setError('');setNotice('');setEditing(r?r.id:'new')
  setForm(r?{kind:r.kind,number:r.number??'',uf:r.uf??'',entity:r.entity??'',modality:r.modality??'',graduation:r.graduation??''}:empty)}
 async function save(){setBusy(true);setError('');setNotice('')
  try{const was=rows?.find(r=>r.id===editing);await saveRegistration(editing==='new'?null:editing,form);setEditing(null)
   setNotice(was?.status==='aprovado'?'Alteração salva. O registro voltou para a análise da equipe 369.':'Registro enviado para a análise da equipe 369.');load()}
  catch(err){setError(errorText(err,'Não foi possível salvar o registro.'))}finally{setBusy(false)}}
 async function remove(r:Registration){const approved=r.status==='aprovado'||r.status==='exclusao'
  if(!window.confirm(approved?`O registro ${registrationLabel(r)} já foi aprovado. A exclusão vai para a equipe 369 confirmar. Pedir a exclusão?`:`Apagar o registro ${registrationLabel(r)}?`))return;setBusy(true);setError('')
  try{await deleteRegistration(r.id);setNotice(approved?'Pedido de exclusão enviado. A equipe 369 confirma e o registro sai do seu cadastro.':'Registro apagado.');load()}catch(err){setError(errorText(err,'Não foi possível apagar.'))}finally{setBusy(false)}}
 const martial=form.kind==='arte_marcial',problem=registrationProblem(form)
 return <section className={card+' space-y-3'} aria-label="Registros profissionais">
  <h3 className="flex items-center gap-2 text-lg font-extrabold"><Award aria-hidden="true" className="h-5 w-5"/>Registros profissionais</h3>
  <p className="text-sm text-[#626274]">Informe seu conselho (CREF, CRP, CRN, CREFITO) e, se tiver, sua filiação de artes marciais. Mudou de número ou de graduação? Toque em <b>Atualizar</b>: o registro vai para a análise da equipe 369 e, quando aprovado, substitui o antigo no seu cadastro. Cada número só pode estar em uma conta.</p>
  {!rows?<p role="status">Carregando…</p>:!rows.length&&editing===null?<p className="text-sm">Nenhum registro informado ainda.</p>:
   <ul className="space-y-2">{rows.map(r=><li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
    <div><p className="font-bold">{registrationKinds[r.kind]}</p><p className="text-sm">{registrationLabel(r)}</p>
     <p className="mt-1 text-xs"><span className={'rounded-full px-2 py-0.5 font-bold '+statusTone[r.status]}>{statusText[r.status]}</span>{r.status==='recusado'&&r.review_reason?` — ${r.review_reason}`:''}</p></div>
    <div className="flex gap-2"><Button type="button" variant="outline" disabled={disabled||busy} onClick={()=>edit(r)} aria-label={'Atualizar '+registrationLabel(r)}><Pencil aria-hidden="true" className="mr-1 h-4 w-4"/>Atualizar</Button>
     <Button type="button" variant="outline" disabled={disabled||busy} onClick={()=>void remove(r)} aria-label={'Apagar '+registrationLabel(r)}><Trash2 aria-hidden="true" className="h-4 w-4"/></Button></div>
   </li>)}</ul>}
  {editing===null?<Button type="button" variant="outline" disabled={disabled||busy||!rows||rows.length>=6} onClick={()=>edit(null)}><Plus aria-hidden="true" className="mr-1 h-4 w-4"/>Adicionar registro</Button>
  :<form className="space-y-3 rounded-md border p-3" onSubmit={e=>{e.preventDefault();void save()}}>
   {editing!=='new'&&rows?.find(r=>r.id===editing)?.status==='aprovado'&&<p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm">Este registro já foi aprovado. Se você alterar, ele volta para a análise da equipe 369.</p>}
   <label className="block text-sm font-semibold">Tipo<select className="mt-1 block h-10 w-full rounded-md border bg-white px-2" value={form.kind} onChange={e=>set('kind',e.target.value)} disabled={busy}>
    {Object.entries(registrationKinds).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label>
   {martial?<>
    <label className="block text-sm font-semibold">Federação ou confederação<Input list="reg-entities" maxLength={80} value={form.entity} onChange={e=>set('entity',e.target.value)} disabled={busy} placeholder="Ex.: CBJJ, IBJJF, CBJ, CBK"/></label>
    <datalist id="reg-entities">{entities.map(x=><option key={x} value={x}/>)}</datalist>
    <label className="block text-sm font-semibold">Modalidade<Input list="reg-modalities" maxLength={60} value={form.modality} onChange={e=>set('modality',e.target.value)} disabled={busy} placeholder="Ex.: Jiu-jitsu"/></label>
    <datalist id="reg-modalities">{modalities.map(x=><option key={x} value={x}/>)}</datalist>
    <label className="block text-sm font-semibold">Graduação<Input maxLength={60} value={form.graduation} onChange={e=>set('graduation',e.target.value)} disabled={busy} placeholder="Ex.: Faixa preta 2º grau"/></label>
    <div className="grid gap-3 sm:grid-cols-[1fr_110px]">
     <label className="block text-sm font-semibold">Nº de filiação (opcional)<Input maxLength={30} value={form.number} onChange={e=>set('number',e.target.value)} disabled={busy}/></label>
     <label className="block text-sm font-semibold">UF (opcional)<select className="mt-1 block h-10 w-full rounded-md border bg-white px-2" value={form.uf} onChange={e=>set('uf',e.target.value)} disabled={busy}><option value="">—</option>{ufs.map(u=><option key={u}>{u}</option>)}</select></label>
    </div>
   </>:<div className="grid gap-3 sm:grid-cols-[1fr_110px]">
    <label className="block text-sm font-semibold">Número do registro<Input maxLength={30} value={form.number} onChange={e=>set('number',e.target.value)} disabled={busy} placeholder={numberHints[form.kind as Exclude<RegistrationKind,'arte_marcial'>]}/></label>
    <label className="block text-sm font-semibold">UF<select className="mt-1 block h-10 w-full rounded-md border bg-white px-2" value={form.uf} onChange={e=>set('uf',e.target.value)} disabled={busy}><option value="">UF</option>{ufs.map(u=><option key={u}>{u}</option>)}</select></label>
   </div>}
   {problem&&<p className="text-sm text-[#626274]">{problem}</p>}
   <div className="flex flex-wrap gap-2"><Button type="submit" disabled={disabled||busy||!!problem}>{busy?'Salvando…':'Enviar para análise'}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>{setEditing(null);setError('')}}>Cancelar</Button></div>
  </form>}
  {error&&<p role="alert" className="text-sm">{error}</p>}
  {notice&&<p role="status" className="text-sm font-semibold">{notice}</p>}
 </section>
}

// Admin (dentro de "Verificações"): registros novos ou alterados aguardando análise.
const lookupByKind:Record<string,string>={cref:'educacao_fisica',crn:'nutricao',crefito:'fisioterapia',crp:'psicologia',arte_marcial:'artes_marciais'}
export function AdminRegistrations(){
 const [rows,setRows]=useState<Awaited<ReturnType<typeof adminListRegistrations>>|null>(null),[reason,setReason]=useState<Record<string,string>>({}),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const load=useCallback(()=>{adminListRegistrations().then(setRows).catch(err=>{setRows([]);setError(errorText(err,'Não foi possível carregar.'))})},[])
 useEffect(()=>{load()},[load])
 async function decide(id:string,approve:boolean){setError('');setNotice('')
  try{const del=rows?.find(r=>r.id===id)?.action==='exclusao';await adminReviewRegistration(id,approve,reason[id]??'')
   setNotice(del?(approve?'Registro excluído. O cadastro do parceiro em Usuários já foi atualizado.':'Exclusão recusada. O registro continua aprovado.'):approve?'Registro aprovado.':'Registro recusado. O parceiro vê o motivo.');load()}catch(err){setError(errorText(err,'Não foi possível registrar.'))}}
 return <div className="space-y-3">
  <h3 className="text-lg font-extrabold">Registros profissionais</h3>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status" className={card+' border-[#a5ce41]'}>{notice}</p>}
  {!rows?<p role="status">Carregando…</p>:!rows.length?<p className={card}>Nenhum registro aguardando análise.</p>:rows.map(r=>{const look=councilLookup[lookupByKind[r.kind]??'']
   return <article key={r.id} className={card+' space-y-2'}>
    <p className="font-extrabold">{r.display_name} <span className="text-sm font-normal text-[#626274]">{r.email}</span>{r.action==='exclusao'?<span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-xs font-bold text-red-800">Pedido de exclusão</span>:r.was_approved&&<span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold">Alteração</span>}</p>
    <p className="text-sm">{registrationKinds[r.kind as RegistrationKind]??r.kind}: <b>{registrationLabel({kind:r.kind as RegistrationKind,number:r.number,uf:r.uf,entity:r.entity,modality:r.modality,graduation:r.graduation})}</b></p>
    <p className="text-sm text-[#626274]">Área: {specialtyLabels[r.specialty??'']??r.specialty??'—'} · informado no pedido de acesso: {r.application_credential??'—'}</p>
    {look&&<p className="text-sm">{look.url?<a className="underline" href={look.url} target="_blank" rel="noreferrer">{look.label}</a>:look.label}</p>}
    <label className="block text-sm font-semibold">Motivo<Input maxLength={300} value={reason[r.id]??''} onChange={e=>setReason(x=>({...x,[r.id]:e.target.value}))} placeholder="Ex.: conferido no site do conselho"/></label>
    <div className="flex flex-wrap gap-2"><Button type="button" onClick={()=>void decide(r.id,true)}>{r.action==='exclusao'?'Confirmar exclusão':'Aprovar'}</Button><Button type="button" variant="outline" onClick={()=>void decide(r.id,false)}>{r.action==='exclusao'?'Manter registro':'Recusar'}</Button></div>
   </article>})}
 </div>
}
