'use strict';
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else {root.cgamerWorkspaceMenu=api;api.mount(root);}
})(typeof window==='undefined'?globalThis:window,function(){
 const icons={
  studio:'<rect x="3" y="4" width="18" height="13" rx="3"/><path d="M8 21h8m-4-4v4M7 9h4m-4 4h9"/>',
  overview:'<path d="m3 10 9-7 9 7v10h-6v-6H9v6H3z"/>',
  bot:'<rect x="4" y="7" width="16" height="13" rx="4"/><path d="M12 3v4M8 13h1m6 0h1M9 17h6"/>',
  analytics:'<path d="M4 20h16M7 16v-5m5 5V5m5 11V8"/>',
  platforms:'<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  fishing:'<path d="M5 20 13 4c4 0 7 3 7 7v3m-3 2c0 3 5 3 5 0m-5 0v-2"/>',
  multichat:'<path d="M4 5h16v12H9l-5 4zM8 10h8m-8 3h5"/>',
  commands:'<path d="m5 8 4 4-4 4m7 1h7"/>',
  automation:'<path d="m13 2-9 12h7l-1 8 10-13h-7z"/>',
  translations:'<path d="M3 6h12M9 3v3m3 0c-1 6-4 10-9 12m3-9c1 4 4 7 8 9m1 3 4-11 4 11m-7-4h6"/>',
  events:'<path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5zm5 3h4"/>',
  logs:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8m-8 4h8m-8 4h5"/>',
  settings:'<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="17" r="2"/>',
  admin:'<path d="M12 3 4 6v6c0 5 4 8 8 10 4-2 8-5 8-10V6z"/>'
 };
 const svg=name=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(icons[name]||icons.overview)+'</svg>';
 function normalizePins(value,valid){return Array.isArray(value)?[...new Set(value.filter(id=>valid.includes(id)))].slice(0,8):[];}
 function mount(win){
  const doc=win.document,sidebar=doc.querySelector('.sidebar'),nav=sidebar?.querySelector('nav');
  if(!sidebar||!nav||doc.getElementById('workspaceMenuToggle'))return;
  const buttons=[...nav.querySelectorAll('.nav[data-page]')];
  const ids=buttons.map(b=>b.dataset.page),labels=Object.fromEntries(buttons.map(b=>[b.dataset.page,b.querySelector('span')?.textContent.trim()||b.dataset.page]));
  const read=(key,fallback)=>{try{const raw=win.localStorage.getItem(key);return raw===null?fallback:JSON.parse(raw);}catch{return fallback;}};
  const write=(key,value)=>{try{win.localStorage.setItem(key,JSON.stringify(value));}catch{}};
  const pinKey='cgamer:workspace-pins:v1',compactKey='cgamer:workspace-compact:v1';
  let pins=normalizePins(read(pinKey,['bot','fishing','multichat']),ids);
  let compact=read(compactKey,win.matchMedia?.('(max-width:820px)').matches===true)===true;
  const toggle=doc.createElement('button');toggle.type='button';toggle.id='workspaceMenuToggle';toggle.className='workspace-menu-toggle';
  sidebar.querySelector('.brand')?.after(toggle);
  const favorites=doc.createElement('div');favorites.className='workspace-favorites';nav.prepend(favorites);
  const pin=doc.createElement('button');pin.type='button';pin.className='workspace-pin';pin.id='workspacePin';
  doc.querySelector('.top-right')?.prepend(pin);
  const iconButton=(b,id)=>{const i=b.querySelector('i');if(i){i.innerHTML=svg(id);i.setAttribute('aria-hidden','true');}b.title=labels[id]+(b.getAttribute('aria-keyshortcuts')?' · '+b.getAttribute('aria-keyshortcuts'):'');b.setAttribute('aria-label',labels[id]);};
  buttons.forEach(b=>iconButton(b,b.dataset.page));
  function applyCompact(){
   doc.documentElement.classList.toggle('workspace-compact',compact);
   toggle.textContent=compact?'»':'«  Свернуть меню';
   toggle.title=compact?'Развернуть меню':'Свернуть меню';
   toggle.setAttribute('aria-label',toggle.title);toggle.setAttribute('aria-expanded',String(!compact));
  }
  const current=()=>buttons.find(b=>b.classList.contains('active'))?.dataset.page||'overview';
  function sync(){
   const id=current(),pinned=pins.includes(id);
   pin.textContent=pinned?'★ В избранном':'☆ В избранное';
   pin.disabled=!pinned&&pins.length>=8;
   pin.title=pinned?'Убрать раздел из избранного':pin.disabled?'Можно закрепить до 8 разделов':'Закрепить текущий раздел';
   pin.setAttribute('aria-pressed',String(pinned));
   favorites.querySelectorAll('button').forEach(b=>{const active=b.dataset.workspacePage===id;b.classList.toggle('selected',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
  }
  function renderPins(){
   favorites.replaceChildren();
   const title=doc.createElement('div');title.className='nav-group-title';title.textContent='ИЗБРАННОЕ';favorites.append(title);
   for(const id of pins){
    const b=doc.createElement('button');b.type='button';b.className='workspace-link';b.dataset.workspacePage=id;
    b.innerHTML=svg(id);const label=doc.createElement('span');label.textContent=labels[id];b.append(label);b.title=labels[id];b.setAttribute('aria-label',labels[id]);
    b.addEventListener('click',()=>win.showPage?.(id));favorites.append(b);
   }
   favorites.hidden=!pins.length;sync();
  }
  toggle.addEventListener('click',()=>{compact=!compact;write(compactKey,compact);applyCompact();});
  pin.addEventListener('click',()=>{const id=current();if(!ids.includes(id))return;pins=pins.includes(id)?pins.filter(p=>p!==id):[...pins,id].slice(0,8);write(pinKey,pins);renderPins();});
  const observer=new win.MutationObserver(sync);
  buttons.forEach(b=>observer.observe(b,{attributes:true,attributeFilter:['class']}));
  const overview=doc.getElementById('page-overview'),welcome=overview?.querySelector('.welcome');
  if(welcome){
   const section=doc.createElement('section');section.className='workspace-shortcuts';
   const heading=doc.createElement('h3');heading.textContent='Быстрый доступ';section.append(heading);
   const grid=doc.createElement('div');grid.className='workspace-shortcut-grid';
   const descriptions={bot:'Управление процессом',fishing:'Оверлей и настройки игры',multichat:'Сообщения платформ',analytics:'Статистика канала'};
   for(const id of Object.keys(descriptions).filter(id=>ids.includes(id))){
    const b=doc.createElement('button');b.type='button';b.className='workspace-shortcut';b.innerHTML=svg(id);
    const copy=doc.createElement('span'),name=doc.createElement('b'),detail=doc.createElement('small');
    name.textContent=labels[id];detail.textContent=descriptions[id];copy.append(name,detail);b.append(copy);
    b.addEventListener('click',()=>win.showPage?.(id));grid.append(b);
   }
   section.append(grid);welcome.after(section);
  }
  applyCompact();renderPins();
 }
 return {normalizePins,mount};
});
