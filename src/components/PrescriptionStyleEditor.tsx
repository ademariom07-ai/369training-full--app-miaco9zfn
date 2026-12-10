import React,{useEffect,useState} from 'react'
import {Plus,Trash2,X} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {exerciseAnimations} from '@/lib/exerciseAnimations'
import {useExerciseLibrary} from '@/lib/supabase/exerciseLibrary'
import {listRoutines,type Routine} from '@/lib/supabase/routines'
import {STYLE_LIMITS,cleanNames,readStyle,routineToModelText,saveStyle,type PrescriptionStyle} from '@/lib/supabase/prescriptionStyle'
import type {ParticipantLink} from '@/lib/supabase/participantLinks'

const errorText=(err:unknown,fallback:string)=>err instanceof Error&&err.message?err.message:fallback
const card='rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4'
const field='mt-1 block w-full rounded-md border p-2 text-sm'

// Lista de exercícios em "etiquetas": digita, escolhe da biblioteca e adiciona.
function NameList({label,hint,values,onChange,listId}:{label:string,hint:string,values:string[],onChange:(v:string[])=>void,listId:string}){
 const [text,setText]=useState('')
 function add(){const next=cleanNames([...values,text]);if(next.length>values.length)onChange(next);setText('')}
 return <fieldset className="space-y-2"><legend className="font-semibold">{label} <span className="font-normal text-[#626274]">({values.length}/{STYLE_LIMITS.list})</span></legend>
  <p className="text-xs text-[#626274]">{hint}</p>
  {values.length>0&&<ul className="flex flex-wrap gap-2">{values.map(v=><li key={v} className="flex items-center gap-1 rounded-full border border-[#dddee4] bg-[#f5f5f8] py-1 pl-3 pr-1 text-sm">{v}
   <button type="button" aria-label={'Tirar '+v} className="grid h-7 w-7 place-items-center rounded-full hover:bg-white" onClick={()=>onChange(values.filter(x=>x!==v))}><X aria-hidden="true" className="h-3.5 w-3.5"/></button></li>)}</ul>}
  {values.length<STYLE_LIMITS.list&&<div className="flex gap-2"><Input list={listId} maxLength={80} value={text} aria-label={label} onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();add()}}} placeholder="Digite e escolha"/>
   <Button type="button" variant="outline" disabled={!text.trim()} onClick={add}><Plus aria-hidden="true" className="h-4 w-4"/><span className="sr-only">Adicionar</span></Button></div>}
 </fieldset>
}

// "Meu jeito de prescrever": o profissional ensina à IA (treino com IA e Ísis) as regras, exercícios e modelos dele.
export default function PrescriptionStyleEditor({links,onClose,onSaved}:{links:ParticipantLink[],onClose:()=>void,onSaved:(s:PrescriptionStyle)=>void}){
 const [style,setStyle]=useState<PrescriptionStyle|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const library=useExerciseLibrary(),students=links.filter(l=>l.state==='active')
 const [copyFrom,setCopyFrom]=useState(''),[routines,setRoutines]=useState<Routine[]|null>(null)
 useEffect(()=>{readStyle().then(setStyle).catch(err=>{setError(errorText(err,'Não foi possível carregar.'));setStyle({rules:'',favorites:[],avoid:[],gyms:[],models:[]})})},[])
 useEffect(()=>{setRoutines(null);if(copyFrom)listRoutines(copyFrom).then(r=>setRoutines(r.filter(x=>x.kind==='treino'&&'days' in x.structure))).catch(()=>setRoutines([]))},[copyFrom])
 if(!style)return <p role="status">Carregando…</p>
 const set=<K extends keyof PrescriptionStyle>(k:K,v:PrescriptionStyle[K])=>{setStyle(s=>s&&{...s,[k]:v});setNotice('')}
 async function save(){if(!style)return;setBusy(true);setError('');setNotice('')
  try{await saveStyle(style);setNotice('Salvo! A IA e a Ísis já usam o seu jeito nos próximos treinos.');onSaved(style)}catch(err){setError(errorText(err,'Não foi possível salvar.'))}finally{setBusy(false)}}
 const names=[...new Set([...library.map(e=>e.name),...exerciseAnimations.map(e=>e.name)])]
 return <section className={card+' space-y-5'} aria-label="Meu jeito de prescrever">
  <datalist id="estilo-exercicios">{names.map(n=><option key={n} value={n}/>)}</datalist>
  <div className="flex items-start justify-between gap-2"><div><h3 className="text-xl font-extrabold">Meu jeito de prescrever</h3>
   <p className="text-sm text-[#626274]">Ensine a IA a montar treinos como você monta. Ela segue isto no "Treinos com IA" e na Ísis; você continua revisando antes de enviar.</p></div>
   <Button type="button" variant="outline" aria-label="Fechar" onClick={onClose}><X aria-hidden="true" className="h-4 w-4"/></Button></div>
  <label className="block font-semibold">Minhas regras <span className="font-normal text-[#626274]">({style.rules.length}/{STYLE_LIMITS.rules})</span>
   <textarea className={field} rows={5} maxLength={STYLE_LIMITS.rules} value={style.rules} onChange={e=>set('rules',e.target.value)}
    placeholder={'Ex.:\n- Sempre começo com 5 min de mobilidade e 1 série de aquecimento.\n- Iniciante: máquinas antes de peso livre nas 4 primeiras semanas.\n- Hipertrofia: 3 a 4 séries de 8 a 12, descanso 60 a 90s, último exercício em drop-set.\n- Termino com core.'}/></label>
  <NameList label="Exercícios que eu prefiro" hint="A IA usa estes sempre que fizer sentido." values={style.favorites} onChange={v=>set('favorites',v)} listId="estilo-exercicios"/>
  <NameList label="Exercícios que eu não uso" hint="A IA nunca coloca estes no treino." values={style.avoid} onChange={v=>set('avoid',v)} listId="estilo-exercicios"/>
  <fieldset className="space-y-3"><legend className="font-semibold">Meus modelos de treino <span className="font-normal text-[#626274]">({style.models.length}/{STYLE_LIMITS.models})</span></legend>
   <p className="text-xs text-[#626274]">A IA copia a organização dos seus modelos (divisão, séries, repetições, descanso, observações). Escreva do seu jeito ou copie de um treino que você já montou.</p>
   {style.models.map((m,i)=><div key={i} className="space-y-2 rounded-lg border p-3">
    <div className="flex gap-2"><label className="flex-1 text-sm">Nome do modelo<Input maxLength={60} value={m.name} onChange={e=>set('models',style.models.map((x,j)=>j===i?{...x,name:e.target.value}:x))} placeholder="Ex.: Hipertrofia ABC intermediário"/></label>
     <Button type="button" variant="outline" className="self-end" aria-label={'Remover modelo '+(m.name||i+1)} onClick={()=>set('models',style.models.filter((_,j)=>j!==i))}><Trash2 aria-hidden="true" className="h-4 w-4"/></Button></div>
    <label className="block text-sm">Treino <span className="text-[#626274]">({m.text.length}/{STYLE_LIMITS.modelText})</span><textarea className={field} rows={4} maxLength={STYLE_LIMITS.modelText} value={m.text} onChange={e=>set('models',style.models.map((x,j)=>j===i?{...x,text:e.target.value}:x))} placeholder={'Treino A — peito e tríceps: Supino reto 4x8-10 desc 90s; Crucifixo 3x12 …'}/></label>
   </div>)}
   {style.models.length<STYLE_LIMITS.models&&<div className="flex flex-wrap items-end gap-2">
    <Button type="button" variant="outline" onClick={()=>set('models',[...style.models,{name:'',text:''}])}><Plus aria-hidden="true" className="mr-1 h-4 w-4"/>Escrever modelo</Button>
    {students.length>0&&<label className="text-sm">Copiar de um treino do aluno<select className={field} value={copyFrom} onChange={e=>setCopyFrom(e.target.value)}><option value="">Escolha o aluno</option>{students.map(s=><option key={s.student_id} value={s.student_id}>{s.participant_name||'Aluno'}</option>)}</select></label>}
    {copyFrom&&routines&&(routines.length?<label className="text-sm">Treino<select className={field} value="" onChange={e=>{const r=routines.find(x=>x.plan_id===e.target.value);if(r){set('models',[...style.models,{name:r.title.slice(0,60),text:routineToModelText(r)}]);setCopyFrom('')}}}><option value="">Escolha o treino</option>{routines.map(r=><option key={r.plan_id} value={r.plan_id}>{r.title}</option>)}</select></label>
     :<p className="text-sm text-[#626274]">Este aluno ainda não tem treino montado.</p>)}
   </div>}
  </fieldset>
  <fieldset className="space-y-3"><legend className="font-semibold">Minhas academias <span className="font-normal text-[#626274]">({style.gyms.length}/{STYLE_LIMITS.gyms})</span></legend>
   <p className="text-xs text-[#626274]">Cadastre os aparelhos de cada academia onde você atende. No treino com IA, escolha a academia e a IA usa só o que tem lá.</p>
   {style.gyms.map((g,i)=><div key={i} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-5">
    <label className="text-sm sm:col-span-2">Academia<Input maxLength={60} value={g.name} onChange={e=>set('gyms',style.gyms.map((x,j)=>j===i?{...x,name:e.target.value}:x))} placeholder="Ex.: Academia do centro"/></label>
    <label className="text-sm sm:col-span-2">Equipamentos<Input maxLength={300} value={g.equipment} onChange={e=>set('gyms',style.gyms.map((x,j)=>j===i?{...x,equipment:e.target.value}:x))} placeholder="Leg press, polia, halteres até 30 kg…"/></label>
    <Button type="button" variant="outline" className="self-end" aria-label={'Remover academia '+(g.name||i+1)} onClick={()=>set('gyms',style.gyms.filter((_,j)=>j!==i))}><Trash2 aria-hidden="true" className="h-4 w-4"/></Button>
   </div>)}
   {style.gyms.length<STYLE_LIMITS.gyms&&<Button type="button" variant="outline" onClick={()=>set('gyms',[...style.gyms,{name:'',equipment:''}])}><Plus aria-hidden="true" className="mr-1 h-4 w-4"/>Adicionar academia</Button>}
  </fieldset>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status" className="font-semibold text-[#4f6b1d]">{notice}</p>}
  <div className="flex flex-wrap gap-2"><Button type="button" disabled={busy} onClick={()=>void save()}>{busy?'Salvando…':'Salvar meu jeito'}</Button><Button type="button" variant="outline" onClick={onClose}>Voltar</Button></div>
 </section>
}
