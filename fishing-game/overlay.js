'use strict';
const canvas=document.getElementById('water'),ctx=canvas.getContext('2d');
const game=window.CGamerFishingEngine;
const queueEl=document.getElementById('queue'),statusEl=document.getElementById('status'),countEl=document.getElementById('caughtCount'),queueCount=document.getElementById('queueCount'),toast=document.getElementById('catchToast'),bobber=document.getElementById('bobber');
let queuePaused=false;
let width=0,height=0,tick=0,caught=0,queue=[],active=false,weatherIndex=0,castTimers=[],advanceTimer=null,queueId=0,queueRestored=false,currentCatchEventId=null,currentCatchFish=null;
let settings={autoCatch:true,weatherMode:'auto',bitsMinimum:100,rewardKeywords:'рыбалка, fishing, удочка, cast',cooldownSeconds:30,command:'!рыба',queueLimit:50,castDurationMs:2600,biteDurationMs:1600,fishWeights:{'Окунь':35,'Карась':35,'Щука':18,'Золотой карп':9,'Лунная рыба':3},fishCatalog:{}};
const joinCooldown=game.createCooldownTracker({limit:5000});
const weatherModes=['sunny','cloudy','rain','night'];
const weather=['☀ ЯСНО','☁ ОБЛАЧНО','🌧 ДОЖДЬ','🌙 ВЕЧЕР'];
const fish=[{name:'Окунь',emoji:'🐟',rarity:'Обычная',weight:1},{name:'Карась',emoji:'🐠',rarity:'Обычная',weight:1},{name:'Щука',emoji:'🐡',rarity:'Редкая',weight:3},{name:'Золотой карп',emoji:'🐠',rarity:'Эпическая',weight:7},{name:'Лунная рыба',emoji:'🌟',rarity:'Легендарная',weight:15}];
function resize(){width=canvas.width=innerWidth*devicePixelRatio;height=canvas.height=innerHeight*devicePixelRatio;ctx.setTransform(devicePixelRatio,0,0,devicePixelRatio,0,0)}
addEventListener('resize',resize);resize();
function draw(){
 tick+=.012;ctx.clearRect(0,0,width,height);const w=innerWidth,h=innerHeight;
 for(let i=0;i<18;i++){const y=h*.55+i*13+Math.sin(tick+i)*3;ctx.beginPath();ctx.moveTo(w*.38+i*3,y);ctx.bezierCurveTo(w*.48+i*3,y-3,w*.7+i*2,y+3,w*.91,y);ctx.strokeStyle='rgba(190,230,224,'+(0.07+(i%3)*.025)+')';ctx.lineWidth=1.5;ctx.stroke()}
 // Small schools of fish swim beneath the surface; motion stays on the water layer.
 const swimmers=[{y:.69,s:1.0,speed:.42,phase:0,color:'#b8d9d0'},{y:.78,s:.72,speed:-.28,phase:2.1,color:'#8fc2c0'},{y:.88,s:.55,speed:.19,phase:4.4,color:'#d2b77e'}];
 for(const fish of swimmers){
  const x=((tick*fish.speed+fish.phase)%(w+100)+w+100)%(w+100)-50;
  const y=h*fish.y+Math.sin(tick*1.7+fish.phase)*7;
  const direction=fish.speed>=0?1:-1;
  ctx.save();ctx.translate(x,y);ctx.scale(direction*fish.s,fish.s);
  ctx.globalAlpha=.48;ctx.fillStyle=fish.color;ctx.beginPath();ctx.ellipse(0,0,17,7,0,0,Math.PI*2);ctx.fill();
  ctx.beginPath();ctx.moveTo(-14,0);ctx.lineTo(-25,-8);ctx.lineTo(-25,8);ctx.closePath();ctx.fill();
  ctx.beginPath();ctx.arc(9,-1,1.1,0,Math.PI*2);ctx.fillStyle='#102c3d';ctx.fill();
  ctx.restore();
 }
 for(let i=0;i<9;i++){const x=w*(.48+(i*.061)% .48),y=h*(.72+((tick*.018+i*.13)% .23));ctx.beginPath();ctx.arc(x,y,1.5+(i%3)*.7,0,Math.PI*2);ctx.strokeStyle='rgba(202,235,226,.22)';ctx.lineWidth=1;ctx.stroke();}
 requestAnimationFrame(draw);
}
draw();
function renderQueue(){if(queueRestored)window.cgamer?.fishingQueueUpdate?.(queue.map((item,index)=>({id:item.id,name:item.name,platform:item.platform,active:index===0&&active})));queueEl.replaceChildren();queue.slice(0,4).forEach((item,i)=>{const row=document.createElement('div');row.className='queue-item'+(i===0&&active?' active':'');const number=document.createElement('span');number.className='number';number.textContent=String(i+1).padStart(2,'0');const name=document.createElement('b');name.textContent=item.name;const small=document.createElement('small');const platformLabel=({twitch:'TWITCH',goodgame:'GOODGAME',youtube:'YOUTUBE',kick:'KICK',vk:'VK'})[item.platform]||'CHAT';small.textContent=platformLabel+' · '+(i===0&&active?'ЛОВИТ…':'ОЖИДАНИЕ');row.append(number,name,small);queueEl.append(row)});if(!queue.length){const empty=document.createElement('span');empty.className='empty';empty.textContent='Ожидаем рыбаков из чата…';queueEl.append(empty)}queueCount.textContent=queue.length+' в очереди';}
async function showCatch(item,username,platform,fishId=item.name,eventId){let result;try{result=await window.cgamer?.fishingRecordCatch?.({username,fishName:fishId,platform,eventId});}catch{result={ok:false};}if(!result||result.ok===false){statusEl.textContent='Не удалось сохранить улов '+username+' — повтори подсечку';return false;}if(result.duplicate===true){statusEl.textContent='Этот улов уже сохранён — повторное начисление предотвращено';return true;}caught++;toast.innerHTML='';const strong=document.createElement('strong');strong.textContent=item.emoji+' '+item.name;const small=document.createElement('small');const platformLabel=({twitch:'TWITCH',goodgame:'GOODGAME',youtube:'YOUTUBE',kick:'KICK',vk:'VK'})[platform]||'CHAT';small.textContent=platformLabel+' • '+item.rarity+' • +'+item.weight+' очков';if(item.image){const image=document.createElement('img');image.src=item.image;image.alt='';image.className='catch-image';toast.append(image);}toast.append(strong,small);toast.classList.add('show');setTimeout(()=>toast.classList.remove('show'),3200);countEl.textContent='УЛОВ: '+caught;return true;}
function cast(name,platform='twitch'){const clean=game.sanitizeName(name),source=['twitch','goodgame','youtube','kick','vk'].includes(String(platform).toLowerCase())?String(platform).toLowerCase():'twitch',key=game.viewerIdentityKey(clean,source),now=Date.now();if(queue.length>=settings.queueLimit||queue.some(x=>x.platform===source&&x.name.toLocaleLowerCase('ru-RU')===clean.toLocaleLowerCase('ru-RU'))||!joinCooldown.allow(key,now,settings.cooldownSeconds*1000))return false;queue.push({id:'fish-'+(++queueId),name:clean,platform:source});renderQueue();if(!active)nextCast();return true;}
function clearCastTimers(){document.querySelector('.scene').classList.remove('biting');castTimers.forEach(clearTimeout);castTimers=[];clearTimeout(advanceTimer);advanceTimer=null;}
function queueAction(action){
 if(action==='pause-queue'){queuePaused=true;statusEl.textContent='Очередь на паузе. Текущий заброс завершится.';return;}
 if(action==='resume-queue'){queuePaused=false;statusEl.textContent='Очередь продолжена';nextCast();return;}
 if(resolvingPlayer){statusEl.textContent='Дождитесь сохранения текущего улова';return;}if(action&&typeof action==='object'&&action.type==='remove'&&typeof action.id==='string'){const index=queue.findIndex(item=>item.id===action.id);if(index<0)return;const [removed]=queue.splice(index,1);if(index===0&&active){clearCastTimers();currentCatchEventId=null;currentCatchFish=null;active=false;bobber.style.transform='';bobber.style.animationDuration='2.4s';advanceTimer=setTimeout(()=>{advanceTimer=null;nextCast()},300)}statusEl.textContent=removed.name+' удалён из очереди модератором';renderQueue();return;}if(action==='skip-current'){if(!active||!queue.length)return;const skipped=queue.shift();currentCatchEventId=null;currentCatchFish=null;clearCastTimers();active=false;bobber.style.transform='';bobber.style.animationDuration='2.4s';statusEl.textContent=skipped.name+' пропущен модератором';renderQueue();advanceTimer=setTimeout(()=>{advanceTimer=null;nextCast()},300)}else if(action==='clear-queue'){currentCatchEventId=null;currentCatchFish=null;clearCastTimers();queue=[];active=false;bobber.style.transform='';bobber.style.animationDuration='2.4s';statusEl.textContent='Очередь очищена модератором';renderQueue();}}

function addFishingEvent(event){const payload=event?.payload||{};let accepted=false,reason='';if(event?.type==='twitch.channel-points-redemption'&&settings.enableChannelPoints!==false&&String(settings.rewardKeywords).split(',').some(k=>k.trim()&&String(payload.rewardTitle||'').toLocaleLowerCase('ru-RU').includes(k.trim().toLocaleLowerCase('ru-RU')))){accepted=true;reason='активировал награду';}else if(event?.type==='twitch.cheer'&&settings.enableBits!==false&&Number(payload.bits)>=settings.bitsMinimum){accepted=true;reason='поддержал стрим Bits';}else if(['twitch.subscription','twitch.resubscription'].includes(event?.type)&&settings.enableSubscriptions!==false){accepted=true;reason='поддержал стрим подпиской';}else if(['twitch.subscription.gift','twitch.subscription.gift-bomb'].includes(event?.type)&&settings.enableGiftSubscriptions!==false){accepted=true;reason='поддержал стрим подарочной подпиской';}if(accepted&&cast(payload.username)){statusEl.textContent=payload.username+' '+reason;}}
function restoreQueue(snapshot){if(!Array.isArray(snapshot))return;queueRestored=true;currentCatchEventId=null;currentCatchFish=null;clearCastTimers();active=false;biteWindowOpen=false;resolvingPlayer=null;queue=snapshot.slice(0,Math.max(1,Math.min(500,Number(settings.queueLimit)||50))).filter(item=>item&&typeof item.name==='string').map(item=>({id:typeof item.id==='string'&&/^fish-\d{1,12}$/.test(item.id)?item.id:'fish-'+(++queueId),name:game.sanitizeName(item.name),platform:['twitch','goodgame','youtube','kick','vk'].includes(String(item.platform||'').toLowerCase())?String(item.platform).toLowerCase():'twitch'}));queueId=Math.max(queueId,...queue.map(item=>Number(String(item.id).replace(/^fish-/,'') )||0));renderQueue();if(queue.length){statusEl.textContent='Очередь восстановлена после повторного открытия оверлея';nextCast();}}
window.addEventListener('message',event=>{if(event.data?.type==='cgamer-fishing-chat')addFromChat(event.data.message);if(event.data?.type==='cgamer-fishing-cast'||event.data?.type==='cgamer-fishing-demo-cast')cast(event.data.name);if(event.data?.type==='cgamer-fishing-event')addFishingEvent(event.data.event);if(event.data?.type==='cgamer-fishing-queue-action')queueAction(event.data.action)});
if(window.cgamer?.onFishingQueueRestore)window.cgamer.onFishingQueueRestore(restoreQueue);
if(window.cgamer?.onFishingChat)window.cgamer.onFishingChat(addFromChat);
if(window.cgamer?.onFishingQueueAction)window.cgamer.onFishingQueueAction(queueAction);
if(window.cgamer?.onFishingEvent)window.cgamer.onFishingEvent(addFishingEvent);
if(window.cgamer?.onFishingSettings)window.cgamer.onFishingSettings(value=>{if(value&&typeof value==='object'){settings={...settings,...value};applyWeather();}});

let biteWindowOpen=false,resolvingPlayer=null;
async function finishBite(player,success){
 if(!active||queue[0]!==player||resolvingPlayer)return;
 clearCastTimers();biteWindowOpen=false;document.querySelector('.scene').classList.remove('biting');
 resolvingPlayer=player;
 bobber.style.transform='';bobber.style.animationDuration='2.4s';
 if(success){
  const selected=currentCatchFish||(currentCatchFish=game.chooseFish(Math.random,settings.fishWeights,settings.fishCatalog));
  const meta=settings.fishCatalog?.[selected.name]||{};
  const item={...selected,...meta,name:meta.displayName||selected.name,weight:Number.isFinite(Number(meta.points))?Number(meta.points):selected.weight};
  const eventId=currentCatchEventId||(globalThis.crypto?.randomUUID?.()||String(Date.now())+'-'+Math.random().toString(16).slice(2));
  currentCatchEventId=eventId;
  const saved=await showCatch(item,player.name,player.platform,selected.name,eventId);
  if(saved){currentCatchEventId=null;currentCatchFish=null;statusEl.textContent=player.name+' поймал: '+item.name;}
  else{resolvingPlayer=null;active=true;biteWindowOpen=true;bobber.style.transform='translateY(-18px)';statusEl.textContent='Улов '+player.name+' пока не сохранён. Повтори !подсечь — попытка не потеряна.';renderQueue();return;}
 }else{currentCatchEventId=null;currentCatchFish=null;statusEl.textContent=player.name+' не успел подсечь — рыба сорвалась!';}
 if(queue[0]!==player){resolvingPlayer=null;return;}
 queue.shift();resolvingPlayer=null;active=false;renderQueue();
 advanceTimer=setTimeout(()=>{advanceTimer=null;nextCast()},1500);
}
function nextCast(){
 if(active||queuePaused||!queue.length)return;
 active=true;biteWindowOpen=false;
 const player=queue[0];
 statusEl.textContent=player.name+' забрасывает удочку…';
 renderQueue();bobber.style.animationDuration='.45s';
 castTimers.push(setTimeout(()=>{
  if(!active||queue[0]!==player)return;
  biteWindowOpen=true;document.querySelector('.scene').classList.add('biting');
  statusEl.textContent=settings.autoCatch!==false?'Поклёвка! Автоматическая подсечка…':'ПОКЛЁВКА! '+player.name+', пиши !подсечь или !hook!';
  bobber.style.transform='translateY(-18px)';
  castTimers.push(setTimeout(()=>finishBite(player,settings.autoCatch!==false),Math.max(700,Number(settings.biteDurationMs)||1600)));
 },Math.max(500,Number(settings.castDurationMs)||2600)));
}
function tryHook(message){
 if(!active||!biteWindowOpen||!queue.length)return false;
 const player=queue[0];
 const username=game.sanitizeName(message.username||message.displayName||'Зритель');
 const sameName=username.toLocaleLowerCase('ru-RU')===player.name.toLocaleLowerCase('ru-RU');
 const platform=String(message.platform||'twitch').toLowerCase();
 if(!sameName||platform!==player.platform)return false;
 finishBite(player,true);
 return true;
}
function addFromChat(message){
 if(!message||!['twitch','goodgame','youtube','kick','vk'].includes(String(message.platform||'').toLowerCase()))return;
 const text=String(message.text||'').trim();
 const command=text.split(/\s+/,1)[0].toLocaleLowerCase('ru-RU');
 if(game.isHookCommand(command)){if(tryHook(message))return;return;}
 if(settings.enableChatCommands===false||!(command===settings.command.toLocaleLowerCase('ru-RU')||game.isFishingCommand(command)))return;
 const name=String(message.username||message.displayName||'Зритель');
 if(cast(name,String(message.platform||'twitch').toLowerCase()))statusEl.textContent=name+' присоединился к рыбалке';
}

renderQueue();
window.cgamer?.fishingOverlayReady?.();
function applyWeather(){
  const fixed=weatherModes.indexOf(settings.weatherMode);
  if(fixed>=0)weatherIndex=fixed;
  document.querySelector('.scene').dataset.weather=weatherModes[weatherIndex];
  document.getElementById('weather').textContent=weather[weatherIndex];
 }
 applyWeather();
 setInterval(()=>{if(settings.weatherMode==='auto'){weatherIndex=(weatherIndex+1)%weather.length;applyWeather();}},45000);
