import {submitEsgProject,reviewEsgProject,validateEsgInput,type EsgInput,type EsgProject} from './esgProjects'
import {saveBookingTerms,validateBookingTerms,type BookingTermsInput} from './bookingTerms'
import {saveOwnAvailability,validateAvailability,type AvailabilityInput} from './availability'
import {createRankingDraft,validateNewDraft as validateDraft,type DraftInput} from './rankingDrafts'
import {ensureOwnWallet,reserveWallet,cancelWallet} from './wallet'
import {completeTrainingPlan} from './trainingCompletions'
import {createTrainingPlan,markTrainingRead,type TrainingInput} from './trainingPlans'
import {submitApplication,reviewApplication,type Specialty,type Application} from './applications'
import {normalizeBrazilPhone,normalizeFullName} from './phone'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { requestStudentLink, acceptStudentLink, revokeStudentLink, type StudentLink } from './links'
import { readOwnProfile, createOwnProfile, renameOwnProfile, type OwnProfile, verifiedIdentity, assertSessionUnchanged } from './profiles'
export type AccountState = { phase:'checking'|'signed_out'|'profile_missing'|'ready'|'error'|'password_recovery'; profile:OwnProfile|null; busy:boolean; error:string }
type Client=SupabaseClient<Database>
export function createAccountSession(client:Client, changed:(state:AccountState)=>void, schedule:(task:()=>void)=>()=>void=task=>{const id=setTimeout(task,0);return()=>clearTimeout(id)},redirectTo?:string) {
 let recovery=false,recoveryAccountId:string|null=null,lastMailAttempt=-Infinity,pendingCodeRecovery=false
 let esgRetry:{owner:string;body:EsgInput;requestId:string}|null=null
 let termsRetry:{owner:string;body:BookingTermsInput;requestId:string}|null=null
 let draftRetry:{owner:string;body:DraftInput;requestId:string}|null=null
 let walletRetry:{owner:string;amount:number;requestId:string}|null=null
 let trainingRetry:(TrainingInput&{professionalId:string})|null=null
 let disposed=false,busy=false,epoch=0,cancelScheduled=()=>{},unsubscribe=()=>{}
 let state:AccountState={phase:'checking',profile:null,busy:false,error:''}
 function publish(next:Omit<AccountState,'busy'>){state={...next,busy};if(!disposed)changed({...state})}
 function cleared(phase:AccountState['phase'],error=''){publish({phase,profile:null,error})}
 async function refresh(){
  const generation=++epoch;cleared('checking')
  try{
   const session=await client.auth.getSession()
   if(disposed||generation!==epoch)return
   if(session.error)throw Error('Sessão indisponível.')
   if(!session.data.session){recovery=false;cleared('signed_out');return}
   if(recovery){cleared('password_recovery');return}
   const profile=await readOwnProfile(client)
   if(disposed||generation!==epoch)return
   if(profile&&!['aluno','profissional','admin'].includes(profile.role))throw Error('Perfil indisponível.')
   publish({phase:profile?'ready':'profile_missing',profile,error:''})
  }catch{if(!disposed&&generation===epoch)cleared('error','Não foi possível verificar sua conta. Tente atualizar ou sair.')}
 }
 // Relê o perfil sem limpar a tela; só troca o estado se algo mudou de verdade.
 async function quietRefresh(){
  const generation=epoch
  try{
   const profile=await readOwnProfile(client)
   if(disposed||generation!==epoch||state.phase!=='ready'||!profile||profile.id!==state.profile?.id)return
   if(!['aluno','profissional','admin'].includes(profile.role)){void refresh();return}
   publish({phase:'ready',profile,error:''})
  }catch{/* mantém a tela; a próxima ação ou atualização tenta de novo */}
 }
 function start(){
  const result=client.auth.onAuthStateChange((event,session)=>{
   if(disposed)return
   if((event==='PASSWORD_RECOVERY'||pendingCodeRecovery)&&session?.user?.id){recovery=true;recoveryAccountId=session.user.id}
   if(esgRetry&&(!session||session.user?.id!==esgRetry.owner))esgRetry=null
   if(termsRetry&&(!session||session.user?.id!==termsRetry.owner))termsRetry=null
   if(draftRetry&&(!session||session.user?.id!==draftRetry.owner))draftRetry=null
   if(walletRetry&&(!session||session.user?.id!==walletRetry.owner))walletRetry=null
   if(trainingRetry&&(!session||session.user?.id!==trainingRetry.professionalId))trainingRetry=null
   if(!session||recovery&&session.user?.id!==recoveryAccountId){recovery=false;recoveryAccountId=null}
   // Renovação do login da MESMA conta (ex.: voltar ao app depois de abrir outro app): mantém a tela como está,
   // sem passar por "Validando acesso…" (isso desmontava o app e voltava ao início, perdendo o que estava sendo feito).
   if(session&&!recovery&&state.phase==='ready'&&state.profile&&session.user?.id===state.profile.id&&event!=='SIGNED_OUT'){
    if(event==='USER_UPDATED'){cancelScheduled();cancelScheduled=schedule(()=>{void quietRefresh()})}
    return
   }
   ++epoch;cancelScheduled();cleared(session?(recovery?'password_recovery':'checking'):'signed_out')
   // Synchronous callback only: SDK calls run after its auth lock is released.
   if(session&&!recovery)cancelScheduled=schedule(()=>{void refresh()})
  });unsubscribe=()=>result.data.subscription.unsubscribe();void refresh()
 }
 async function operation(task:()=>Promise<void>){
  if(disposed||busy)throw Error('Aguarde a operação atual.')
  busy=true;++epoch;cancelScheduled();cleared('checking')
  try{await task();if(!disposed)await refresh()}
  catch(err){if(err instanceof Error&&err.name==='PendingApproval'){if(!disposed)await refresh().catch(()=>{});throw err}
   const safe=err instanceof Error&&['Confira o e-mail, a senha e a confirmação do endereço antes de entrar.','Confirme seu e-mail antes de entrar.','Muitas tentativas. Aguarde alguns minutos e tente novamente.',WEAK,CAPTCHA].includes(err.message)?err.message:'Não foi possível concluir a operação.';if(!disposed)cleared(recovery?'password_recovery':'error',safe);throw Error(safe)}
  finally{busy=false;if(!disposed)changed({...state,busy:false})}
 }
 async function login(email:string,password:string,captchaToken?:string){
  if(typeof email!=='string'||!email.trim()||email.trim().length>254||typeof password!=='string'||!password||password.length>1024)throw Error('Preencha e-mail e senha válidos.')
  return operation(async()=>{const result=await client.auth.signInWithPassword({email:email.trim(),password,...(captchaToken?{options:{captchaToken}}:{})});if(result.error){if(result.error.code==='captcha_failed')throw Error(CAPTCHA);if(result.error.code==='email_not_confirmed')throw Error('Confirme seu e-mail antes de entrar.');if(result.error.code==='invalid_credentials')throw Error('Confira o e-mail, a senha e a confirmação do endereço antes de entrar.');if(result.error.status===429)throw Error('Muitas tentativas. Aguarde alguns minutos e tente novamente.');throw Error('Login indisponível.')}if(!result.data.session)throw Error('Login indisponível.')})
 }
 function mailEmail(value:string){if(typeof value!=='string'||!value.trim()||value.trim().length>254||!/^\S+@\S+\.\S+$/.test(value.trim()))throw Error('Preencha um e-mail válido.');return value.trim()}
 // Senha recusada pelo Supabase (ex.: apareceu em vazamentos conhecidos, proteção do painel de Auth).
 const CAPTCHA='Confirme a verificação anti-robô e tente de novo.'
 const WEAK='Essa senha é fraca ou já apareceu em vazamentos na internet. Escolha outra, com pelo menos 10 caracteres.'
 function newPassword(value:string){if(typeof value!=='string'||value.length<10||value.length>72||new TextEncoder().encode(value).length>72)throw Error('Escolha uma senha válida com pelo menos 10 caracteres.')}
 function callbackUrl(){
  if(!redirectTo)throw Error('Acesso indisponível.')
  const url=new URL(redirectTo)
  if((url.protocol!=='https:'&&!(url.protocol==='http:'&&['localhost','127.0.0.1'].includes(url.hostname)))||url.username||url.password||!['/conta-supabase','/acesso.html'].includes(url.pathname)||url.search||url.hash)throw Error('Retorno indisponível.')
  return url.href
 }
 async function mailOperation(task:(url:string)=>Promise<void>){
  const url=callbackUrl()
  if(!['signed_out','error'].includes(state.phase)||recovery||Date.now()-lastMailAttempt<60000)throw Error('Aguarde 1 minuto antes de tentar novamente.')
  return operation(async()=>{
   const current=await client.auth.getSession()
   if(current.error||current.data.session)throw Error('Saia da conta antes de continuar.')
   lastMailAttempt=Date.now();await task(url)
  })
 }
 async function signup(email:string,password:string,details?:{fullName:string;phone:string},captchaToken?:string){
  const address=mailEmail(email);newPassword(password)
  // Cadastro rápido: nome e telefone vão no user_metadata; o servidor valida e cria perfil (aluno) e contato.
  let data:{full_name:string;phone:string}|undefined
  if(details){
   const fullName=normalizeFullName(details.fullName),phone=normalizeBrazilPhone(details.phone)
   if(!fullName)throw Error('Preencha seu nome completo.')
   if(!phone)throw Error('Preencha um celular válido com DDD.')
   data={full_name:fullName,phone}
  }
  // Retorna true quando o Supabase já abre a sessão (cadastro sem confirmação de e-mail).
  let started=false
  await mailOperation(async url=>{const result=await client.auth.signUp({email:address,password,options:{emailRedirectTo:url,...(data?{data}:{}),...(captchaToken?{captchaToken}:{})}});if(result.error){if(result.error.code==='captcha_failed'){lastMailAttempt=0;throw Error(CAPTCHA)}if(result.error.status===429||result.error.code==='over_email_send_rate_limit')throw Error('Muitas tentativas. Aguarde alguns minutos e tente novamente.');if(result.error.code==='weak_password'){lastMailAttempt=0;throw Error(WEAK)}throw Error('Cadastro indisponível.')}started=!!result.data.session})
  return started
 }
 async function resendConfirmation(email:string,captchaToken?:string){
  const address=mailEmail(email)
  return mailOperation(async url=>{const result=await client.auth.resend({type:'signup',email:address,options:{emailRedirectTo:url,...(captchaToken?{captchaToken}:{})}});if(result.error){if(result.error.code==='captcha_failed'){lastMailAttempt=0;throw Error(CAPTCHA)}throw Error('Reenvio indisponível.')}})
 }
 async function recover(email:string,captchaToken?:string){
  const address=mailEmail(email)
  return mailOperation(async url=>{const result=await client.auth.resetPasswordForEmail(address,{redirectTo:url,...(captchaToken?{captchaToken}:{})});if(result.error){if(result.error.code==='captcha_failed'){lastMailAttempt=0;throw Error(CAPTCHA)}throw Error('Recuperação indisponível.')}})
 }
 // Login/cadastro com Google: o Supabase leva à tela do Google e devolve para o endereço fixo da área real.
 // A conta nasce como aluno; o nome vem do Google (full_name) pelo mesmo gatilho do cadastro rápido.
 async function loginWithGoogle(){
  const url=callbackUrl()
  if(disposed||busy||recovery||!['signed_out','error'].includes(state.phase))throw Error('Aguarde a operação atual.')
  const current=await client.auth.getSession()
  if(current.error||current.data.session)throw Error('Saia da conta antes de continuar.')
  const result=await client.auth.signInWithOAuth({provider:'google',options:{redirectTo:url,queryParams:{prompt:'select_account'}}})
  if(result.error)throw Error('Entrar com Google está indisponível no momento.')
 }
 // Recuperação por código: o e-mail traz um código de 6 dígitos; não depende do link nem do endereço de retorno.
 async function verifyRecoveryCode(email:string,code:string){
  const address=mailEmail(email),token=typeof code==='string'?code.replace(/\s/g,''):''
  if(!/^[0-9]{6,10}$/.test(token))throw Error('Digite o código de 6 dígitos que chegou no e-mail.')
  if(disposed||busy||recovery||!['signed_out','error'].includes(state.phase))throw Error('Aguarde a operação atual.')
  busy=true;pendingCodeRecovery=true;cleared('checking')
  try{
   const result=await client.auth.verifyOtp({email:address,token,type:'recovery'})
   const id=result.data?.session?.user?.id
   if(result.error||!id){recovery=false;recoveryAccountId=null;if(result.data?.session)await client.auth.signOut({scope:'local'});throw Error('Código inválido ou expirado. Peça um novo código.')}
   recovery=true;recoveryAccountId=id
  }catch(err){pendingCodeRecovery=false;busy=false;if(!disposed)cleared('signed_out');throw err instanceof Error&&err.message.startsWith('Código')?err:Error('Código inválido ou expirado. Peça um novo código.')}
  pendingCodeRecovery=false;busy=false;++epoch;cancelScheduled();if(!disposed)cleared('password_recovery')
 }
 async function updateRecoveredPassword(password:string){
  newPassword(password)
  if(!recovery||state.phase!=='password_recovery')throw Error('Abra o link de recuperação válido.')
  return operation(async()=>{
   const actor=await verifiedIdentity(client)
   if(actor.id!==recoveryAccountId)throw Error('Sessão alterada.')
   await assertSessionUnchanged(client,actor)
   const result=await client.auth.updateUser({password})
   await assertSessionUnchanged(client,actor)
   if(result.error?.code==='weak_password')throw Error(WEAK)
   if(result.error||result.data.user?.id!==actor.id)throw Error('Senha indisponível.')
   recovery=false
   const exit=await client.auth.signOut({scope:'local'});if(exit.error)throw Error('Saída indisponível.')
  })
 }
 async function logout(){return operation(async()=>{const result=await client.auth.signOut({scope:'local'});if(result.error)throw Error('Saída indisponível.')})}
 function linkAction(row:StudentLink,action:'accept'|'revoke'){
  const profile=state.profile
  if(state.phase!=='ready'||!profile||busy||disposed)throw Error('Atualize sua conta antes de continuar.')
  const participant=profile.role==='aluno'&&row.student_id===profile.id||profile.role==='profissional'&&row.professional_id===profile.id
  if(!participant||row.state==='revoked'||action==='accept'&&(profile.role!=='profissional'||!profile.approved||row.state!=='pending'))throw Error('Ação indisponível.')
  // Copy before awaiting: a stale UI object cannot change the RPC target/version.
  const studentId=row.student_id,version=row.version
  return operation(async()=>{if(action==='accept')await acceptStudentLink(studentId,version,client);else await revokeStudentLink(studentId,version,client)})
 }
 function requestLink(professionalId:string){
  if(state.phase!=='ready'||state.profile?.role!=='aluno'||busy||disposed)throw Error('Pedido indisponível.')
  const studentId=state.profile.id
  return operation(async()=>{await requestStudentLink(professionalId,client,studentId)})
 }
 function applyProfessional(specialty:Specialty,credential:string){
  const profile=state.profile
  if(state.phase!=='ready'||!profile||busy||disposed||!(profile.role==='aluno'||profile.role==='profissional'&&!profile.approved))throw Error('Solicitação indisponível.')
  const id=profile.id
  return operation(async()=>{await submitApplication(specialty,credential,id,client)})
 }
 function reviewProfessional(row:Application,decision:'approved'|'rejected',reason:string){
  if(state.phase!=='ready'||state.profile?.role!=='admin'||busy||disposed)throw Error('Análise indisponível.')
  const admin=state.profile.id,snapshot={...row}
  return operation(async()=>{await reviewApplication(snapshot,decision,reason,admin,client)})
 }
 function publishTraining(link:StudentLink,title:string,content:string){
  const profile=state.profile
  if(state.phase!=='ready'||profile?.role!=='profissional'||!profile.approved||link.professional_id!==profile.id||link.state!=='active'||busy||disposed)throw Error('Publicação indisponível.')
  if(typeof title!=='string'||typeof content!=='string')throw Error('Dados inválidos.')
  const body={professionalId:profile.id,studentId:link.student_id,linkVersion:link.version,title:title.trim(),content:content.trim()}
  if(!trainingRetry||trainingRetry.professionalId!==body.professionalId||trainingRetry.studentId!==body.studentId||trainingRetry.linkVersion!==body.linkVersion||trainingRetry.title!==body.title||trainingRetry.content!==body.content)trainingRetry={...body,requestId:crypto.randomUUID()}
  const input={...trainingRetry}
  return operation(async()=>{await createTrainingPlan(input,input.professionalId,client);trainingRetry=null})
 }
 function readTraining(planId:string){
  if(state.phase!=='ready'||state.profile?.role!=='aluno'||busy||disposed)throw Error('Aviso indisponível.')
  const id=state.profile.id
  return operation(async()=>{await markTrainingRead(planId,id,client)})
 }
 function completeTraining(planId:string){
  if(state.phase!=='ready'||state.profile?.role!=='aluno'||busy||disposed)throw Error('Registro indisponível.')
  const id=state.profile.id
  return operation(async()=>{await completeTrainingPlan(planId,id,client)})
 }
 function saveTerms(input:BookingTermsInput){
  if(state.phase!=='ready'||state.profile?.role!=='profissional'||!state.profile.approved||busy||disposed)throw Error('Condições indisponíveis.')
  const owner=state.profile.id,body=validateBookingTerms(input)
  if(!termsRetry||termsRetry.owner!==owner||JSON.stringify(termsRetry.body)!==JSON.stringify(body))termsRetry={owner,body,requestId:crypto.randomUUID()}
  const request={...termsRetry,body:{...termsRetry.body}}
  return operation(async()=>{await saveBookingTerms(request.body,request.requestId,request.owner,client);termsRetry=null})
 }
 function saveAvailability(input:AvailabilityInput){
  const profile=state.profile
  if(state.phase!=='ready'||profile?.role!=='profissional'||!profile.approved||busy||disposed)throw Error('Agenda indisponível.')
  const owner=profile.id,body=validateAvailability(input)
  return operation(async()=>{await saveOwnAvailability(body,owner,client)})
 }
 function saveRankingDraft(input:DraftInput){
  if(state.phase!=='ready'||state.profile?.role!=='admin'||busy||disposed)throw Error('Acesso administrativo necessário.')
  const owner=state.profile.id,body=validateDraft(input)
  if(!draftRetry||draftRetry.owner!==owner||JSON.stringify(draftRetry.body)!==JSON.stringify(body))draftRetry={owner,body,requestId:crypto.randomUUID()}
  const request={...draftRetry,body:{...draftRetry.body}}
  return operation(async()=>{await createRankingDraft(request.body,request.requestId,request.owner,client);draftRetry=null})
 }
 function walletOwner(){if(state.phase!=='ready'||!state.profile||busy||disposed)throw Error('Carteira indisponível.');return state.profile.id}
 function initializeWallet(){const owner=walletOwner();return operation(async()=>{await ensureOwnWallet(owner,client)})}
 function reserveWithdrawal(amount:number){
  const owner=walletOwner()
  if(!Number.isSafeInteger(amount)||amount<1)throw Error('Valor inválido.')
  if(!walletRetry||walletRetry.owner!==owner||walletRetry.amount!==amount)walletRetry={owner,amount,requestId:crypto.randomUUID()}
  const request={...walletRetry}
  return operation(async()=>{await reserveWallet(request.requestId,request.amount,request.owner,client);walletRetry=null})
 }
 function cancelWithdrawal(row:{id:string;user_id:string}){const owner=walletOwner();if(row.user_id!==owner)throw Error('Reserva indisponível.');const id=row.id;return operation(async()=>{await cancelWallet(id,owner,client)})}
 function submitEsg(input:EsgInput){
  if(state.phase!=='ready'||!state.profile||!['aluno','profissional'].includes(state.profile.role))throw Error('Envio indisponível.')
  const owner=state.profile.id,body=validateEsgInput(input)
  if(!esgRetry||esgRetry.owner!==owner||JSON.stringify(esgRetry.body)!==JSON.stringify(body))esgRetry={owner,body,requestId:crypto.randomUUID()}
  const request={...esgRetry,body:{...esgRetry.body}}
  return operation(async()=>{await submitEsgProject(request.body,request.requestId,request.owner,client);esgRetry=null})
 }
 function reviewEsg(row:EsgProject,decision:'approved'|'rejected',reason:string){
  if(state.phase!=='ready'||!state.profile||state.profile.role!=='admin')throw Error('Análise indisponível.')
  const owner=state.profile.id,project={...row}
  return operation(async()=>{await reviewEsgProject(project,decision,reason,owner,client)})
 }
 return {start,refresh,login,logout,submitEsg,reviewEsg,saveTerms,saveAvailability,saveRankingDraft,initializeWallet,reserveWithdrawal,cancelWithdrawal,publishTraining,readTraining,completeTraining,applyProfessional,reviewProfessional,signup,resendConfirmation,recover,verifyRecoveryCode,loginWithGoogle,updateRecoveredPassword,requestLink,acceptLink:(row:StudentLink)=>linkAction(row,'accept'),revokeLink:(row:StudentLink)=>linkAction(row,'revoke'),createProfile:(name:string)=>operation(async()=>{await createOwnProfile(name,client)}),renameProfile:(name:string)=>operation(async()=>{await renameOwnProfile(name,client)}),dispose:()=>{esgRetry=null;termsRetry=null;draftRetry=null;walletRetry=null;trainingRetry=null;disposed=true;++epoch;cancelScheduled();unsubscribe()}}
}
