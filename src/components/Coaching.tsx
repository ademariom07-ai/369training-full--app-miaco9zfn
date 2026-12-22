import React,{useCallback,useEffect,useState} from 'react'
import {Star} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {VoiceButton,appendSaid} from '@/components/VoiceButton'
import {MODALITIES,coachingPackage,myPendingReviews,reviewCoachingMonth,reviewSession,saveCoachingPackage,type CoachingPackage,type Modality,type PendingReview} from '@/lib/supabase/coaching'
import {dayLabel,spDay,timeLabel} from '@/lib/supabase/agenda'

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

// Linha do pacote em "Meu acompanhamento" do aluno.
export function packageLine(p:CoachingPackage){
 if(!p.modality)return null
 const m=MODALITIES[p.modality]
 return `${m.emoji} Pacote ${m.label.toLowerCase()}`+(p.sessions_month?` · ${p.sessions_done} de ${p.sessions_month} aulas neste mês`:p.sessions_done?` · ${p.sessions_done} aula${p.sessions_done>1?'s':''} neste mês`:'')
}
export function useMyPackage(){
 const [pkg,setPkg]=useState<CoachingPackage|null>(null)
 useEffect(()=>{let live=true;coachingPackage(null).then(p=>{if(live)setPkg(p)}).catch(()=>undefined);return()=>{live=false}},[])
 return pkg
}

// Profissional: pacote do aluno na ficha (tipo, aulas por mês, observação) e os números do mês.
export function PackageEditor({studentId,name}:{studentId:string,name:string}){
 const [pkg,setPkg]=useState<CoachingPackage|null|undefined>(undefined),[modality,setModality]=useState<Modality|''>(''),[sessions,setSessions]=useState(''),[note,setNote]=useState('')
 const [busy,setBusy]=useState(false),[msg,setMsg]=useState(''),[error,setError]=useState('')
 const load=useCallback(()=>{coachingPackage(studentId).then(p=>{setPkg(p);setModality(p?.modality??'');setSessions(p?.sessions_month?String(p.sessions_month):'');setNote(p?.note??'')}).catch(err=>{setPkg(null);setError(errorText(err,'Não foi possível carregar o pacote.'))})},[studentId])
 useEffect(()=>{load()},[load])
 async function save(){setBusy(true);setError('');setMsg('')
  try{await saveCoachingPackage({student:studentId,modality:modality||null,sessions:sessions.trim()?Number(sessions):null,note});setMsg(modality?'Pacote salvo. O aluno já vê em "Meu acompanhamento".':'Pacote removido.');load()}
  catch(err){setError(errorText(err,'Não foi possível salvar.'))}finally{setBusy(false)}}
 if(pkg===undefined)return <p role="status">Carregando…</p>
 const first=name.split(' ')[0]
 return <section className={card+' space-y-3'} aria-label="Pacote do aluno">
  <h3 className="font-extrabold">Pacote de {first}</h3>
  <div className="grid gap-2 sm:grid-cols-2">{(Object.keys(MODALITIES) as Modality[]).map(k=><button key={k} type="button" aria-pressed={modality===k} onClick={()=>setModality(k)}
   className={'rounded-[10px_22px_10px_22px] border p-3 text-left '+(modality===k?'border-[#33325a] bg-[#33325a] !text-white':'border-[#dddee4] bg-white')}>
   <span className="block font-bold">{MODALITIES[k].emoji} {MODALITIES[k].label}</span><span className="block text-xs opacity-80">{MODALITIES[k].hint}</span></button>)}</div>
  {modality&&modality!=='offline'&&<label className="block text-sm font-semibold">Aulas por mês no pacote (opcional)<Input type="number" min={1} max={60} value={sessions} onChange={e=>setSessions(e.target.value)} placeholder="Ex.: 8"/></label>}
  {modality&&<label className="block text-sm font-semibold">Observação (opcional)<Input maxLength={300} value={note} onChange={e=>setNote(e.target.value)} placeholder="Ex.: terças e quintas às 7h na academia"/></label>}
  <div className="flex flex-wrap gap-2"><Button type="button" disabled={busy||(!modality&&!pkg?.modality)} onClick={()=>void save()}>{busy?'Salvando…':'Salvar pacote'}</Button>
   {pkg?.modality&&<Button type="button" variant="outline" disabled={busy} onClick={()=>{setModality('');setSessions('');setNote('')}}>Tirar pacote</Button>}</div>
  {pkg&&<p className="text-sm text-[#626274]">Neste mês: {pkg.sessions_done} aula{pkg.sessions_done===1?'':'s'} concluída{pkg.sessions_done===1?'':'s'}{pkg.sessions_month?` de ${pkg.sessions_month}`:''}, {pkg.sessions_reviewed} avaliada{pkg.sessions_reviewed===1?'':'s'} por {first}
   {pkg.modality&&pkg.modality!=='presencial'?` · acompanhamento do mês: ${pkg.month_rating?'★'.repeat(pkg.month_rating):'ainda não avaliado (o app pede a partir do dia 20)'}`:''}.</p>}
  <p className="text-xs text-[#626274]">Só contam pontos as aulas que você marcar como concluídas <b>e</b> que o aluno avaliar. Nos pacotes semipresencial, online e offline, a avaliação do mês também vale 1 serviço.</p>
  {msg&&<p role="status" className="text-sm font-semibold text-[#3d5410]">{msg}</p>}
  {error&&<p role="alert" className="text-sm">{error}</p>}
 </section>
}
