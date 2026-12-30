'use strict';
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else api.mount(root);
})(typeof window==='undefined'?globalThis:window,function(){
 function mount(win){
  const doc=win.document,bar=doc.querySelector('.top-right');
  if(!bar||doc.getElementById('notificationCenterButton'))return;
  const wrap=doc.createElement('div');wrap.className='notification-center';
  wrap.innerHTML='<button type="button" class="notification-trigger" id="notificationCenterButton" aria-label="Уведомления" aria-expanded="false" aria-controls="notificationCenterPanel"><span class="notification-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5zm5 3h4"/></svg></span><span class="notification-badge" hidden></span></button><section class="notification-panel" id="notificationCenterPanel" aria-label="Последние уведомления" hidden><div class="notification-heading"><b>Уведомления</b><button type="button" class="notification-read-all">Прочитать все</button></div><div class="notification-items"></div><button type="button" class="notification-open-all">Открыть центр событий →</button></section>';
  const trigger=wrap.querySelector('.notification-trigger'),panel=wrap.querySelector('.notification-panel'),badge=wrap.querySelector('.notification-badge');
  bar.prepend(wrap);
  // Keep the popup outside the header's clipped stacking context.
  doc.body.append(panel);
  const list=panel.querySelector('.notification-items'),readAll=panel.querySelector('.notification-read-all');
  function position(){
   if(panel.hidden)return;
   const anchor=trigger.getBoundingClientRect(),width=panel.offsetWidth||Math.min(330,win.innerWidth-16);
   const height=panel.offsetHeight||0,margin=8;
   const left=Math.max(margin,Math.min(anchor.left,win.innerWidth-width-margin));
   const below=anchor.bottom+9,above=anchor.top-height-9;
   const top=below+height<=win.innerHeight-margin?below:Math.max(margin,above);
   panel.style.left=left+'px';panel.style.top=top+'px';
   panel.style.maxHeight=Math.max(80,win.innerHeight-top-margin)+'px';
  }
  function close(){panel.hidden=true;trigger.setAttribute('aria-expanded','false');}
  function render(data={}){
   const unread=Math.max(0,Number(data.unread)||0);
   badge.hidden=!unread;badge.textContent=unread>99?'99+':String(unread);
   trigger.setAttribute('aria-label','Уведомления'+(unread?', непрочитано: '+unread:''));
   readAll.disabled=!unread;list.replaceChildren();
   for(const item of Array.isArray(data.items)?data.items.slice(0,8):[]){
    const b=doc.createElement('button');b.type='button';b.className='notification-item'+(item.read?'':' unread');b.dataset.severity=item.severity||'info';
    const text=doc.createElement('span');text.textContent=item.summary||'Событие';
    const time=doc.createElement('small'),stamp=Date.parse(item.time);time.textContent=Number.isFinite(stamp)?new Date(stamp).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'Время неизвестно';
    b.append(text,time);b.addEventListener('click',()=>{close();win.openNotification?.(item.id);});list.append(b);
   }
   if(!list.children.length){const empty=doc.createElement('p');empty.className='notification-empty';empty.textContent='Уведомлений пока нет.';list.append(empty);}
  }
  trigger.addEventListener('click',()=>{if(!panel.hidden){close();return;}panel.hidden=false;trigger.setAttribute('aria-expanded','true');position();});
  readAll.addEventListener('click',()=>doc.getElementById('managerEventMarkAllRead')?.click());
  panel.querySelector('.notification-open-all').addEventListener('click',()=>{close();win.showPage?.('events');});
  doc.addEventListener('click',event=>{if(!wrap.contains(event.target)&&!panel.contains(event.target))close();});
  win.addEventListener('resize',position);
  win.addEventListener('scroll',position,true);
  doc.addEventListener('keydown',event=>{if(event.key==='Escape'&&!panel.hidden){close();trigger.focus();}});
  win.addEventListener('cgamer-notifications-changed',event=>render(event.detail));
  render(win.notificationPreview?.()||{});
 }
 return {mount};
});
