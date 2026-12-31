'use strict';
(() => {
 const root=document.documentElement,scene=document.querySelector('.scene'),top=document.getElementById('obsTop'),list=document.getElementById('obsTopList'),toast=document.getElementById('catchToast');
 const params=new URLSearchParams(location.search);
 const scale=window.CGamerCatchCard.normalizeScale(params.get('cardScale')||1);
 root.style.setProperty('--catch-scale',String(scale));
 const layoutApi=window.CGamerWidgetLayout;
 const parse=value=>{try{return JSON.parse(value||'{}');}catch{return {};}};
 const layout=layoutApi?.normalize(parse(params.get('layout')));
 const templates=layoutApi?.normalizeTemplates(parse(params.get('templates')));
 if(params.has('layout')&&layout){
  root.classList.add('custom-widget-layout');
  for(const [id,selector] of Object.entries({catch:'#catchToast',top:'#obsTop',hud:'.hud',alert:'#streamAlert'})){
   const el=document.querySelector(selector),v=layout[id];if(!el)continue;
   el.dataset.widgetPosition=id;
   for(const [key,value] of Object.entries({'--widget-x':v.x+'%','--widget-y':v.y+'%','--widget-scale':v.scale,'--widget-opacity':v.opacity}))el.style.setProperty(key,String(value));
  }
 }
 const alertBox=document.getElementById('streamAlert'),alertQueue=[];let alertTimer=null;
 function nextAlert(){
  alertTimer=null;
  if(!alertQueue.length){if(alertBox)alertBox.hidden=true;return;}
  alertBox.textContent=alertQueue.shift();alertBox.hidden=false;
  alertTimer=setTimeout(nextAlert,5000);
 }
 const weatherNames={sunny:'☀ ЯСНО',cloudy:'☁ ОБЛАЧНО',rain:'🌧 ДОЖДЬ',night:'🌙 ВЕЧЕР'};
 const revision=document.currentScript?.src?new URL(document.currentScript.src).searchParams.get('v'):'';
 let sceneTimer,topTimer,catchTimer,sceneVisible=false,lastCatch=null,sceneActive=false,sceneDeadline=0,catchDeadline=0;
 function updateHud(s){
  const queue=document.getElementById('queue'),status=document.getElementById('status');
  if(!queue||!status)return;
  document.getElementById('queueCount').textContent=(Number(s.count)||0)+' в очереди';
  queue.replaceChildren();
  const rows=Array.isArray(s.queue)?s.queue:[];
  rows.slice(0,4).forEach((p,i)=>{
   const row=document.createElement('div'),rank=document.createElement('span'),name=document.createElement('b'),meta=document.createElement('small');
   row.className='queue-item'+(i===0&&s.active?' active':'');rank.className='number';rank.textContent=String(i+1).padStart(2,'0');
   name.textContent=p.name||'Рыбак';meta.textContent=String(p.platform||'chat').toUpperCase()+' · '+(i===0&&s.active?'ЛОВИТ…':'ОЖИДАНИЕ');
   row.append(rank,name,meta);queue.append(row);
  });
  if(!rows.length){const empty=document.createElement('span');empty.className='empty';empty.textContent='Ожидаем рыбаков из чата…';queue.append(empty);}
  status.textContent=s.active&&rows[0]?rows[0].name+(s.phase==='bite'?' — поклёвка!':' забрасывает удочку…'):lastCatch?lastCatch.username+' поймал: '+lastCatch.displayName:'Забрасываем удочку…';
 }
 function visible(value){
  scene.classList.toggle('live',value);
  if(value!==sceneVisible){sceneVisible=value;root.classList.toggle('scene-suspended',!value);if(value)window.dispatchEvent(new Event('cgamer-scene-resume'));}
 }
 function refreshVisibility(){
  clearTimeout(sceneTimer);
  const deadline=Math.max(sceneDeadline,catchDeadline),remaining=deadline-Date.now();
  visible(sceneActive||remaining>0);
  if(!sceneActive&&remaining>0)sceneTimer=setTimeout(refreshVisibility,Math.min(60000,remaining)+1);
 }
 function until(timer,deadline,show,hide){
  clearTimeout(timer);
  if(!deadline||deadline<=Date.now()){hide();return null;}
  show();return setTimeout(hide,Math.min(60000,deadline-Date.now()));
 }
 function updateScene(s){
  if(!s)return;
  scene.dataset.phase=s.phase||'waiting';scene.dataset.weather=s.weather||'sunny';
  scene.classList.toggle('biting',s.phase==='bite');
  document.getElementById('weather').textContent=weatherNames[s.weather]||weatherNames.sunny;
  updateHud(s);
  sceneActive=!!(s.active||s.count>0);sceneDeadline=s.until||s.sceneUntil||0;refreshVisibility();
 }
 function showTop(rows,deadline,title='ТОП РЫБАКОВ'){
  top.querySelector('h2').textContent='🏆 '+title;
  list.replaceChildren();
  if(!Array.isArray(rows)||!rows.length){const li=document.createElement('li');li.className='top-empty';li.textContent='Пока нет улова';list.append(li);}
  else rows.slice(0,5).forEach((p,i)=>{
   const li=document.createElement('li'),rank=document.createElement('span'),name=document.createElement('b'),score=document.createElement('small');
   li.className='top-row';rank.className='top-rank';rank.textContent=String(i+1).padStart(2,'0');
   name.textContent=p.username||'Рыбак';score.textContent=(Number(p.points)||0)+' оч. · '+(Number(p.catches)||0)+' ул.';
   li.append(rank,name,score);list.append(li);
  });
  topTimer=until(topTimer,deadline,()=>top.classList.add('show'),()=>top.classList.remove('show'));
 }
 function showCatch(value,deadline){
  if(value){lastCatch=value;window.CGamerCatchCard.render(toast,value);}else if(!deadline){lastCatch=null;}
  catchDeadline=deadline||0;
  catchTimer=until(catchTimer,deadline,()=>toast.classList.add('show'),()=>{toast.classList.remove('show');refreshVisibility();});
  refreshVisibility();
 }
 function count(value){const el=document.getElementById('caughtCount');if(el)el.textContent='УЛОВ: '+(Number(value)||0);}
 const stream=new EventSource('/overlay/events'+(revision?'?v='+encodeURIComponent(revision):''));
 function listen(name,fn){stream.addEventListener(name,e=>{try{fn(JSON.parse(e.data));}catch{}});}
 listen('reload',()=>{stream.close();window.location.reload();});
 listen('snapshot',s=>{showCatch(s.catch,s.catchUntil);count(s.catchCount);updateScene({...s.scene,until:s.sceneUntil});showTop(s.top,s.topUntil,s.topTitle);});
 listen('scene',updateScene);listen('top',s=>showTop(s.rows,s.until,s.title));listen('count',s=>count(s.count));listen('catch',s=>{showCatch(s.value,s.until);count(s.count);});
 listen('stream-alert',s=>{
  if(params.get('alerts')!=='1'||!layoutApi||!alertBox)return;
  const kind=layoutApi.alertKind(s.type),message=layoutApi.formatAlert(kind,s,templates);
  if(!message)return;
  alertQueue.push(message);if(alertQueue.length>8)alertQueue.shift();
  if(alertTimer===null)nextAlert();
 });
})();
