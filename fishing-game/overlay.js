'use strict';
const game=window.CGamerFishingEngine;
const queueEl=document.getElementById('queue'),statusEl=document.getElementById('status'),countEl=document.getElementById('caughtCount'),queueCount=document.getElementById('queueCount'),toast=document.getElementById('catchToast'),bobber=document.getElementById('bobber');
const sceneElement=document.querySelector('.scene');
function publishScene(){
 if(!queueRestored)return;
 window.cgamer?.fishingSceneState?.({active,count:queue.length,phase:sceneElement.dataset.phase||'waiting',weather:sceneElement.dataset.weather||'sunny'});
}
let queuePaused=false,catchVisualTimer=null,toastHideTimer=null;
let width=0,height=0,tick=0,caught=0,queue=[],active=false,weatherIndex=0,castTimers=[],advanceTimer=null,queueId=0,queueRestored=false,currentCatchEventId=null,currentCatchFish=null;
let settings={autoCatch:true,weatherMode:'auto',bitsMinimum:100,rewardKeywords:'рыбалка, fishing, удочка, cast',cooldownSeconds:30,command:'!рыба',queueLimit:50,castDurationMs:2600,biteDurationMs:1600,fishWeights:{'Окунь':35,'Карась':35,'Щука':18,'Золотой карп':9,'Лунная рыба':3},fishCatalog:{}};
const joinCooldown=game.createCooldownTracker({limit:5000});
const weatherModes=['sunny','cloudy','rain','night'];
const weather=['☀ ЯСНО','☁ ОБЛАЧНО','🌧 ДОЖДЬ','🌙 ВЕЧЕР'];
const fish=[{name:'Окунь',emoji:'🐟',rarity:'Обычная',weight:1},{name:'Карась',emoji:'🐠',rarity:'Обычная',weight:1},{name:'Щука',emoji:'🐡',rarity:'Редкая',weight:3},{name:'Золотой карп',emoji:'🐠',rarity:'Эпическая',weight:7},{name:'Лунная рыба',emoji:'🌟',rarity:'Легендарная',weight:15}];

function renderQueue(){publishScene();if(queueRestored)window.cgamer?.fishingQueueUpdate?.(queue.filter(item=>!item.demo).map(item=>({id:item.id,name:item.name,platform:item.platform,active:item===queue[0]&&active})));queueEl.replaceChildren();queue.slice(0,4).forEach((item,i)=>{const row=document.createElement('div');row.className='queue-item'+(i===0&&active?' active':'');const number=document.createElement('span');number.className='number';number.textContent=String(i+1).padStart(2,'0');const name=document.createElement('b');name.textContent=item.name;const small=document.createElement('small');const platformLabel=({twitch:'TWITCH',goodgame:'GOODGAME',youtube:'YOUTUBE',kick:'KICK',vk:'VK'})[item.platform]||'CHAT';small.textContent=platformLabel+' · '+(i===0&&active?'ЛОВИТ…':'ОЖИДАНИЕ');row.append(number,name,small);queueEl.append(row)});if(!queue.length){const empty=document.createElement('span');empty.className='empty';empty.textContent='Ожидаем рыбаков из чата…';queueEl.append(empty)}queueCount.textContent=queue.length+' в очереди';}
async function showCatch(item,username,platform,fishId=item.name,eventId,demo=false){let result;try{result=demo?{ok:true,catch:{username}}:await window.cgamer?.fishingRecordCatch?.({username,fishName:fishId,platform,eventId});}catch{result={ok:false};}if(!result||result.ok===false){statusEl.textContent='Не удалось сохранить улов '+username+' — повтори подсечку';return false;}if(result.duplicate===true){statusEl.textContent='Этот улов уже сохранён — повторное начисление предотвращено';return true;}if(demo)window.cgamer?.fishingDemoResult?.({name:item.name,rarity:item.rarity,points:item.weight});caught++;sceneElement.classList.add('caught');clearTimeout(catchVisualTimer);catchVisualTimer=setTimeout(()=>sceneElement.classList.remove('caught'),3200);toast.innerHTML='';const who=document.createElement('span');who.className='catch-who';who.textContent='🎣 @'+String(result.catch?.username||username).replace(/^@/,'')+' поймал';toast.append(who);const strong=document.createElement('strong');strong.textContent=item.emoji+' '+item.name;const small=document.createElement('small');const platformLabel=({twitch:'TWITCH',goodgame:'GOODGAME',youtube:'YOUTUBE',kick:'KICK',vk:'VK'})[platform]||'CHAT';small.textContent=platformLabel+' • '+item.rarity+' • +'+item.weight+' очков';if(item.image){const image=document.createElement('img');image.src=item.image;image.alt='';image.className='catch-image';toast.append(image);}toast.append(strong,small);toast.classList.add('show');clearTimeout(toastHideTimer);toastHideTimer=setTimeout(()=>toast.classList.remove('show'),6500);countEl.textContent='УЛОВ: '+caught;return true;}
function cast(name,platform='twitch',demo=false){const clean=game.sanitizeName(name),source=['twitch','goodgame','youtube','kick','vk'].includes(String(platform).toLowerCase())?String(platform).toLowerCase():'twitch',key=game.viewerIdentityKey(clean,source),now=Date.now();if(queue.length>=settings.queueLimit||queue.some(x=>x.platform===source&&x.name.toLocaleLowerCase('ru-RU')===clean.toLocaleLowerCase('ru-RU'))||(!demo&&!joinCooldown.allow(key,now,settings.cooldownSeconds*1000)))return false;queue.push({id:'fish-'+(++queueId),name:clean,platform:source,demo});renderQueue();if(!active)nextCast();return true;}
function clearCastTimers(){document.querySelector('.scene').classList.remove('biting');castTimers.forEach(clearTimeout);castTimers=[];clearTimeout(advanceTimer);advanceTimer=null;}
function queueAction(action){
 if(action==='pause-queue'){queuePaused=true;statusEl.textContent='Очередь на паузе. Текущий заброс завершится.';return;}
 if(action==='resume-queue'){queuePaused=false;statusEl.textContent='Очередь продолжена';nextCast();return;}
 if(resolvingPlayer){statusEl.textContent='Дождитесь сохранения текущего улова';return;}if(action&&typeof action==='object'&&action.type==='remove'&&typeof action.id==='string'){const index=queue.findIndex(item=>item.id===action.id);if(index<0)return;const [removed]=queue.splice(index,1);if(index===0&&active){clearCastTimers();currentCatchEventId=null;currentCatchFish=null;active=false;bobber.style.transform='';bobber.style.animationDuration='2.4s';advanceTimer=setTimeout(()=>{advanceTimer=null;nextCast()},300)}statusEl.textContent=removed.name+' удалён из очереди модератором';renderQueue();return;}if(action==='skip-current'){if(!active||!queue.length)return;const skipped=queue.shift();currentCatchEventId=null;currentCatchFish=null;clearCastTimers();active=false;bobber.style.transform='';bobber.style.animationDuration='2.4s';statusEl.textContent=skipped.name+' пропущен модератором';renderQueue();advanceTimer=setTimeout(()=>{advanceTimer=null;nextCast()},300)}else if(action==='clear-queue'){currentCatchEventId=null;currentCatchFish=null;clearCastTimers();queue=[];active=false;bobber.style.transform='';bobber.style.animationDuration='2.4s';statusEl.textContent='Очередь очищена модератором';renderQueue();}}

function addFishingEvent(event){const payload=event?.payload||{};let accepted=false,reason='';if(event?.type==='twitch.channel-points-redemption'&&settings.enableChannelPoints!==false&&String(settings.rewardKeywords).split(',').some(k=>k.trim()&&String(payload.rewardTitle||'').toLocaleLowerCase('ru-RU').includes(k.trim().toLocaleLowerCase('ru-RU')))){accepted=true;reason='активировал награду';}else if(event?.type==='twitch.cheer'&&settings.enableBits!==false&&Number(payload.bits)>=settings.bitsMinimum){accepted=true;reason='поддержал стрим Bits';}else if(['twitch.subscription','twitch.resubscription'].includes(event?.type)&&settings.enableSubscriptions!==false){accepted=true;reason='поддержал стрим подпиской';}else if(['twitch.subscription.gift','twitch.subscription.gift-bomb'].includes(event?.type)&&settings.enableGiftSubscriptions!==false){accepted=true;reason='поддержал стрим подарочной подпиской';}if(accepted&&cast(payload.username)){statusEl.textContent=payload.username+' '+reason;}}
function restoreQueue(snapshot){if(!Array.isArray(snapshot))return;queueRestored=true;currentCatchEventId=null;currentCatchFish=null;clearCastTimers();active=false;biteWindowOpen=false;resolvingPlayer=null;queue=snapshot.slice(0,Math.max(1,Math.min(500,Number(settings.queueLimit)||50))).filter(item=>item&&typeof item.name==='string').map(item=>({id:typeof item.id==='string'&&/^fish-\d{1,12}$/.test(item.id)?item.id:'fish-'+(++queueId),name:game.sanitizeName(item.name),platform:['twitch','goodgame','youtube','kick','vk'].includes(String(item.platform||'').toLowerCase())?String(item.platform).toLowerCase():'twitch'}));queueId=Math.max(queueId,...queue.map(item=>Number(String(item.id).replace(/^fish-/,'') )||0));renderQueue();if(queue.length){statusEl.textContent='Очередь восстановлена после повторного открытия оверлея';nextCast();}}
window.addEventListener('message',event=>{if(event.data?.type==='cgamer-fishing-chat')addFromChat(event.data.message);if(event.data?.type==='cgamer-fishing-cast')cast(event.data.name);if(event.data?.type==='cgamer-fishing-demo-cast')cast(event.data.name,'twitch',true);if(event.data?.type==='cgamer-fishing-event')addFishingEvent(event.data.event);if(event.data?.type==='cgamer-fishing-queue-action')queueAction(event.data.action)});
if(window.cgamer?.onFishingQueueRestore)window.cgamer.onFishingQueueRestore(restoreQueue);
if(window.cgamer?.onFishingChat)window.cgamer.onFishingChat(addFromChat);
if(window.cgamer?.onFishingDemoCast)window.cgamer.onFishingDemoCast(name=>{if(!cast(name,'twitch',true))statusEl.textContent='Тест не добавлен: зритель уже в очереди или очередь заполнена.';else if(queuePaused)statusEl.textContent='Тест в очереди. Продолжи очередь для заброса.';});
if(window.cgamer?.onFishingQueueAction)window.cgamer.onFishingQueueAction(queueAction);
if(window.cgamer?.onFishingEvent)window.cgamer.onFishingEvent(addFishingEvent);
if(window.cgamer?.onFishingSettings)window.cgamer.onFishingSettings(value=>{if(value&&typeof value==='object'){settings={...settings,...value};applyWeather();}});

let biteWindowOpen=false,resolvingPlayer=null;
async function finishBite(player,success){
 if(!active||queue[0]!==player||resolvingPlayer)return;
 clearCastTimers();biteWindowOpen=false;sceneElement.dataset.phase='waiting';document.querySelector('.scene').classList.remove('biting');
 resolvingPlayer=player;
 bobber.style.transform='';bobber.style.animationDuration='2.4s';
 if(success){
  const selected=currentCatchFish||(currentCatchFish=game.chooseFish(Math.random,settings.fishWeights,settings.fishCatalog));
  const meta=settings.fishCatalog?.[selected.name]||{};
  const item={...selected,...meta,name:meta.displayName||selected.name,weight:Number.isFinite(Number(meta.points))?Number(meta.points):selected.weight};
  const eventId=currentCatchEventId||(globalThis.crypto?.randomUUID?.()||String(Date.now())+'-'+Math.random().toString(16).slice(2));
  currentCatchEventId=eventId;
  const saved=await showCatch(item,player.name,player.platform,selected.name,eventId,player.demo===true);
  if(saved){currentCatchEventId=null;currentCatchFish=null;statusEl.textContent=player.name+' поймал: '+item.name;}
  else{resolvingPlayer=null;active=true;biteWindowOpen=true;bobber.style.transform='translateY(-18px)';statusEl.textContent='Улов '+player.name+' пока не сохранён. Повтори !подсечь — попытка не потеряна.';renderQueue();return;}
 }else{currentCatchEventId=null;currentCatchFish=null;statusEl.textContent=player.name+' не успел подсечь — рыба сорвалась!';}
 if(queue[0]!==player){resolvingPlayer=null;return;}
 queue.shift();resolvingPlayer=null;active=false;renderQueue();
 advanceTimer=setTimeout(()=>{advanceTimer=null;nextCast()},1500);
}
function nextCast(){
 if(active||queuePaused||!queue.length)return;
 active=true;biteWindowOpen=false;sceneElement.dataset.phase='casting';
 const player=queue[0];
 statusEl.textContent=player.name+' забрасывает удочку…';
 renderQueue();bobber.style.animationDuration='.45s';
 castTimers.push(setTimeout(()=>{
  if(!active||queue[0]!==player)return;
  biteWindowOpen=true;sceneElement.dataset.phase='bite';document.querySelector('.scene').classList.add('biting');
  publishScene();
  statusEl.textContent=(settings.autoCatch!==false||player.demo)?'Поклёвка! Автоматическая подсечка…':'ПОКЛЁВКА! '+player.name+', пиши !подсечь или !hook!';
  bobber.style.transform='translateY(-18px)';
  castTimers.push(setTimeout(()=>finishBite(player,settings.autoCatch!==false||player.demo===true),Math.max(700,Number(settings.biteDurationMs)||1600)));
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
  publishScene();
 }
 applyWeather();
 setInterval(()=>{if(settings.weatherMode==='auto'){weatherIndex=(weatherIndex+1)%weather.length;applyWeather();}},45000);
