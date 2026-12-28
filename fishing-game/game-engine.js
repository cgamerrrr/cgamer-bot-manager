'use strict';
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.CGamerFishingEngine=api;})(typeof globalThis!=='undefined'?globalThis:null,function(){
 const FISH=[{name:'Окунь',emoji:'🐟',rarity:'Обычная',weight:1},{name:'Карась',emoji:'🐠',rarity:'Обычная',weight:1},{name:'Щука',emoji:'🐡',rarity:'Редкая',weight:3},{name:'Золотой карп',emoji:'🐠',rarity:'Эпическая',weight:7},{name:'Лунная рыба',emoji:'🌟',rarity:'Легендарная',weight:15}];
 function sanitizeName(value){return String(value||'Рыбак').replace(/^@/,'').replace(/[<>\u0000-\u001f]/g,'').trim().slice(0,24)||'Рыбак';}
 function isFishingCommand(value){return /^(!рыбалка|!fish|!cast)(?:\s|$)/i.test(String(value||'').trim());}
 function isHookCommand(value){return /^(!подсечь|!подсекай|!hook|!reel)(?:\s|$)/i.test(String(value||'').trim());}
 function viewerIdentityKey(name,platform='twitch'){const source=String(platform||'twitch').trim().toLowerCase();return source+':'+sanitizeName(name).toLocaleLowerCase('ru-RU');}
 function isFishingRedemption(title){return /рыбал|fishing|удочк|cast/i.test(String(title||''));}
 function chooseFish(random=Math.random,weights=null,catalog=null){
  if(!catalog&&(!weights||typeof weights!=='object')){
   const roll=random();if(roll<.025)return FISH[4];if(roll<.12)return FISH[3];if(roll<.30)return FISH[2];return FISH[Math.floor(random()*2)];
  }
  const entries=catalog&&typeof catalog==='object'?Object.entries(catalog).map(([id,item])=>({name:id,emoji:item?.emoji||'🐟',rarity:item?.rarity||'Обычная',weight:Number(item?.points)||1})):FISH.map(item=>({...item}));
  if(weights&&typeof weights==='object'){
   const values=entries.map(item=>Math.max(0,Math.min(1000,Math.round(Number(weights[item.name])||0)))),total=values.reduce((sum,v)=>sum+v,0);
   if(total>0){let roll=Math.max(0,Math.min(.999999999,Number(random())||0))*total;for(let i=0;i<entries.length;i++){roll-=values[i];if(roll<0)return entries[i];}return entries[entries.length-1];}
  }
  const total=entries.reduce((sum,item)=>sum+Math.max(0,item.weight||1),0);let roll=Math.max(0,Math.min(.999999999,Number(random())||0))*total;
  for(const item of entries){roll-=Math.max(0,item.weight||1);if(roll<0)return item;}return entries[entries.length-1]||FISH[0];
 }
 function createQueue(){const entries=[];return {add(name){const clean=sanitizeName(name);if(entries.some(item=>item.name.toLocaleLowerCase('ru-RU')===clean.toLocaleLowerCase('ru-RU')))return false;entries.push({name:clean});return true;},next(){return entries.shift()||null;},list(){return entries.map(item=>({...item}));},get size(){return entries.length;}};}
 return Object.freeze({FISH,sanitizeName,isFishingCommand,isHookCommand,viewerIdentityKey,isFishingRedemption,chooseFish,createQueue});
});
