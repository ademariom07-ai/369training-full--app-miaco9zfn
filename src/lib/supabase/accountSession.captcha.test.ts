import {it,expect} from 'vitest'
import type {SupabaseClient} from '@supabase/supabase-js'
import type {Database} from './database.types'
import {createAccountSession} from './accountSession'
async function settle(){for(let i=0;i<12;i++)await Promise.resolve()}
function setup(fail=false){
 const seen:Record<string,unknown>={}
 const err=fail?{code:'captcha_failed',status:400}:null
 const client={auth:{getSession:async()=>({error:null,data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),
  signInWithPassword:async(a:unknown)=>{seen.login=a;return{error:err,data:{session:null}}},
  signUp:async(a:unknown)=>{seen.signup=a;return{error:err,data:{session:null}}},
  resetPasswordForEmail:async(_e:string,o:unknown)=>{seen.recover=o;return{error:err,data:{}}},
  resend:async(a:unknown)=>{seen.resend=a;return{error:err,data:{}}}}} as unknown as SupabaseClient<Database>
 const c=createAccountSession(client,()=>{},t=>{t();return()=>{}},'https://example.invalid/acesso.html')
 return {c,seen}
}
it('anti-robô: o token vai junto no login, cadastro e recuperação',async()=>{
 const a=setup();a.c.start();await settle()
 await a.c.login('a@b.co','senha',' tok1'.trim()).catch(()=>undefined)
 expect(a.seen.login).toEqual({email:'a@b.co',password:'senha',options:{captchaToken:'tok1'}})
 await a.c.recover('a@b.co','tok2')
 expect(a.seen.recover).toEqual({redirectTo:'https://example.invalid/acesso.html',captchaToken:'tok2'})
 const b=setup();b.c.start();await settle()
 await b.c.signup('a@b.co','senha-forte-123',{fullName:'Ana Lima',phone:'(11) 98765-4321'},'tok3').catch(()=>undefined)
 expect((b.seen.signup as {options:{captchaToken:string}}).options.captchaToken).toBe('tok3')
 const d=setup();d.c.start();await settle()
 await d.c.login('a@b.co','senha').catch(()=>undefined)
 expect(d.seen.login).toEqual({email:'a@b.co',password:'senha'})
})
it('anti-robô recusado pelo Supabase mostra mensagem clara e libera nova tentativa',async()=>{
 const a=setup(true);a.c.start();await settle()
 await expect(a.c.login('a@b.co','senha','x')).rejects.toThrow('verificação anti-robô')
 await expect(a.c.recover('a@b.co','x')).rejects.toThrow('verificação anti-robô')
 await expect(a.c.recover('a@b.co','y')).rejects.toThrow('verificação anti-robô')
})
