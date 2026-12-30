'use strict';
(() => {
 const root=document.documentElement,scene=document.querySelector('.scene'),top=document.getElementById('obsTop'),list=document.getElementById('obsTopList'),toast=document.getElementById('catchToast');
 const weatherNames={sunny:'☀ ЯСНО',cloudy:'☁ ОБЛАЧНО',rain:'🌧 ДОЖДЬ',night:'🌙 ВЕЧЕР'};
 let sceneTimer,topTimer,catchTimer,sceneVisible=false;
 function visible(value){
  scene.classList.toggle('live',value);
  if(value!==sceneVisible){sceneVisible=value;root.classList.toggle('scene-suspended',!value);if(value)window.dispatchEvent(new Event('cgamer-scene-resume'));}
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
  clearTimeout(sceneTimer);
  if(s.active||s.count>0){visible(true);return;}
  sceneTimer=until(null,s.until||s.sceneUntil,()=>visible(true),()=>visible(false));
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
  if(value){toast.replaceChildren();const who=document.createElement('span'),name=document.createElement('strong'),meta=document.createElement('small');who.className='catch-who';who.textContent='🎣 @'+String(value.username||'Рыбак').replace(/^@/,'')+' поймал';
   name.textContent='🐟 '+value.displayName;meta.textContent=value.rarity+' · +'+value.points+' оч.';toast.append(who,name,meta);}
  catchTimer=until(catchTimer,deadline,()=>toast.classList.add('show'),()=>toast.classList.remove('show'));
 }
 const stream=new EventSource('/overlay/events');
 function listen(name,fn){stream.addEventListener(name,e=>{try{fn(JSON.parse(e.data));}catch{}});}
 listen('snapshot',s=>{updateScene({...s.scene,until:s.sceneUntil});showTop(s.top,s.topUntil,s.topTitle);showCatch(s.catch,s.catchUntil);});
 listen('scene',updateScene);listen('top',s=>showTop(s.rows,s.until,s.title));listen('catch',s=>showCatch(s.value,s.until));
})();
