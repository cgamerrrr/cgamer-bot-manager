'use strict';
const query=new URLSearchParams(location.search),themes=['neon','minimal','space','fishing'];
document.body.dataset.theme=themes.includes(query.get('theme'))?query.get('theme'):'fishing';
if(query.get('background')==='1')document.body.classList.add('themed-background');
document.getElementById('widgets').hidden=query.get('widgets')!=='1';
const alertBox=document.getElementById('alert'),picture=document.getElementById('picture'),sound=document.getElementById('sound');
const labels={'twitch.follow':'Фолловер','twitch.subscription':'Подписка','twitch.resubscription':'Продление','twitch.cheer':'Bits','twitch.raid':'Рейд','fishing.catch':'Улов','clip.created':'Клип','donation':'Донат','fault':'Уведомление'};
let timer=null,queue=[],active=false;
function next(){
 if(active||!queue.length)return;
 const {event,config}=queue.shift();active=true;
 document.getElementById('kind').textContent=labels[event.type]||'Событие';
 const template=config.alertTemplates?.[event.type];
 document.getElementById('message').textContent=template?template.replace(/\{user\}/g,event.user||'').replace(/\{detail\}/g,event.detail||'').replace(/\{count\}/g,String(event.count||1)):
  (event.user?'@'+event.user+' · ':'')+(event.detail||labels[event.type]||'Новое событие');
 alertBox.dataset.animation=config.animation||'slide';
 picture.hidden=true;picture.onload=()=>picture.hidden=false;picture.src='/media/image?'+Date.now();
 sound.src='/media/sound?'+Date.now();void sound.play().catch(()=>{});
 alertBox.hidden=false;timer=setTimeout(()=>{alertBox.hidden=true;active=false;next();},Math.max(2,Math.min(30,Number(config.alertSeconds)||6))*1000);
}
const events=new EventSource('/events');
events.onmessage=e=>{try{const data=JSON.parse(e.data);
 if(data.event?.type==='studio.stats'){
  const list=document.getElementById('leaders');list.replaceChildren();
  for(const row of data.event.rows||[]){const li=document.createElement('li');li.textContent=row.username+' · '+row.points+' оч.';list.append(li);}
  document.getElementById('session').textContent=data.event.live?'Эфир идёт':'Ожидание эфира';return;
 }
 if(!data.config?.alerts)return;queue.push(data);queue=queue.slice(-20);next();
}catch{}};
