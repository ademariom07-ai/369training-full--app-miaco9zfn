import type {SupabaseClient} from '@supabase/supabase-js'
import type {Database,Json} from './database.types'
import {getSupabaseClient} from './client'
import {dayLabels,type Routine} from './routines'

// "Meu jeito de prescrever" e "Minha academia" (SQL 71). A IA (routine-ai e Ísis) lê com o login da pessoa.
type Client=SupabaseClient<Database>
export type Gym={name:string,equipment:string}
export type StyleModel={name:string,text:string}
export type PrescriptionStyle={rules:string,favorites:string[],avoid:string[],gyms:Gym[],models:StyleModel[]}
export const emptyStyle=():PrescriptionStyle=>({rules:'',favorites:[],avoid:[],gyms:[],models:[]})
export const STYLE_LIMITS={rules:2000,list:40,gyms:5,models:6,modelText:1500}

// Objetivos técnicos (profissional), divisões e grupos musculares para ênfase.
export const TECH_GOALS=['Hipertrofia','Força','Emagrecimento','Fortalecimento','Funcional','HIIT','Dor (alívio e reabilitação)','Mobilidade','60+ (idosos)','Condicionamento','Saúde e bem-estar'] as const
export const SPLITS=[
 {key:'auto',label:'A IA escolhe'},{key:'FB',label:'Full body (corpo todo)'},{key:'A',label:'A'},{key:'AB',label:'AB'},{key:'ABC',label:'ABC'},
 {key:'ABCD',label:'ABCD'},{key:'ABCDE',label:'ABCDE'},{key:'ABCDEF',label:'ABCDEF'},
] as const
export type SplitKey=typeof SPLITS[number]['key']
export const MUSCLE_GROUPS=['Peito','Costas','Ombros','Bíceps','Tríceps','Quadríceps','Posteriores de coxa','Glúteos','Panturrilhas','Abdômen e core'] as const
// Quantas fichas a divisão tem (FB = 1 ficha de corpo todo).
export const splitSize=(split:SplitKey)=>split==='auto'?0:split==='FB'?1:split.length
// Ficha de cada dia, em rodízio: ABC em seg/ter/qua/qui/sex → A, B, C, A, B.
export function splitRotation(split:SplitKey,days:string[]){const n=splitSize(split);return n?days.map((d,i)=>({day:d,letter:split==='FB'?'Full body':String.fromCharCode(65+i%n)})):[]}

const fail=(error:{message?:string}|null,fallback:string)=>Error(error?.message&&/^[A-ZÀ-Úa-z].{5,200}$/.test(error.message)&&!/function|relation|column|permission|violates/i.test(error.message)?error.message:fallback)
const str=(v:unknown,max:number)=>typeof v==='string'?v.trim().slice(0,max):''
const list=(v:unknown)=>Array.isArray(v)?v:[]
export function cleanNames(values:string[]){const out:string[]=[]
 for(const raw of values){const v=raw.replace(/\s+/g,' ').trim().slice(0,80);if(v&&!out.some(o=>o.toLowerCase()===v.toLowerCase()))out.push(v)}
 return out.slice(0,STYLE_LIMITS.list)}
export function parseStyle(row:unknown):PrescriptionStyle{
 const r=(row||{}) as Record<string,unknown>
 return {rules:str(r.rules,STYLE_LIMITS.rules),favorites:cleanNames(list(r.favorites).filter((x):x is string=>typeof x==='string')),avoid:cleanNames(list(r.avoid).filter((x):x is string=>typeof x==='string')),
  gyms:list(r.gyms).map(g=>({name:str((g as Gym)?.name,60),equipment:str((g as Gym)?.equipment,300)})).filter(g=>g.name).slice(0,STYLE_LIMITS.gyms),
  models:list(r.models).map(m=>({name:str((m as StyleModel)?.name,60),text:str((m as StyleModel)?.text,STYLE_LIMITS.modelText)})).filter(m=>m.name&&m.text).slice(0,STYLE_LIMITS.models)}
}
export const hasStyle=(s:PrescriptionStyle)=>!!(s.rules||s.favorites.length||s.avoid.length||s.models.length)

export async function readStyle(client:Client=getSupabaseClient()):Promise<PrescriptionStyle>{
 const {data,error}=await client.rpc('my_prescription_style')
 if(error)throw fail(error,'Não foi possível carregar o seu jeito de prescrever.')
 return parseStyle(Array.isArray(data)?data[0]:data)
}
export async function saveStyle(style:PrescriptionStyle,client:Client=getSupabaseClient()){
 const fav=cleanNames(style.favorites),avoid=cleanNames(style.avoid)
 const both=fav.find(f=>avoid.some(a=>a.toLowerCase()===f.toLowerCase()))
 if(both)throw Error(`"${both}" está em "prefiro" e em "não uso". Deixe em uma lista só.`)
 if(style.rules.length>STYLE_LIMITS.rules)throw Error('As regras passam de 2.000 caracteres.')
 const models=style.models.map(m=>({name:m.name.trim().slice(0,60),text:m.text.trim()})).filter(m=>m.name||m.text)
 if(models.some(m=>!m.name||!m.text))throw Error('Cada modelo precisa de um nome e do treino em texto.')
 if(models.some(m=>m.text.length>STYLE_LIMITS.modelText))throw Error('Cada modelo pode ter até 1.500 caracteres.')
 const {error}=await client.rpc('save_prescription_style',{p_rules:style.rules.trim(),p_favorites:fav,p_avoid:avoid,p_gyms:gymsJson(style.gyms),p_models:models as unknown as Json})
 if(error)throw fail(error,'Não foi possível salvar.')
}
function gymsJson(gyms:Gym[]){
 const clean=gyms.map(g=>({name:g.name.trim().slice(0,60),equipment:g.equipment.trim().slice(0,300)})).filter(g=>g.name||g.equipment)
 if(clean.some(g=>!g.name))throw Error('Dê um nome para cada academia.')
 if(new Set(clean.map(g=>g.name.toLowerCase())).size<clean.length)throw Error('Já existe uma academia com esse nome.')
 if(clean.length>STYLE_LIMITS.gyms)throw Error('Salve até 5 academias.')
 return clean as unknown as Json
}
export async function saveGyms(gyms:Gym[],client:Client=getSupabaseClient()){
 const {error}=await client.rpc('save_my_gyms',{p_gyms:gymsJson(gyms)})
 if(error)throw fail(error,'Não foi possível salvar a academia.')
}

// Treino já montado vira texto de modelo (para a IA aprender o formato do profissional).
export function routineToModelText(r:Pick<Routine,'title'|'notes'|'structure'>){
 if(!('days' in r.structure))return ''
 const lines=r.structure.days.map(d=>`${dayLabels[d.key]} — ${d.name}: `+d.items.map(i=>[i.name,i.sets?`${i.sets}x${i.reps||'?'}`:i.reps||i.dur||'',i.rest&&`desc ${i.rest}`,i.load,i.notes&&`(${i.notes})`].filter(Boolean).join(' ')).join('; '))
 return [r.notes?`Orientações: ${r.notes}`:'',...lines].filter(Boolean).join('\n').slice(0,STYLE_LIMITS.modelText)
}
