'use strict';
const fs=require('node:fs');
const {atomicJson}=require('./data-safety');
const monthly=require('./fishing-game/monthly');
const tournament=require('./fishing-game/tournament');
const FISH=Object.freeze({'Окунь':{rarity:'Обычная',points:1},'Карась':{rarity:'Обычная',points:1},'Щука':{rarity:'Редкая',points:3},'Золотой карп':{rarity:'Эпическая',points:7},'Лунная рыба':{rarity:'Легендарная',points:15}});
function clean(value,max=64){return String(value??'').replace(/[<>\u0000-\u001f\r\n]/g,'').trim().slice(0,max);}
function empty(){return {format:'cgamer-fishing-game',schema:1,players:{},recentCatches:[],seenEvents:[],monthly:{},weekly:{},monthlyAuto:true,monthlyAnnounced:''};}
function createFishingStore({file,now=Date.now,write=atomicJson}={}){
 if(!file)throw new TypeError('A fishing game data file is required.');
 let state=empty(),writeBlocked=false;
 function preserveRecoveryCopy(){
  if(!fs.existsSync(file))return true;
  const stamp=String(now());let target=file+'.recovery-'+stamp,suffix=0;
  while(fs.existsSync(target))target=file+'.recovery-'+stamp+'-'+(++suffix);
  try{fs.copyFileSync(file,target,fs.constants.COPYFILE_EXCL);return true;}catch{return false;}
 }
 let catalog=Object.fromEntries(Object.entries(FISH).map(([id,meta])=>[id,{id,displayName:id,emoji:'🐟',...meta}]));
 function setFishCatalog(value){
  if(!value||typeof value!=='object'||Array.isArray(value))return;
  const next={};
  for(const [id,item] of Object.entries(value).slice(0,55)){
   if(!item||typeof item!=='object'||['__proto__','prototype','constructor'].includes(id))continue;
   const displayName=clean(item.displayName,32);if(!displayName)continue;
   next[id]={id,displayName,emoji:clean(item.emoji,16)||'🐟',rarity:['Обычная','Редкая','Эпическая','Легендарная'].includes(item.rarity)?item.rarity:'Обычная',points:Number.isFinite(Number(item.points))?Math.max(0,Math.min(10000,Math.round(Number(item.points)))):1};
  }
  for(const [id,meta] of Object.entries(FISH))if(!next[id])next[id]={id,displayName:id,emoji:'🐟',...meta};
  catalog=next;
 }
 function load(){
  try{
   if(!fs.existsSync(file))return;
   const stat=fs.statSync(file);
   if(!stat.isFile()||stat.size>12*1024*1024)throw new Error('Fishing data file is too large.');
   const saved=JSON.parse(fs.readFileSync(file,'utf8'));
   if(saved?.format!=='cgamer-fishing-game'||saved.schema!==1||!saved.players||typeof saved.players!=='object'||Array.isArray(saved.players))throw new Error('Unsupported fishing data format.');
   const players={};
   const bounded=(value,max)=>Number.isFinite(Number(value))?Math.max(0,Math.min(max,Math.floor(Number(value)))):0;
   for(const [key,value] of Object.entries(saved.players).slice(0,5000)){
    if(!value||typeof value!=='object'||Array.isArray(value))continue;
    const username=clean(value.username||key.replace(/^(twitch|goodgame|youtube|kick|vk):/i,''),24)||'Рыбак';
    const platform=['twitch','goodgame','youtube','kick','vk'].includes(String(value.platform||'').toLowerCase())?String(value.platform).toLowerCase():(/^(twitch|goodgame|youtube|kick|vk):/i.exec(key)?.[1]?.toLowerCase()||'twitch');
    const playerKey=platform+':'+username.toLocaleLowerCase('ru-RU'),fish={};
    if(value.fish&&typeof value.fish==='object'&&!Array.isArray(value.fish)){
     for(const [fishId,count] of Object.entries(value.fish).slice(0,100)){const safeId=clean(fishId,40);if(safeId&&!['__proto__','prototype','constructor'].includes(safeId))fish[safeId]=bounded(count,100000000);}
    }
    players[playerKey]={username,platform,catches:bounded(value.catches,100000000),points:bounded(value.points,1000000000),rareCatches:bounded(value.rareCatches,100000000),lastCatchAt:clean(value.lastCatchAt,40),fish};
   }
   const recentCatches=Array.isArray(saved.recentCatches)?saved.recentCatches.slice(-500).filter(item=>item&&typeof item==='object').map(item=>({username:clean(item.username,24)||'Рыбак',fishName:clean(item.fishName,40),displayName:clean(item.displayName,32),emoji:clean(item.emoji,16)||'🐟',rarity:['Обычная','Редкая','Эпическая','Легендарная'].includes(item.rarity)?item.rarity:'Обычная',points:bounded(item.points,10000),platform:['twitch','goodgame','youtube','kick','vk'].includes(item.platform)?item.platform:'twitch',time:clean(item.time,40)})):[];
   const seenEvents=Array.isArray(saved.seenEvents)?[...new Set(saved.seenEvents.filter(id=>typeof id==='string').map(id=>clean(id,128)).filter(Boolean))].slice(-2000):[];
   state={...empty(),players,recentCatches,seenEvents,monthly:monthly.normalizeMonthly(saved.monthly,recentCatches),weekly:tournament.normalize(saved.weekly,recentCatches),monthlyAuto:saved.monthlyAuto!==false,monthlyAnnounced:monthly.validPeriod(saved.monthlyAnnounced)?saved.monthlyAnnounced:''};
  }catch{if(fs.existsSync(file))writeBlocked=!preserveRecoveryCopy();state=empty();}
 }
 function snapshot(){
  const players=Object.entries(state.players).map(([key,p])=>{const username=p.username||key,platform=p.platform||'twitch';const fish={...p.fish},achievements=[];if((Number(p.catches)||0)>=1)achievements.push('Первый улов');if((Number(p.catches)||0)>=10)achievements.push('Опытный рыбак');if(Object.values(fish).filter(v=>(Number(v)||0)>0).length>=5)achievements.push('Коллекционер');if(Object.entries(fish).some(([id,count])=>(Number(count)||0)>0&&catalog[id]?.rarity==='Легендарная'))achievements.push('Легендарная добыча');if((Number(p.points)||0)>=50)achievements.push('Мастер рыбалки');return {username,platform,catches:p.catches,points:p.points,rareCatches:p.rareCatches,lastCatchAt:p.lastCatchAt,fish,achievements};}).sort((a,b)=>b.points-a.points||b.catches-a.catches||a.username.localeCompare(b.username,'ru'));
  const fishTotals=new Map();
  for(const player of players)for(const [id,count] of Object.entries(player.fish||{}))fishTotals.set(id,(fishTotals.get(id)||0)+(Number(count)||0));
  const fishDex=Object.values(catalog).map(item=>({name:item.displayName,fishId:item.id,emoji:item.emoji,rarity:item.rarity,points:item.points,totalCaught:fishTotals.get(item.id)||0,discovered:(fishTotals.get(item.id)||0)>0}));
  const week=tournament.weekKey(new Date(now()));
  return {totalCatches:players.reduce((sum,p)=>sum+p.catches,0),totalPlayers:players.length,leaderboard:players.slice(0,10),players,recentCatches:state.recentCatches.slice(-10).reverse(),fishDex,tournament:{week,rows:tournament.leaderboard(state.weekly,week)}};
 }
 function recordCatch(input={}){
  if(writeBlocked)return {ok:false,message:'Не удалось сохранить резервную копию старых данных рыбалки. Запись заблокирована для защиты коллекции.'};
  let username=clean(input.username,24).replace(/^@/,'')||'Рыбак';if(['__proto__','prototype','constructor'].includes(username.toLowerCase()))username='Рыбак';
  const fishName=clean(input.fishName,40),fish=catalog[fishName];if(!fish)return {ok:false,message:'Неизвестная рыба.'};
  const eventId=clean(input.eventId,128);if(eventId&&state.seenEvents.includes(eventId))return {ok:true,duplicate:true,stats:snapshot()};
  const requestedPlatform=String(input.platform||'twitch').trim().toLowerCase(),platform=['twitch','goodgame','youtube','kick','vk'].includes(requestedPlatform)?requestedPlatform:'twitch',time=new Date(now()).toISOString(),previousState=state,players={...state.players};
  const playerKey=platform+':'+username.toLocaleLowerCase('ru-RU'),existing=players[playerKey];
  const player={...(existing||{username,platform,catches:0,points:0,rareCatches:0,lastCatchAt:'',fish:{}}),username,platform,fish:{...(existing?.fish||{})}};
  player.catches=Math.min(100000000,(Number(player.catches)||0)+1);player.points=Math.min(1000000000,(Number(player.points)||0)+fish.points);if(fish.rarity!=='Обычная')player.rareCatches=Math.min(100000000,(Number(player.rareCatches)||0)+1);
  player.lastCatchAt=time;player.fish[fishName]=Math.min(100000000,(Number(player.fish[fishName])||0)+1);players[playerKey]=player;
  const recentCatches=[...state.recentCatches,{username,fishName,displayName:fish.displayName,emoji:fish.emoji,rarity:fish.rarity,points:fish.points,platform,time}].slice(-500),seenEvents=eventId?[...state.seenEvents,eventId].slice(-2000):state.seenEvents;
  const entry={username,platform,points:fish.points,time};
  state={...state,players,recentCatches,seenEvents,monthly:monthly.addCatch(state.monthly,entry),weekly:tournament.addCatch(state.weekly,entry)};try{write(file,state);}catch{state=previousState;return {ok:false,message:'Не удалось сохранить улов.'};}
  return {ok:true,duplicate:false,catch:{username,platform,fishName,displayName:fish.displayName,emoji:fish.emoji,rarity:fish.rarity,points:fish.points,time},stats:snapshot()};
 }
 function monthlyStatus(){
  const current=monthly.periodKey(new Date(now())),previous=monthly.previousPeriod(new Date(now()));
  return {enabled:state.monthlyAuto,current,previous,announced:state.monthlyAnnounced,rows:monthly.leaderboard(state.monthly,current),previousRows:monthly.leaderboard(state.monthly,previous)};
 }
 function updateMonthly(patch){
  if(writeBlocked)return {ok:false};
  const old=state;state={...state,...patch};
  try{write(file,state);return {ok:true,...monthlyStatus()};}catch{state=old;return {ok:false};}
 }
 function setMonthlyAuto(enabled){return updateMonthly({monthlyAuto:enabled===true});}
 function markMonthlyAnnounced(period){return monthly.validPeriod(period)?updateMonthly({monthlyAnnounced:period}):{ok:false};}
 load();return Object.freeze({recordCatch,getStats:snapshot,setFishCatalog,monthlyStatus,setMonthlyAuto,markMonthlyAnnounced});
}
module.exports={createFishingStore};
