'use strict';
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else {root.cgamerLiveWorkspace=api;api.mount(root);}
})(typeof window==='undefined'?globalThis:window,function(){
 const widgets=[
  {id:'shortcuts',label:'Быстрые переходы',selector:'.workspace-shortcuts'},
  {id:'status',label:'Состояние приложения',selector:'.cards'},
  {id:'control',label:'Управление ботом',selector:'.dashboard-live-control'},
  {id:'platforms',label:'Платформы',selector:'.dashboard-platforms'},
  {id:'activity',label:'Активность',selector:'.dashboard-live'}
 ];
 const presets={
  stream:{label:'Эфир',order:['status','control','shortcuts','platforms','activity'],hidden:[]},
  fishing:{label:'Рыбалка',order:['shortcuts','status','activity','control','platforms'],hidden:[]},
  analytics:{label:'Аналитика',order:['activity','status','platforms','shortcuts','control'],hidden:[]}
 };
 function normalizeLayout(value,fallback=presets.stream){
  const valid=widgets.map(w=>w.id),order=Array.isArray(value?.order)?[...new Set(value.order.filter(id=>valid.includes(id)))]:[];
  return {order:[...order,...valid.filter(id=>!order.includes(id))],hidden:Array.isArray(value?.hidden)?[...new Set(value.hidden.filter(id=>valid.includes(id)))]:[...fallback.hidden]};
 }
 function moveWidget(layout,id,delta){
  const next=normalizeLayout(layout),i=next.order.indexOf(id),j=i+delta;
  if(i>=0&&j>=0&&j<next.order.length)[next.order[i],next.order[j]]=[next.order[j],next.order[i]];
  return next;
 }
 function createHistory(initial='overview'){
  const pages=[initial];let index=0;
  return {
   visit(page){if(!page||pages[index]===page)return;pages.splice(index+1);pages.push(page);if(pages.length>50)pages.shift();index=pages.length-1;},
   back(){return index>0?pages[--index]:null;},
   forward(){return index<pages.length-1?pages[++index]:null;},
   get canBack(){return index>0;},get canForward(){return index<pages.length-1;}
  };
 }
 function mount(win){
  const visibility=()=>win.document.documentElement.classList.toggle('app-background',win.document.hidden);
  win.document.addEventListener('visibilitychange',visibility);visibility();
  const doc=win.document,overview=doc.getElementById('page-overview'),welcome=overview?.querySelector('.welcome');
  if(!welcome||doc.getElementById('liveWorkspace'))return;
  const currentPage=doc.querySelector('.nav.active')?.dataset.page||'overview',history=createHistory(currentPage);
  const navControls=doc.createElement('div');navControls.className='workspace-history';navControls.setAttribute('aria-label','История переходов');
  navControls.innerHTML='<button type="button" aria-label="Назад" title="Назад">←</button><button type="button" aria-label="Вперёд" title="Вперёд">→</button>';
  doc.querySelector('.top-right')?.prepend(navControls);
  const [back,forward]=navControls.querySelectorAll('button');let traversing=false;
  const syncHistory=()=>{back.disabled=!history.canBack;forward.disabled=!history.canForward;};
  function traverse(direction){
   const page=history[direction]();if(!page)return;
   traversing=true;try{win.showPage?.(page);}finally{traversing=false;syncHistory();}
  }
  back.addEventListener('click',()=>traverse('back'));forward.addEventListener('click',()=>traverse('forward'));
  win.addEventListener('cgamer-page-changed',event=>{if(!traversing)history.visit(event.detail);syncHistory();});
  doc.addEventListener('keydown',event=>{
   if(!event.altKey||event.ctrlKey||event.metaKey||event.target?.closest?.('input,textarea,select,[contenteditable="true"]'))return;
   if(event.key==='ArrowLeft'&&history.canBack){event.preventDefault();traverse('back');}
   if(event.key==='ArrowRight'&&history.canForward){event.preventDefault();traverse('forward');}
  });
  syncHistory();
  const key='cgamer:live-workspace:v1';
  let saved={};try{saved=JSON.parse(win.localStorage.getItem(key)||'{}')||{};}catch{}
  const custom={};
  for(const [id,label] of Object.entries(saved.custom||{}).slice(0,8))
   if(/^custom-[1-9]\d{0,5}$/.test(id)&&typeof label==='string'&&label.trim())custom[id]=label.trim().slice(0,30);
  const all=()=>({...presets,...Object.fromEntries(Object.entries(custom).map(([id,label])=>[id,{...presets.stream,label}]))});
  let profile=Object.hasOwn(all(),saved.profile)?saved.profile:'stream',layouts={};
  for(const [id,preset] of Object.entries(all()))layouts[id]=normalizeLayout(saved.layouts?.[id]||preset,preset);
  const save=()=>{try{win.localStorage.setItem(key,JSON.stringify({profile,layouts,custom}));}catch{}};
  const elements=Object.fromEntries(widgets.map(w=>[w.id,overview.querySelector(w.selector)]).filter(([,el])=>el));
  const first=[...overview.children].find(el=>Object.values(elements).includes(el));
  const anchor=doc.createComment('workspace widgets');if(first)first.before(anchor);else welcome.after(anchor);
  const center=doc.createElement('section');center.id='liveWorkspace';center.className='live-workspace';
  center.innerHTML='<div class="live-workspace-head"><div><div class="eyebrow">ПАНЕЛЬ СТРИМЕРА</div><h2>Центр управления эфиром</h2><p>Готовность и быстрые действия в одном месте.</p></div><label class="live-profile">Профиль панели<select aria-label="Профиль панели"></select></label></div><div class="live-readiness" aria-live="polite"></div><div class="live-actions"><button type="button" class="btn primary" data-live-action="startBtn">▶ Запустить бота</button><button type="button" class="btn secondary" data-live-page="multichat">Мультичат</button><button type="button" class="btn secondary" data-live-page="fishing">Рыбалка</button><button type="button" class="btn secondary" data-live-page="platforms">Платформы</button></div><details class="live-layout-editor"><summary>Настроить главную</summary><p>Порядок и видимость блоков сохраняются отдельно для каждого профиля панели.</p><div class="live-layout-list"></div><button type="button" class="btn secondary live-reset">Сбросить профиль</button></details>';
  welcome.after(center);
  const prompt=doc.getElementById('setupPrompt');
  if(prompt){center.after(prompt);prompt.after(anchor);}else center.after(anchor);
  const select=center.querySelector('select'),editor=center.querySelector('.live-layout-list'),readiness=center.querySelector('.live-readiness');
  const profileControls=doc.createElement('div');profileControls.className='live-profile-controls';
  profileControls.innerHTML='<input type="text" maxlength="30" placeholder="Название профиля" aria-label="Название нового профиля"><button type="button" class="btn secondary">Сохранить как профиль</button><button type="button" class="btn secondary live-delete-profile">Удалить профиль</button><span role="status"></span>';
  center.querySelector('.live-layout-editor').append(profileControls);
  function renderProfiles(){
   select.replaceChildren();
   for(const [id,p] of Object.entries(all())){const option=doc.createElement('option');option.value=id;option.textContent=p.label;select.append(option);}
   select.value=profile;
   profileControls.querySelector('.live-delete-profile').disabled=!Object.hasOwn(custom,profile);
   profileControls.querySelector('button').disabled=Object.keys(custom).length>=8;
  }
  const profileName=profileControls.querySelector('input'),profileMessage=profileControls.querySelector('[role=status]');
  profileControls.querySelector('button').addEventListener('click',()=>{
   const label=profileName.value.trim().slice(0,30);
   if(!label||Object.keys(custom).length>=8){profileMessage.textContent='Укажи название. Доступно до 8 своих профилей.';return;}
   let n=1;while(Object.hasOwn(custom,'custom-'+n))n++;
   const id='custom-'+n;custom[id]=label;layouts[id]=normalizeLayout(layouts[profile]);profile=id;
   profileName.value='';profileMessage.textContent='Профиль сохранён.';save();renderProfiles();apply();
  });
  profileControls.querySelector('.live-delete-profile').addEventListener('click',()=>{
   if(!Object.hasOwn(custom,profile))return;
   delete custom[profile];delete layouts[profile];profile='stream';profileMessage.textContent='Профиль удалён.';save();renderProfiles();apply();
  });
  renderProfiles();
  const statusItems={};
  for(const [id,label] of [['bot','Бот'],['twitch','Чат Twitch'],['obs','Сервер OBS']]){
   const row=doc.createElement('div');row.className='live-readiness-item';
   const name=doc.createElement('span'),value=doc.createElement('b');name.textContent=label;value.textContent='Проверка…';row.append(name,value);readiness.append(row);statusItems[id]={row,value};
  }
  function status(id,text,state){
   const item=statusItems[id];if(item.value.textContent!==text)item.value.textContent=text;
   item.row.dataset.state=state;
  }
  function onStatus(s){
   if(!s||typeof s.running!=='boolean')return;
   status('bot',s.running?'Работает':'Остановлен',s.running?'ready':'idle');
   status('twitch',s.twitchConnected?'Подключён':s.running?'Подключение…':'Не подключён',s.twitchConnected?'ready':'idle');
   center.querySelector('[data-live-action]').disabled=s.running;
  }
  win.addEventListener('cgamer-runtime-status',e=>onStatus(e.detail));
  if(typeof currentStatus!=='undefined')onStatus(currentStatus);
  Promise.resolve().then(()=>win.cgamer?.fishingObsGet?.()).then(s=>status('obs',s?.ready?'Сервер готов':'Недоступен',s?.ready?'ready':'idle')).catch(()=>status('obs','Нет данных','idle'));
  center.querySelectorAll('[data-live-page]').forEach(b=>b.addEventListener('click',()=>win.showPage?.(b.dataset.livePage)));
  const configLink=doc.createElement('button');configLink.type='button';configLink.className='btn secondary';configLink.textContent='Профили стрима';
  configLink.addEventListener('click',()=>{win.showPage?.('settings');doc.getElementById('configurationProfiles')?.scrollIntoView?.({block:'start'});});
  center.querySelector('.live-actions').append(configLink);
  const studioLink=doc.createElement('button');studioLink.type='button';studioLink.className='btn secondary';studioLink.textContent='Студия стримера';
  studioLink.addEventListener('click',()=>win.showPage?.('studio'));
  center.querySelector('.live-actions').append(studioLink);
  center.querySelector('[data-live-action]').addEventListener('click',()=>doc.getElementById('startBtn')?.click());
  function apply(){
   select.value=profile;
   const layout=layouts[profile];
   let previous=anchor;
   for(const id of layout.order){const el=elements[id];if(!el)continue;previous.after(el);previous=el;el.classList.toggle('workspace-widget-hidden',layout.hidden.includes(id));}
   editor.replaceChildren();
   layout.order.forEach((id,index)=>{
    const widget=widgets.find(w=>w.id===id);if(!widget||!elements[id])return;
    const row=doc.createElement('div');row.className='live-layout-row';
    const label=doc.createElement('label'),check=doc.createElement('input');check.type='checkbox';check.checked=!layout.hidden.includes(id);
    label.append(check,doc.createTextNode(widget.label));row.append(label);
    check.addEventListener('change',()=>{layout.hidden=check.checked?layout.hidden.filter(x=>x!==id):[...layout.hidden,id];save();apply();});
    for(const [delta,text] of [[-1,'↑'],[1,'↓']]){
     const b=doc.createElement('button');b.type='button';b.textContent=text;b.disabled=index+delta<0||index+delta>=layout.order.length;
     b.setAttribute('aria-label',(delta<0?'Выше: ':'Ниже: ')+widget.label);
     b.addEventListener('click',()=>{layouts[profile]=moveWidget(layout,id,delta);save();apply();});row.append(b);
    }
    editor.append(row);
   });
  }
  select.addEventListener('change',()=>{if(Object.hasOwn(all(),select.value)){profile=select.value;save();renderProfiles();apply();}});
  center.querySelector('.live-reset').addEventListener('click',()=>{layouts[profile]=normalizeLayout(all()[profile]);save();apply();});
  apply();
 }
 return {normalizeLayout,moveWidget,createHistory,mount};
});
