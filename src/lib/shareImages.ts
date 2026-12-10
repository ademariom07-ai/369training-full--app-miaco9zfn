// Imagens geradas no próprio aparelho (sem servidor): cartão do treino para os stories e relatório de evolução para o chat.
// Identidade 369: azul foco #33325a, verde vitalidade #a5ce41, lavanda, fonte Catamaran.
const NAVY='#33325a',LIME='#a5ce41',GREEN='#6a8a27',OFF='#f7f6f2',LAV='#c9c8da'
const FONT='Catamaran, system-ui, sans-serif'

export type StoryInput={dayName:string,date:string,minutes:number,doneSets:number,exercises:number,volumeKg:number,records:{name:string,text:string}[],weekCount:number,coach:string|null,cardio:boolean}
export type ReportInput={student:string,coach:string,period:string,weekly:{label:string,treinos:number,volume:number}[],highlights:string[],marks:{name:string,text:string}[]}

const fmtInt=(n:number)=>Math.round(n).toLocaleString('pt-BR')
// Textos do cartão (separado do desenho para poder testar).
export function storyLines(i:StoryInput){
 const big=i.cardio?{value:String(i.minutes),unit:'min'}:i.volumeKg>0?{value:fmtInt(i.volumeKg),unit:'kg levantados'}:{value:String(i.doneSets),unit:'séries'}
 const stats=[{value:`${i.minutes} min`,label:'de treino'},{value:String(i.exercises),label:i.cardio?'etapas':'exercícios'},{value:String(i.doneSets),label:i.cardio?'blocos':'séries'}]
 const week=i.weekCount<=1?'1º treino da semana':`${i.weekCount}º treino da semana`
 return {big,stats,week,records:i.records.slice(0,3),coach:i.coach?`Treino de ${i.coach}`:null}
}

async function fontsReady(){try{const f=(document as Document&{fonts?:FontFaceSet}).fonts;if(f){await Promise.all(['800 96px Catamaran','700 48px Catamaran','500 36px Catamaran'].map(x=>f.load(x).catch(()=>[])))}}catch{/* usa a fonte do sistema */}}
function loadImage(src:string){return new Promise<HTMLImageElement|null>(res=>{const img=new Image();img.onload=()=>res(img);img.onerror=()=>res(null);img.src=src})}
function roundRect(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,r:[number,number,number,number]){ctx.beginPath();ctx.moveTo(x+r[0],y);ctx.lineTo(x+w-r[1],y);ctx.quadraticCurveTo(x+w,y,x+w,y+r[1]);ctx.lineTo(x+w,y+h-r[2]);ctx.quadraticCurveTo(x+w,y+h,x+w-r[2],y+h);ctx.lineTo(x+r[3],y+h);ctx.quadraticCurveTo(x,y+h,x,y+h-r[3]);ctx.lineTo(x,y+r[0]);ctx.quadraticCurveTo(x,y,x+r[0],y);ctx.closePath()}
function fitText(ctx:CanvasRenderingContext2D,text:string,max:number,weight:number,size:number,min=24){let s=size;ctx.font=`${weight} ${s}px ${FONT}`;while(ctx.measureText(text).width>max&&s>min){s-=2;ctx.font=`${weight} ${s}px ${FONT}`};let t=text;while(ctx.measureText(t).width>max&&t.length>3)t=t.slice(0,-2)+'…';return t}
function canvasBlob(c:HTMLCanvasElement){return new Promise<Blob>((res,rej)=>c.toBlob(b=>b?res(b):rej(Error('Não foi possível gerar a imagem.')),'image/png'))}
// Pedaços do ícone 369 (anel e folha) como interferência gráfica.
function pieces(ctx:CanvasRenderingContext2D,x:number,y:number,s:number,ring:string,leaf:string){
 ctx.save();ctx.lineWidth=s*0.22;ctx.strokeStyle=ring;ctx.beginPath();ctx.arc(x,y+s,s*0.89,-Math.PI/2,0);ctx.stroke()
 ctx.fillStyle=leaf;roundRect(ctx,x+s*0.55,y+s*0.95,s*0.8,s*0.8,[0,s*0.5,0,s*0.5]);ctx.fill();ctx.restore()
}

export async function workoutStoryImage(i:StoryInput):Promise<Blob>{
 await fontsReady()
 const W=1080,H=1920,c=document.createElement('canvas');c.width=W;c.height=H
 const ctx=c.getContext('2d');if(!ctx)throw Error('Este aparelho não gera imagens.')
 const L=storyLines(i)
 const g=ctx.createLinearGradient(0,0,W,H);g.addColorStop(0,NAVY);g.addColorStop(1,'#1f1e3d');ctx.fillStyle=g;ctx.fillRect(0,0,W,H)
 pieces(ctx,W-300,120,200,'#4a4975',LIME);pieces(ctx,-60,H-520,240,'#4a4975',GREEN)
 const logo=await loadImage('/assets/brand/logo-negative.png');if(logo)ctx.drawImage(logo,90,110,360,156)
 ctx.textBaseline='alphabetic';ctx.fillStyle=LIME;ctx.font=`800 40px ${FONT}`;ctx.fillText('TREINO CONCLUÍDO ✓',90,400)
 ctx.fillStyle=OFF;ctx.fillText(fitText(ctx,i.dayName,900,800,84),90,500)
 ctx.fillStyle=LAV;ctx.font=`500 38px ${FONT}`;ctx.fillText(`${i.date} · ${L.week}`,90,565)
 // Número grande
 ctx.fillStyle=LIME;ctx.fillText(fitText(ctx,L.big.value,900,800,230,90),84,820)
 ctx.fillStyle=OFF;ctx.font=`700 52px ${FONT}`;ctx.fillText(L.big.unit,90,895)
 // Três números
 L.stats.forEach((s,k)=>{const x=90+k*310,y=980;ctx.fillStyle='rgba(255,255,255,0.08)';roundRect(ctx,x,y,280,190,[18,48,18,48]);ctx.fill()
  ctx.fillStyle=OFF;ctx.fillText(fitText(ctx,s.value,240,800,70),x+28,y+100);ctx.fillStyle=LAV;ctx.font=`500 34px ${FONT}`;ctx.fillText(s.label,x+28,y+152)})
 // Recordes
 let y=1290
 if(L.records.length){ctx.fillStyle=LIME;ctx.font=`800 46px ${FONT}`;ctx.fillText('🏆 NOVO RECORDE',90,y);y+=70
  for(const r of L.records){ctx.fillStyle=OFF;ctx.fillText(fitText(ctx,`${r.name} · ${r.text}`,900,700,44),90,y);y+=64}}
 // Rodapé
 ctx.fillStyle=LIME;roundRect(ctx,90,H-330,W-180,150,[20,60,20,60]);ctx.fill()
 ctx.fillStyle=NAVY;ctx.fillText(fitText(ctx,L.coach??'Foco. Disciplina. Estratégia.',W-260,800,50),130,H-262)
 ctx.font=`600 36px ${FONT}`;ctx.fillText('369wellness.app',130,H-210)
 return canvasBlob(c)
}

export async function progressReportImage(r:ReportInput):Promise<Blob>{
 await fontsReady()
 const W=1080,H=1350,c=document.createElement('canvas');c.width=W;c.height=H
 const ctx=c.getContext('2d');if(!ctx)throw Error('Este aparelho não gera imagens.')
 ctx.fillStyle=OFF;ctx.fillRect(0,0,W,H)
 ctx.fillStyle=NAVY;roundRect(ctx,0,0,W,250,[0,0,0,90]);ctx.fill();pieces(ctx,W-230,30,150,'#4a4975',LIME)
 const logo=await loadImage('/assets/brand/logo-negative.png');if(logo)ctx.drawImage(logo,60,28,196,85)
 ctx.fillStyle=OFF;ctx.fillText(fitText(ctx,`Evolução de ${r.student}`,780,800,56),60,205)
 ctx.fillStyle='#626274';ctx.font=`500 32px ${FONT}`;ctx.fillText(fitText(ctx,`${r.period} · por ${r.coach}`,960,500,32),60,305)
 // Barras: treinos por semana (verde) e volume (texto em cima).
 const weeks=r.weekly.slice(-8),bx=60,by=360,bw=W-120,bh=380
 ctx.fillStyle='#fff';roundRect(ctx,bx,by,bw,bh+110,[16,44,16,44]);ctx.fill()
 ctx.fillStyle=NAVY;ctx.font=`800 36px ${FONT}`;ctx.fillText('Treinos por semana',bx+30,by+55);if(weeks.some(w=>w.volume>0)){ctx.fillStyle='#626274';ctx.font=`500 26px ${FONT}`;ctx.fillText('embaixo: peso levantado na semana (t = mil kg)',bx+380,by+55)}
 const maxT=Math.max(1,...weeks.map(w=>w.treinos)),slot=(bw-60)/Math.max(1,weeks.length)
 weeks.forEach((w,k)=>{const h=Math.round((bh-150)*w.treinos/maxT),x=bx+30+k*slot+slot*0.2,top=by+bh-h
  ctx.fillStyle=k===weeks.length-1?LIME:NAVY;roundRect(ctx,x,top,slot*0.6,Math.max(h,4),[10,10,0,0]);ctx.fill()
  ctx.fillStyle=NAVY;ctx.font=`800 30px ${FONT}`;ctx.textAlign='center';ctx.fillText(String(w.treinos),x+slot*0.3,top-12)
  ctx.fillStyle='#626274';ctx.font=`500 24px ${FONT}`;ctx.fillText(w.label,x+slot*0.3,by+bh+40)
  if(w.volume>0){ctx.fillText(`${w.volume>=1000?(w.volume/1000).toFixed(1).replace('.',',')+' t':fmtInt(w.volume)+' kg'}`,x+slot*0.3,by+bh+75)}
  ctx.textAlign='left'})
 // Destaques e recordes
 let y=by+bh+170
 const block=(title:string,lines:string[])=>{if(!lines.length)return;ctx.fillStyle=GREEN;ctx.font=`800 34px ${FONT}`;ctx.fillText(title,60,y);y+=52
  for(const l of lines){if(y>H-90)break;ctx.fillStyle=NAVY;ctx.fillText(fitText(ctx,'• '+l,W-120,500,30,22),60,y);y+=46};y+=18}
 block('Destaques',r.highlights.slice(0,4));block('🏆 Recordes',r.marks.slice(0,4).map(m=>`${m.name}: ${m.text}`))
 ctx.fillStyle=LIME;ctx.fillRect(0,H-56,W,56);ctx.fillStyle=NAVY;ctx.font=`700 28px ${FONT}`;ctx.fillText('369 WELLNESS · Foco. Disciplina. Estratégia.',60,H-18)
 return canvasBlob(c)
}

// Compartilha (celular: abre Instagram, WhatsApp…) ou baixa a imagem (computador).
export async function shareOrDownload(blob:Blob,fileName:string,text:string):Promise<'compartilhado'|'baixado'|'cancelado'>{
 const file=new File([blob],fileName,{type:'image/png'})
 const nav=navigator as Navigator&{canShare?:(d:ShareData)=>boolean}
 if(nav.share&&nav.canShare?.({files:[file]})){try{await nav.share({files:[file],text});return 'compartilhado'}catch(err){if((err as Error)?.name==='AbortError')return 'cancelado'}}
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=fileName;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000)
 return 'baixado'
}
