'use strict';
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.CGamerFishingEngine=api;
})(typeof globalThis!=='undefined'?globalThis:null,function(){
 const FISH=[
  {name:'Окунь',emoji:'🐟',rarity:'Обычная',weight:1},
  {name:'Карась',emoji:'🐠',rarity:'Обычная',weight:1},
  {name:'Щука',emoji:'🐡',rarity:'Редкая',weight:3},
  {name:'Золотой карп',emoji:'🐠',rarity:'Эпическая',weight:7},
  {name:'Лунная рыба',emoji:'🌟',rarity:'Легендарная',weight:15}
 ];
 function sanitizeName(value){return String(value||'Рыбак').replace(/^@/,'').replace(/[<>\u0000-\u001f]/g,'').trim().slice(0,24)||'Рыбак';}
 function isFishingCommand(value){return /^(!рыбалка|!fish|!cast)(?:\s|$)/i.test(String(value||'').trim());}
 function isFishingRedemption(title){return /рыбал|fishing|удочк|cast/i.test(String(title||''));}
 function chooseFish(random=Math.random){
  const roll=random();
  if(roll<.025)return FISH[4];
  if(roll<.12)return FISH[3];
  if(roll<.30)return FISH[2];
  return FISH[Math.floor(random()*2)];
 }
 function createQueue(){
  const entries=[];
  return {
   add(name){const clean=sanitizeName(name);if(entries.some(item=>item.name.toLocaleLowerCase('ru-RU')===clean.toLocaleLowerCase('ru-RU')))return false;entries.push({name:clean});return true;},
   next(){return entries.shift()||null;},
   list(){return entries.map(item=>({...item}));},
   get size(){return entries.length;}
  };
 }
 return Object.freeze({FISH,sanitizeName,isFishingCommand,isFishingRedemption,chooseFish,createQueue});
});
