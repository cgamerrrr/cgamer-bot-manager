'use strict';
(() => {
 const api=window.cgamer, root=document.documentElement;
 const toggle=document.getElementById('widgetToggle'), lock=document.getElementById('widgetLock'), close=document.getElementById('widgetClose');
 const pin=document.getElementById('widgetPin'),minimize=document.getElementById('widgetMinimize');
 const list=document.getElementById('overlayLeaderboard'), top=document.getElementById('toggleTop');
 const resize=document.getElementById('widgetResize');
 let state={enabled:false,locked:false},collapsed=false;
 api?.onFishingDisplay?.(shown=>{
  root.classList.toggle('scene-suspended',!shown);
  if(shown)window.dispatchEvent(new Event('cgamer-scene-resume'));
 });
 function apply(value){
  if(!value)return;state=value;
  root.classList.toggle('widget-mode',!!state.enabled);
  root.classList.toggle('obs-mode',!!state.enabled||new URLSearchParams(location.search).get('obs')==='1');
  toggle.textContent=state.enabled?'Окно':'Виджет';
  lock.hidden=!state.enabled;lock.textContent=state.locked?'Открепить':'Закрепить';
  if(pin){pin.hidden=!!state.enabled;pin.textContent=state.pinned===false?'Поверх':'Поверх ✓';pin.setAttribute('aria-pressed',String(state.pinned!==false));}
 }
 async function action(name){try{const r=await api?.fishingWidgetAction?.(name);if(r?.state)apply(r.state);}catch{}}
 toggle?.addEventListener('click',()=>action(state.enabled?'disable':'enable'));
 lock?.addEventListener('click',()=>action(state.locked?'unlock':'lock'));
 close?.addEventListener('click',()=>action('close'));
 minimize?.addEventListener('click',()=>api?.fishingWindowAction?.('minimize').catch(()=>{}));
 pin?.addEventListener('click',()=>api?.fishingWindowAction?.(state.pinned===false?'pin':'unpin').then(r=>{if(r?.state)apply(r.state);}).catch(()=>{}));
 api?.onFishingWidget?.(apply);
 api?.fishingWidgetGet?.().then(r=>apply(r?.state)).catch(()=>{});
 function render(stats){
  if(!list||!stats)return;
  const rows=Array.isArray(stats.leaderboard)?stats.leaderboard.slice(0,5):[];
  list.replaceChildren();
  if(!rows.length){const empty=document.createElement('li');empty.className='top-empty';empty.textContent='Пока нет улова';list.append(empty);return;}
  rows.forEach((p,i)=>{
   const row=document.createElement('li'),rank=document.createElement('span'),name=document.createElement('b'),score=document.createElement('small');
   row.className='top-row';rank.className='top-rank';rank.textContent=String(i+1).padStart(2,'0');
   name.textContent=String(p.username||'Рыбак');name.title=name.textContent;
   score.textContent=(Number(p.points)||0)+' оч. · '+(Number(p.catches)||0)+' ул.';
   row.title=String(p.platform||'').toUpperCase();row.append(rank,name,score);list.append(row);
  });
 }
 api?.onFishingStats?.(render);
 let topTimer;
 api?.onFishingTop?.(value=>{
  const rows=Array.isArray(value)?value:value?.rows;
  render({leaderboard:rows});
  const panel=list?.closest('.leaderboard-panel');if(!panel)return;
  const title=panel.querySelector('header b');if(title)title.textContent='🏆 '+(value?.title||'ТОП РЫБАКОВ');
  panel.classList.add('top-visible');clearTimeout(topTimer);
  topTimer=setTimeout(()=>panel.classList.remove('top-visible'),value?.duration||12000);
 });
 api?.fishingStatsGet?.().then(r=>render(r?.stats)).catch(()=>{});
 top?.addEventListener('click',()=>{collapsed=!collapsed;list.hidden=collapsed;top.textContent=collapsed?'+':'−';top.setAttribute('aria-expanded',String(!collapsed));});
 let start=null,frame=0,pending=null;
 function send(){frame=0;if(pending){api?.fishingWidgetResize?.(pending).catch(()=>{});pending=null;}}
 resize?.addEventListener('pointerdown',e=>{
  if(!state.enabled||state.locked||e.button!==0)return;
  e.preventDefault();start={x:e.screenX,y:e.screenY,width:window.outerWidth,height:window.outerHeight};
  resize.setPointerCapture(e.pointerId);
 });
 resize?.addEventListener('pointermove',e=>{
  if(!start)return;
  pending={width:start.width+e.screenX-start.x,height:start.height+e.screenY-start.y};
  if(!frame)frame=requestAnimationFrame(send);
 });
 const end=()=>{start=null;if(frame){cancelAnimationFrame(frame);frame=0;send();}};
 resize?.addEventListener('pointerup',end);resize?.addEventListener('pointercancel',end);resize?.addEventListener('lostpointercapture',end);
})();
