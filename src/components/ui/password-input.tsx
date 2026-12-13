/* Campo de senha com botão de olho para mostrar ou esconder o que foi digitado. */
import * as React from 'react'
import {Eye,EyeOff} from 'lucide-react'
import {Input} from '@/components/ui/input'
import {cn} from '@/lib/utils'

type Props=Omit<React.ComponentProps<'input'>,'type'>
const PasswordInput=React.forwardRef<HTMLInputElement,Props>(({className,disabled,...props},ref)=>{
 const [show,setShow]=React.useState(false)
 return <span className="relative block">
  <Input ref={ref} type={show?'text':'password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} disabled={disabled} className={cn('pr-12',className)} {...props}/>
  <button type="button" onClick={()=>setShow(v=>!v)} disabled={disabled} aria-pressed={show} aria-label={show?'Esconder senha':'Mostrar senha'} title={show?'Esconder senha':'Mostrar senha'}
   className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md !bg-transparent !text-[#626274] hover:!text-[#1f2330] disabled:opacity-50">
   {show?<EyeOff aria-hidden="true" className="h-5 w-5"/>:<Eye aria-hidden="true" className="h-5 w-5"/>}
  </button>
 </span>
})
PasswordInput.displayName='PasswordInput'
export {PasswordInput}
