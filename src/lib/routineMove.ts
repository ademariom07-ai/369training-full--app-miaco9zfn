import {modeOf} from '@/lib/trainingModes'
import type {TrainingDay} from '@/lib/supabase/routines'

// Move um item do treino (arrastar, setas ou "mover para outro dia").
// Entre dias, só na mesma modalidade, sem esvaziar o dia de origem e sem passar de 15 itens no destino.
export type Spot={day:number,index:number}
export function canMoveItem(days:TrainingDay[],from:Spot,to:Spot){
 const a=days[from.day],b=days[to.day]
 if(!a||!b||from.index<0||from.index>=a.items.length)return false
 if(from.day===to.day)return to.index>=0&&to.index<a.items.length&&to.index!==from.index
 return modeOf(a.mode)===modeOf(b.mode)&&a.items.length>1&&b.items.length<15&&to.index>=0&&to.index<=b.items.length
}
export function moveItem(days:TrainingDay[],from:Spot,to:Spot):TrainingDay[]{
 if(!canMoveItem(days,from,to))return days
 const item=days[from.day].items[from.index]
 if(from.day===to.day){const items=days[from.day].items.filter((_,j)=>j!==from.index);items.splice(to.index,0,item);return days.map((d,j)=>j===from.day?{...d,items}:d)}
 return days.map((d,j)=>j===from.day?{...d,items:d.items.filter((_,k)=>k!==from.index)}:j===to.day?{...d,items:[...d.items.slice(0,to.index),item,...d.items.slice(to.index)]}:d)
}
