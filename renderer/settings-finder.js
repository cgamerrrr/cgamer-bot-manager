'use strict';
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else api.mount(root);
})(typeof window==='undefined'?globalThis:window,function(){
 const normalize=value=>String(value??'').toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 function search(entries,query){
  const words=normalize(query).split(' ').filter(Boolean);
  if(!words.length)return [];
  return entries.map((entry,index)=>{
   const title=normalize(entry.title),context=normalize(entry.section+' '+(entry.group||''));
   if(!words.every(word=>(title+' '+context).includes(word)))return null;
   const term=words.join(' '),score=title===term?0:title.startsWith(term)?1:title.includes(term)?2:3;
   return {entry,index,score};
  }).filter(Boolean).sort((a,b)=>a.score-b.score||a.index-b.index).map(x=>x.entry);
 }
 function mount(win){
  const d=win.document,input=d.getElementById('settingsSearch'),button=d.getElementById('findSetting');
  if(!input||!button||d.getElementById('settingsFinderResults'))return;
  const results=d.createElement('div');results.id='settingsFinderResults';results.className='settings-finder-results';results.hidden=true;
  const status=d.createElement('p');status.className='settings-finder-status';status.setAttribute('role','status');
  const list=d.createElement('div');list.className='settings-finder-list';results.append(status,list);
  input.closest('.toolbar').after(results);
  input.placeholder='Найти настройку во всех разделах';input.setAttribute('aria-label','Поиск настроек во всех разделах');
  input.setAttribute('aria-controls',results.id);
  function index(){
   const names=Object.fromEntries([...d.querySelectorAll('.nav[data-page]')].map(n=>[n.dataset.page,n.querySelector('span')?.textContent.trim()||n.dataset.page]));
   const entries=[];
   for(const page of d.querySelectorAll('.page[id^="page-"]')){
    const id=page.id.slice(5),section=names[id];if(!section)continue;
    for(const node of page.querySelectorAll('label,.setting-title b')){
     if(node.closest('[hidden]')||node.closest('.toolbar')||node.closest('#settingsFinderResults'))continue;
     const clone=node.cloneNode(true);clone.querySelectorAll('input,select,textarea,button,small,svg').forEach(n=>n.remove());
     const title=clone.textContent.trim().replace(/\s+/g,' ');if(!title||title.length>110)continue;
     const card=node.closest('.settings-card,.control-panel');
     const heading=card?.querySelector('.setting-title b');
     const group=heading&&heading!==node?heading.textContent.trim().replace(/\s+/g,' '):'';
     entries.push({title,section,group,page:id,node});
    }
   }
   return entries;
  }
  function close(){results.hidden=true;}
  function open(entry){
   close();win.showPage?.(entry.page);
   const target=entry.node.control||entry.node.querySelector('input,select,textarea')||entry.node;
   entry.node.scrollIntoView?.({block:'center',behavior:'auto'});
   if(!target.matches('input,select,textarea,button'))target.setAttribute('tabindex','-1');
   target.focus({preventScroll:true});
  }
  function render(){
   const query=input.value.trim();if(!query){close();return;}
   const matches=search(index(),query);list.replaceChildren();
   status.textContent=matches.length?'Найдено: '+matches.length+(matches.length>12?' · показаны первые 12':''):'Ничего не найдено. Попробуй другое название.';
   for(const entry of matches.slice(0,12)){
    const item=d.createElement('button');item.type='button';item.className='settings-finder-result';
    const title=d.createElement('b'),context=d.createElement('small');title.textContent=entry.title;
    context.textContent=entry.section+(entry.group?' · '+entry.group:'');
    item.append(title,context);item.addEventListener('click',()=>open(entry));list.append(item);
   }
   results.hidden=false;
  }
  let timer;
  input.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(render,120);});
  button.onclick=()=>{clearTimeout(timer);render();};
  input.addEventListener('keydown',event=>{
   if(event.key==='Escape'){clearTimeout(timer);close();}
   if(event.key==='Enter'){event.preventDefault();clearTimeout(timer);render();}
   if(event.key==='ArrowDown'){event.preventDefault();clearTimeout(timer);render();list.querySelector('button')?.focus();}
  });
  results.addEventListener('keydown',event=>{
   if(event.key==='Escape'){close();input.focus();}
   if(event.key==='ArrowDown'||event.key==='ArrowUp'){
    event.preventDefault();const items=[...list.querySelectorAll('button')],i=items.indexOf(d.activeElement);
    if(event.key==='ArrowUp'&&i<=0)input.focus();else items[i+(event.key==='ArrowDown'?1:-1)]?.focus();
   }
  });
  win.addEventListener('cgamer-page-changed',close);
  input.title='Поиск настроек · Ctrl+Shift+F';
  d.addEventListener('keydown',event=>{
   if(!(event.ctrlKey||event.metaKey)||!event.shiftKey||event.altKey||event.key.toLowerCase()!=='f')return;
   event.preventDefault();win.showPage?.('settings');input.focus();input.select();
  });
  close();
 }
 return {normalize,search,mount};
}); 
