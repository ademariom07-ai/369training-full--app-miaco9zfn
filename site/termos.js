// Página pública dos termos: lê os documentos publicados no Supabase (função pública, sem login) e mostra o texto.
// O texto vira elementos com textContent (sem HTML vindo do banco).
(function(){
 var URL='https://elahjmtboqhqqxmoaths.supabase.co/rest/v1/rpc/legal_public_docs',KEY='sb_publishable_U3WJRl0zpZDEFzAgguf3bQ_ihiwn_-O'
 var box=document.getElementById('docs'),nav=document.getElementById('indice')
 function el(tag,text,cls){var e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)inline(e,text);return e}
 function inline(e,text){String(text).split(/(\*\*[^*]+\*\*)/g).forEach(function(p){if(!p)return;if(/^\*\*[^*]+\*\*$/.test(p)){var s=document.createElement('strong');s.textContent=p.slice(2,-2);e.appendChild(s)}else e.appendChild(document.createTextNode(p))})}
 function render(body,into){var ul=null,p=null
  body.replace(/\r/g,'').split('\n').forEach(function(raw){var line=raw.trim()
   if(!line){ul=null;p=null;return}
   if(line.indexOf('# ')===0){ul=p=null;into.appendChild(el('h2',line.slice(2)));return}
   if(line.indexOf('## ')===0){ul=p=null;into.appendChild(el('h3',line.slice(3)));return}
   if(line.indexOf('- ')===0){p=null;if(!ul){ul=el('ul');into.appendChild(ul)}ul.appendChild(el('li',line.slice(2)));return}
   ul=null;if(p){p.appendChild(document.createTextNode(' '));inline(p,line)}else{p=el('p',line);into.appendChild(p)}})}
 function date(iso){try{return new Date(iso).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'})}catch(e){return ''}}
 fetch(URL,{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+KEY,'Content-Type':'application/json'},body:'{}'}).then(function(r){if(!r.ok)throw new Error(r.status);return r.json()}).then(function(docs){
  box.textContent=''
  if(!Array.isArray(docs)||!docs.length){box.appendChild(el('p','Os documentos estão em revisão e serão publicados em breve.'));return}
  docs.forEach(function(d){var a=el('a',d.title);a.href='#'+d.slug;nav.appendChild(a)
   var art=el('article');art.id=d.slug;render(d.body,art);art.appendChild(el('p','Versão '+d.version+' · em vigor desde '+date(d.published_at),'meta'));box.appendChild(art)})
  if(location.hash){var t=document.getElementById(location.hash.slice(1));if(t)t.scrollIntoView()}
 }).catch(function(){box.textContent='';box.appendChild(el('p','Não foi possível carregar os documentos agora. Tente de novo em instantes.'))})
})()
