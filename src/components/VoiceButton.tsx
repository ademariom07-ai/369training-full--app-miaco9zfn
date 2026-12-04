import {useEffect,useRef,useState} from 'react'
import {Mic,MicOff} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {spokenNumbers} from '@/lib/voiceExercise'

// Ditado do navegador (Chrome/Android/Edge/Safari). Sem suporte, o botão não aparece.
type Recognition={lang:string,interimResults:boolean,continuous:boolean,start:()=>void,stop:()=>void,onresult:((e:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void)|null,onend:(()=>void)|null,onerror:(()=>void)|null}
const speechCtor=()=>typeof window==='undefined'?null:((window as unknown as {SpeechRecognition?:new()=>Recognition}).SpeechRecognition??(window as unknown as {webkitSpeechRecognition?:new()=>Recognition}).webkitSpeechRecognition??null)
export const canDictate=()=>!!speechCtor()

// Botão de microfone: ouve uma fala e entrega o texto em onText.
export function VoiceButton({onText,label='Ditar',text,disabled}:{onText:(said:string)=>void,label?:string,text?:string,disabled?:boolean}){
 const [listening,setListening]=useState(false),rec=useRef<Recognition|null>(null)
 useEffect(()=>()=>rec.current?.stop(),[])
 if(!canDictate())return null
 function toggle(){if(listening){rec.current?.stop();return}const Ctor=speechCtor();if(!Ctor)return
  const r=new Ctor();r.lang='pt-BR';r.interimResults=false;r.continuous=false
  r.onresult=e=>{const said=Array.from(e.results).map(x=>x[0]?.transcript??'').join(' ').trim();if(said)onText(spokenNumbers(said))}
  r.onend=()=>setListening(false);r.onerror=()=>setListening(false);rec.current=r;setListening(true)
  try{r.start()}catch{setListening(false)}}
 return <Button type="button" variant={listening?'default':'outline'} aria-pressed={listening} aria-label={listening?'Parar de ouvir':label} title={label} disabled={disabled} onClick={toggle} className={listening?'animate-pulse':''}>
  {listening?<MicOff aria-hidden="true" className="h-4 w-4"/>:<Mic aria-hidden="true" className="h-4 w-4"/>}{text&&<span className="ml-1">{listening?'Ouvindo… toque para parar':text}</span>}
 </Button>
}

// Junta o texto ditado ao que já estava no campo.
export const appendSaid=(prev:string,said:string,max:number)=>((prev?prev.trimEnd()+' ':'')+said).slice(0,max)
