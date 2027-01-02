'use strict';
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else if(root)root.CGamerFishingEngine=api;})(typeof globalThis!=='undefined'?globalThis:null,function(){
 const FISHING_COMMANDS=Object.freeze(['!рыбалка','!рыба','!fish']);
 const FISH=[{name:'Окунь',emoji:'🐟',rarity:'Обычная',weight:1},{name:'Карась',emoji:'🐠',rarity:'Обычная',weight:1},{name:'Щука',emoji:'🐡',rarity:'Редкая',weight:3},{name:'Золотой карп',emoji:'🐠',rarity:'Эпическая',weight:7},{name:'Лунная рыба',emoji:'🌟',rarity:'Легендарная',weight:15}];
 function sanitizeName(value){return String(value||'Рыбак').replace(/^@/,'').replace(/[<>\u0000-\u001f]/g,'').trim().slice(0,24)||'Рыбак';}
 function isFishingCommand(value){return FISHING_COMMANDS.includes(String(value||'').trim().split(/\s+/,1)[0].toLocaleLowerCase('ru-RU'));}
 function isHookCommand(value){return /^(!подсечь|!подсекай|!hook|!reel)(?:\s|$)/i.test(String(value||'').trim());}
 function viewerIdentityKey(name,platform='twitch'){const source=String(platform||'twitch').trim().toLowerCase();return source+':'+sanitizeName(name).toLocaleLowerCase('ru-RU');}
 function isFishingRedemption(title){return /рыбал|fishing|удочк|cast/i.test(String(title||''));}
 function chooseFish(random=Math.random,weights=null,catalog=null){
  if(!catalog&&(!weights||typeof weights!=='object')){
   const roll=random();if(roll<.025)return FISH[4];if(roll<.12)return FISH[3];if(roll<.30)return FISH[2];return FISH[Math.floor(random()*2)];
  }
  const entries=catalog&&typeof catalog==='object'?Object.entries(catalog).map(([id,item])=>({name:id,emoji:item?.emoji||'🐟',rarity:item?.rarity||'Обычная',weight:Number(item?.points)||1})):FISH.map(item=>({...item}));
  if(weights&&typeof weights==='object'){
   const seasonFish=['Ледяной голец','Весенний линь','Солнечный тунец','Медный лосось'];
   const season=Math.floor(((new Date().getMonth()+1)%12)/3);
   const values=entries.map(item=>{
    const index=seasonFish.indexOf(item.name);
    if(index>=0&&index!==season)return 0;
    return Math.max(0,Math.min(1000,Math.round(Number(weights[item.name])||0)));
   }),total=values.reduce((sum,v)=>sum+v,0);
   if(total>0){let roll=Math.max(0,Math.min(.999999999,Number(random())||0))*total;for(let i=0;i<entries.length;i++){roll-=values[i];if(roll<0)return entries[i];}return entries[entries.length-1];}
  }
  const total=entries.reduce((sum,item)=>sum+Math.max(0,item.weight||1),0);let roll=Math.max(0,Math.min(.999999999,Number(random())||0))*total;
  for(const item of entries){roll-=Math.max(0,item.weight||1);if(roll<0)return item;}return entries[entries.length-1]||FISH[0];
 }
 function createCooldownTracker({limit=5000}={}){const entries=new Map(),max=Math.max(1,Math.min(50000,Math.floor(Number(limit)||5000)));return Object.freeze({allow(key,time=Date.now(),cooldownMs=30000){const now=Number(time),duration=Math.max(0,Number(cooldownMs)||0);for(const [entry,stamp] of entries)if(now-stamp>=duration)entries.delete(entry);const previous=entries.get(String(key));if(previous!==undefined&&now-previous<duration)return false;entries.delete(String(key));entries.set(String(key),now);while(entries.size>max)entries.delete(entries.keys().next().value);return true;},clear(){entries.clear();},get size(){return entries.size;}});}
 function createQueue(){const entries=[];return {add(name){const clean=sanitizeName(name);if(entries.some(item=>item.name.toLocaleLowerCase('ru-RU')===clean.toLocaleLowerCase('ru-RU')))return false;entries.push({name:clean});return true;},next(){return entries.shift()||null;},list(){return entries.map(item=>({...item}));},get size(){return entries.length;}};}
 return Object.freeze({FISH,FISHING_COMMANDS,sanitizeName,isFishingCommand,isHookCommand,viewerIdentityKey,isFishingRedemption,chooseFish,createCooldownTracker,createQueue});
});
