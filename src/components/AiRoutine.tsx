import React,{useEffect,useState} from 'react'
import {Sparkles} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {RoutineDisplay,RoutineEditor} from '@/components/Routines'
import {generateRoutine,parqQuestions,type AiAnswers} from '@/lib/supabase/aiRoutine'
import {archiveRoutine,dayKeys,dayShort,listRoutines,publishRoutine,type DayKey,type Kind,type Routine} from '@/lib/supabase/routines'
import {goals} from '@/lib/supabase/onboarding'
import {MUSCLE_GROUPS,SPLITS,TECH_GOALS,emptyStyle,hasStyle,readStyle,saveGyms,splitRotation,splitSize,type PrescriptionStyle,type SplitKey} from '@/lib/supabase/prescriptionStyle'
import PrescriptionStyleEditor from '@/components/PrescriptionStyleEditor'
import {PERIOD_MODELS} from '@/lib/periodization'
import type {ParticipantLink} from '@/lib/supabase/participantLinks'

const errorText=(err:unknown,fallback:string)=>err instanceof Error&&err.message?err.message:fallback
const card='rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4'
const field='mt-1 block w-full rounded-md border p-2'

// "Treinos com IA": aluno gera o próprio treino (após o questionário de saúde); profissional gera treino ou dieta para um aluno.
export default function AiRoutine({owner,role,links,initialStudent,onOpenPlans}:{owner:string,role:'aluno'|'profissional',links:ParticipantLink[],initialStudent?:string|null,onOpenPlans:()=>void}){
 const students=links.filter(l=>l.state==='active')
 const [student,setStudent]=useState(role==='aluno'?owner:(initialStudent||students[0]?.student_id||''))
 // A lista de alunos chega depois da tela: garante que um aluno válido fique escolhido.
 useEffect(()=>{if(role==='aluno'){if(student!==owner)setStudent(owner);return}
  if(!students.some(st=>st.student_id===student)){const next=students.find(st=>st.student_id===initialStudent)??students[0];if(next)setStudent(next.student_id)}},[role,owner,student,students,initialStudent])
 const [kind,setKind]=useState<Kind>('treino')
 const [a,setA]=useState<AiAnswers>({goal:'Saúde e bem-estar',level:'Iniciante',days:['seg','qua','sex'],minutes:45,place:'Academia',equipment:'',limitations:'',meals_per_day:5,avoid_foods:'',restrictions:'',parq:Array(7).fill(false),split:'auto',emphasis:[],use_style:true,weeks:0,period_model:'linear'})
 // "Meu jeito de prescrever" e "Minha academia" (SQL 71). Sem o SQL aplicado, o formulário funciona como antes.
 const [style,setStyle]=useState<PrescriptionStyle>(emptyStyle),[styleOpen,setStyleOpen]=useState(false),[gymName,setGymName]=useState<string|null>(null),[equipKey,setEquipKey]=useState(0),[gymNote,setGymNote]=useState('')
 useEffect(()=>{readStyle().then(setStyle).catch(()=>{})},[owner])
 const [parqDone,setParqDone]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[draft,setDraft]=useState<Routine|null>(null),[editing,setEditing]=useState(false),[notice,setNotice]=useState('')
 const set=<K extends keyof AiAnswers>(k:K,v:AiAnswers[K])=>setA(x=>({...x,[k]:v}))
 const split=(a.split||'auto') as SplitKey,needDays=splitSize(split)>a.days.length&&split!=='FB'
 function pickGym(name:string){const g=style.gyms.find(x=>x.name===name);if(!g)return;setA(x=>({...x,place:'Academia',equipment:g.equipment}));setEquipKey(k=>k+1);setGymNote('')}
 async function saveGym(){const name=(gymName||'').trim();if(!name)return
  const gyms=[...style.gyms.filter(g=>g.name.toLowerCase()!==name.toLowerCase()),{name,equipment:a.equipment}]
  if(gyms.length>5){setGymNote('Você já tem 5 academias. Apague uma em "Meu jeito de prescrever".');return}
  try{await saveGyms(gyms);setStyle(s=>({...s,gyms}));setGymName(null);setGymNote(`Academia "${name}" salva.`)}catch(err){setGymNote(errorText(err,'Não foi possível salvar a academia.'))}}
 async function generate(){if(kind==='treino'&&needDays){setError(`A divisão ${split} precisa de pelo menos ${split.length} dias.`);return}
  setBusy(true);setError('');setNotice('');setDraft(null)
  try{const id=await generateRoutine(kind,student,role==='aluno'?a:{...a,parq:undefined});const rows=await listRoutines(role==='aluno'?null:student);setDraft(rows.find(r=>r.plan_id===id)||null)}
  catch(err){setError(errorText(err,'Não foi possível gerar.'))}finally{setBusy(false)}}
 async function use(){if(!draft)return;setBusy(true);setError('')
  try{const status=await publishRoutine(draft.plan_id);setNotice(status==='revisao'?'Enviado para o seu profissional revisar. Quando ele aprovar, aparece em "Meu treino / dieta".':'Pronto! Seu treino está em "Meu treino / dieta".');setDraft(null)}
  catch(err){setError(errorText(err,'Não foi possível publicar.'))}finally{setBusy(false)}}
 async function discard(){if(!draft)return;try{await archiveRoutine(draft.plan_id)}catch{/* já arquivado */}setDraft(null)}
 if(styleOpen)return <PrescriptionStyleEditor links={links} onClose={()=>setStyleOpen(false)} onSaved={setStyle}/>
 if(role==='profissional'&&!students.length)return <p className={card}>Aceite um aluno em "Meus alunos" para gerar treinos e dietas para ele com a IA.</p>
 if(draft&&editing)return <div className="space-y-3"><h3 className="text-xl font-extrabold">Revisar e editar</h3><RoutineEditor student={draft.student_id} kind={draft.kind} initial={draft} onDone={()=>{setEditing(false);setDraft(null);setNotice('Plano salvo. Veja em "Treinos e dietas".');onOpenPlans()}} onCancel={()=>setEditing(false)}/></div>
 if(draft)return <div className="space-y-4">
  <div className={card+' border-[#a5ce41] bg-[#f3f9e6]'}><p className="font-bold">{draft.title}</p><p className="text-sm">Sugestão gerada por IA. {role==='aluno'?'Confira com atenção; ela não substitui a orientação de um profissional.':'Revise e ajuste antes de publicar para o aluno.'}</p></div>
  <RoutineDisplay routine={draft} logs={[]} canLog={false}/>
  {error&&<p role="alert">{error}</p>}
  <div className="flex flex-wrap gap-2">{role==='aluno'?<Button type="button" disabled={busy} onClick={()=>void use()}>Usar este treino</Button>:<Button type="button" onClick={()=>setEditing(true)}>Revisar e editar</Button>}
   <Button type="button" variant="outline" disabled={busy} onClick={()=>void generate()}>Gerar outro</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>void discard()}>Descartar</Button></div>
 </div>
 const needParq=role==='aluno'&&!parqDone
 return <form className="space-y-4" onSubmit={e=>{e.preventDefault();void generate()}}>
  <div><h2 className="flex items-center gap-2 text-xl font-extrabold"><Sparkles aria-hidden="true" className="h-5 w-5 text-[#6a8a27]"/>Treinos com IA</h2>
   <p className="text-sm text-[#626274]">{role==='aluno'?'Responda algumas perguntas e a IA monta um treino semanal para você. Se você tiver profissional, ele revisa antes.':'A IA monta um rascunho a partir das informações do aluno. Você revisa, ajusta e publica.'}</p></div>
  {notice&&<p role="status" className={card+' border-[#a5ce41] bg-[#f3f9e6]'}>{notice}</p>}
  {role==='profissional'&&<div className={card+' flex flex-wrap items-center justify-between gap-2 bg-[#f5f5f8]'}><p className="text-sm"><b>Meu jeito de prescrever:</b> {hasStyle(style)?`${style.rules?'regras, ':''}${style.favorites.length} preferidos, ${style.avoid.length} que não usa, ${style.models.length} modelos.`:'ensine a IA a montar treinos do seu jeito (regras, exercícios e modelos).'}</p>
   <Button type="button" variant="outline" onClick={()=>setStyleOpen(true)}>{hasStyle(style)?'Editar':'Ensinar a IA'}</Button></div>}
  {needParq?<fieldset className={card+' space-y-3'}><legend className="font-extrabold">Antes de começar: questionário de saúde (PAR-Q)</legend>
   <p className="text-sm">Responda com sinceridade. As respostas não ficam salvas; servem só para saber se é seguro gerar um treino automático.</p>
   {parqQuestions.map((q,i)=><div key={i} className="space-y-1"><p className="text-sm">{i+1}. {q}</p><div className="flex gap-2">{[false,true].map(v=><button key={String(v)} type="button" aria-pressed={a.parq![i]===v} onClick={()=>set('parq',a.parq!.map((x,j)=>j===i?v:x))} className={'min-h-11 rounded-[10px_22px_10px_22px] border px-4 text-sm font-semibold '+(a.parq![i]===v?'border-[#33325a] bg-[#33325a] text-white':'bg-white')}>{v?'Sim':'Não'}</button>)}</div></div>)}
   {a.parq!.some(Boolean)?<p role="alert" className="font-semibold">Pelas suas respostas, o mais seguro é começar com um profissional e liberação médica. Procure um em "Encontrar profissionais".</p>
   :<Button type="button" onClick={()=>setParqDone(true)}>Respondi tudo com "Não" — continuar</Button>}
  </fieldset>:<>
  {role==='profissional'&&<div className="grid gap-3 sm:grid-cols-2"><label className="font-semibold">Aluno<select className={field} value={student} onChange={e=>setStudent(e.target.value)}>{students.map(s=><option key={s.student_id} value={s.student_id}>{s.participant_name||'Aluno'}</option>)}</select></label>
   <label className="font-semibold">Tipo<select className={field} value={kind} onChange={e=>setKind(e.target.value as Kind)}><option value="treino">Treino</option><option value="dieta">Dieta (nutricionistas)</option></select></label></div>}
  <div className="grid gap-3 sm:grid-cols-2">
   <label className="font-semibold">{role==='profissional'&&kind==='treino'?'Objetivo técnico':'Objetivo'}<select className={field} value={a.goal} onChange={e=>set('goal',e.target.value)}>{(role==='profissional'&&kind==='treino'?[...TECH_GOALS]:Object.values(goals)).map(g=><option key={g}>{g}</option>)}{!(role==='profissional'&&kind==='treino'?[...TECH_GOALS] as string[]:Object.values(goals) as string[]).includes(a.goal)&&<option>{a.goal}</option>}</select></label>
   <label className="font-semibold">Nível<select className={field} value={a.level} onChange={e=>set('level',e.target.value)}>{['Iniciante','Intermediário','Avançado'].map(l=><option key={l}>{l}</option>)}</select></label>
  </div>
  {kind==='treino'?<>
   <fieldset><legend className="font-semibold">Dias da semana</legend><div className="mt-1 flex flex-wrap gap-2">{dayKeys.map(d=><button key={d} type="button" aria-pressed={a.days.includes(d)} onClick={()=>set('days',a.days.includes(d)?a.days.filter(x=>x!==d):[...a.days,d].sort((x,y)=>dayKeys.indexOf(x as DayKey)-dayKeys.indexOf(y as DayKey)))} className={'min-h-11 min-w-14 rounded-[8px_16px_8px_16px] border px-3 text-sm font-bold '+(a.days.includes(d)?'border-[#a5ce41] bg-[#a5ce41] text-[#33325a]':'bg-white')}>{dayShort[d]}</button>)}</div></fieldset>
   <div className="grid gap-3 sm:grid-cols-2">
    <label className="font-semibold">Minutos por treino<Input type="number" min={15} max={120} step={5} value={a.minutes} onChange={e=>set('minutes',Number(e.target.value))}/></label>
    <label className="font-semibold">Onde vai treinar<select className={field} value={a.place} onChange={e=>set('place',e.target.value)}>{['Academia','Em casa','Ao ar livre','Condomínio'].map(p=><option key={p}>{p}</option>)}</select></label>
   </div>
   <div className="grid gap-3 sm:grid-cols-2">
    <label className="font-semibold">Divisão do treino<select className={field} value={split} onChange={e=>set('split',e.target.value)}>{SPLITS.map(s=><option key={s.key} value={s.key}>{s.label}</option>)}</select>
     {split!=='auto'&&!needDays&&<span className="mt-1 block text-xs font-normal text-[#626274]">{splitRotation(split,a.days).map(r=>`${dayShort[r.day as DayKey]}: ${r.letter}`).join(' · ')}</span>}
     {needDays&&<span role="alert" className="mt-1 block text-xs font-semibold text-[#9a3b1f]">Escolha pelo menos {split.length} dias para a divisão {split}.</span>}</label>
    <fieldset><legend className="font-semibold">Ênfase muscular <span className="font-normal text-[#626274]">(opcional)</span></legend><div className="mt-1 flex flex-wrap gap-1.5">{MUSCLE_GROUPS.map(m=>{const on=a.emphasis!.includes(m);return <button key={m} type="button" aria-pressed={on} onClick={()=>set('emphasis',on?a.emphasis!.filter(x=>x!==m):[...a.emphasis!,m])} className={'min-h-9 rounded-[8px_16px_8px_16px] border px-2.5 text-xs font-semibold '+(on?'border-[#33325a] bg-[#33325a] !text-white':'border-[#dddee4] bg-white text-[#33325a]')}>{m}</button>})}</div></fieldset>
   </div>
   <div className="grid gap-3 sm:grid-cols-2">
    <label className="font-semibold">Periodização<select className={field} value={a.weeks||0} onChange={e=>set('weeks',Number(e.target.value))}><option value={0}>Sem semanas (treino fixo)</option>{[4,6,8,12,16].map(n=><option key={n} value={n}>{n} semanas</option>)}</select></label>
    {(a.weeks||0)>0&&<label className="font-semibold">Modelo de periodização<select className={field} value={a.period_model} onChange={e=>set('period_model',e.target.value)}>{PERIOD_MODELS.filter(m=>m.key!=='livre').map(m=><option key={m.key} value={m.key}>{m.label}</option>)}</select>
     <span className="mt-1 block text-xs font-normal text-[#626274]">{PERIOD_MODELS.find(m=>m.key===a.period_model)?.hint} Começa na próxima segunda; você ajusta cada semana depois.</span></label>}
   </div>
   <div className={card+' space-y-2 bg-[#f9f9fb]'}>
    {style.gyms.length>0&&<label className="block font-semibold">Minha academia<select className={field} value="" onChange={e=>pickGym(e.target.value)}><option value="">Usar os equipamentos de…</option>{style.gyms.map(g=><option key={g.name} value={g.name}>{g.name}</option>)}</select></label>}
    <EquipmentPicker key={equipKey} value={a.equipment} onChange={v=>set('equipment',v)}/>
    {gymName===null?<Button type="button" variant="outline" disabled={!a.equipment.trim()} onClick={()=>{setGymName('');setGymNote('')}}>Salvar como "Minha academia"</Button>
    :<div className="flex flex-wrap items-end gap-2"><label className="flex-1 text-sm font-semibold">Nome da academia<Input autoFocus maxLength={60} value={gymName} onChange={e=>setGymName(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void saveGym()}}} placeholder="Ex.: Academia do condomínio"/></label>
     <Button type="button" disabled={!gymName.trim()} onClick={()=>void saveGym()}>Salvar</Button><Button type="button" variant="outline" onClick={()=>setGymName(null)}>Cancelar</Button></div>}
    {gymNote&&<p role="status" className="text-sm">{gymNote}</p>}
   </div>
   {role==='profissional'&&hasStyle(style)&&<label className="flex min-h-11 items-center gap-2 font-semibold"><input type="checkbox" className="h-5 w-5" checked={a.use_style!==false} onChange={e=>set('use_style',e.target.checked)}/>Seguir meu jeito de prescrever</label>}
  </>:<div className="grid gap-3 sm:grid-cols-3">
   <label className="font-semibold">Refeições por dia<Input type="number" min={3} max={8} value={a.meals_per_day} onChange={e=>set('meals_per_day',Number(e.target.value))}/></label>
   <label className="font-semibold sm:col-span-2">Alimentos a evitar<Input maxLength={300} value={a.avoid_foods} onChange={e=>set('avoid_foods',e.target.value)} placeholder="Ex.: leite, amendoim"/></label>
   <label className="font-semibold sm:col-span-3">Restrições<Input maxLength={300} value={a.restrictions} onChange={e=>set('restrictions',e.target.value)} placeholder="Ex.: vegetariano, intolerância à lactose"/></label>
  </div>}
  <label className="block font-semibold">Lesões, dores ou limitações<Input maxLength={400} value={a.limitations} onChange={e=>set('limitations',e.target.value)} placeholder="Ex.: dor no joelho direito ao agachar"/></label>
  <p className="text-xs text-[#626274]">As informações são enviadas à IA (Claude, da Anthropic) só para montar o plano. Não informe nome, documentos ou contatos.</p>
  {error&&<p role="alert">{error}</p>}
  <Button type="submit" disabled={busy}><Sparkles aria-hidden="true" className="mr-2 h-4 w-4"/>{busy?'Montando… pode levar até 1 minuto':'Gerar com IA'}</Button>
  </>}
 </form>
}

// Opções prontas de equipamento (várias ao mesmo tempo) + campo livre. Vai para a IA como um texto só.
export const EQUIPMENT_OPTIONS=['Academia convencional (completa)','Academia básica / de condomínio','Peso do corpo (sem equipamento)','Halteres','Elásticos / faixas','Kettlebell','Barra fixa','Colchonete','Corda de pular','Bola suíça','Step / banco','TRX / fita de suspensão']
export function splitEquipment(value:string){
 const parts=value.split(';').map(s=>s.trim()).filter(Boolean)
 return {picked:parts.filter(p=>EQUIPMENT_OPTIONS.includes(p)),other:parts.filter(p=>!EQUIPMENT_OPTIONS.includes(p)).join('; ')}
}
export function joinEquipment(picked:string[],other:string){return [...picked,other.trim()].filter(Boolean).join('; ').slice(0,300)}
function EquipmentPicker({value,onChange}:{value:string,onChange:(v:string)=>void}){
 const {picked}=splitEquipment(value)
 const [other,setOther]=useState(()=>splitEquipment(value).other) // texto local: mantém espaços enquanto digita
 const toggle=(o:string)=>onChange(joinEquipment(picked.includes(o)?picked.filter(x=>x!==o):EQUIPMENT_OPTIONS.filter(x=>x===o||picked.includes(x)),other))
 return <fieldset><legend className="font-semibold">Equipamentos disponíveis <span className="font-normal text-[#626274]">(marque quantos quiser)</span></legend>
  <div className="mt-1 flex flex-wrap gap-2">{EQUIPMENT_OPTIONS.map(o=>{const on=picked.includes(o);return <button key={o} type="button" aria-pressed={on} onClick={()=>toggle(o)}
   className={'min-h-11 rounded-[8px_16px_8px_16px] border px-3 text-sm font-semibold '+(on?'border-[#33325a] bg-[#33325a] !text-white':'border-[#dddee4] bg-white text-[#33325a]')}>{o}</button>})}</div>
  <label className="mt-2 block text-sm font-semibold">Outro equipamento ou detalhe<Input maxLength={200} value={other} onChange={e=>{setOther(e.target.value);onChange(joinEquipment(picked,e.target.value))}} placeholder="Ex.: halteres de 5 kg, esteira, piscina"/></label>
 </fieldset>
}
