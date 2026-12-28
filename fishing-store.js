'use strict';
const { atomicJson } = require('./data-safety');
const FISH = Object.freeze({
 'Окунь':{rarity:'Обычная',points:1},
 'Карась':{rarity:'Обычная',points:1},
 'Щука':{rarity:'Редкая',points:3},
 'Золотой карп':{rarity:'Эпическая',points:7},
 'Лунная рыба':{rarity:'Легендарная',points:15}
});
function clean(value,max=64){return String(value??'').replace(/[<>\u0000-\u001f\r\n]/g,'').trim().slice(0,max);}
function empty(){return {format:'cgamer-fishing-game',schema:1,players:{},recentCatches:[],seenEvents:[]};}
function createFishingStore({file,now=Date.now,write=atomicJson}={}){
 if(!file)throw new TypeError('A fishing game data file is required.');
 let state=empty();\n let catalog=Object.fromEntries(Object.entries(FISH).map(([name,meta])=>[name,{displayName:name,emoji:'🐟',...meta}]));\n function setFishCatalog(value){if(!value||typeof value!=='object')return;catalog=Object.fromEntries(Object.keys(FISH).map(name=>{const item=value[name]&&typeof value[name]==='object'?value[name]:{};return [name,{displayName:clean(item.displayName,32)||name,emoji:clean(item.emoji,16)||'🐟',rarity:['Обычная','Редкая','Эпическая','Легендарная'].includes(item.rarity)?item.rarity:FISH[name].rarity,points:Number.isFinite(Number(item.points))?Math.max(0,Math.min(10000,Math.round(Number(item.points)))):FISH[name].points}];}));}
 function load(){
  try{
   const saved=require('node:fs').existsSync(file)?JSON.parse(require('node:fs').readFileSync(file,'utf8')):null;
   if(saved?.format==='cgamer-fishing-game'&&saved.schema===1&&saved.players&&typeof saved.players==='object'&&!Array.isArray(saved.players)){
    state={...empty(),players:saved.players,recentCatches:Array.isArray(saved.recentCatches)?saved.recentCatches.slice(-500):[],seenEvents:Array.isArray(saved.seenEvents)?saved.seenEvents.slice(-2000):[]};
   }
  }catch{state=empty();}
 }
 function snapshot(){
  const players=Object.entries(state.players).map(([username,p])=>{
   const fish={...p.fish};
   const achievements=[];
   if((Number(p.catches)||0)>=1)achievements.push('Первый улов');
   if((Number(p.catches)||0)>=10)achievements.push('Опытный рыбак');
   if(Object.values(fish).filter(count=>(Number(count)||0)>0).length>=5)achievements.push('Коллекционер');
   if((Number(fish['Лунная рыба'])||0)>0)achievements.push('Легендарная добыча');
   if((Number(p.points)||0)>=50)achievements.push('Мастер рыбалки');
   return {username,catches:p.catches,points:p.points,rareCatches:p.rareCatches,lastCatchAt:p.lastCatchAt,fish,achievements};
  }).sort((a,b)=>b.points-a.points||b.catches-a.catches||a.username.localeCompare(b.username,'ru'));
  const fishDex=Object.entries(FISH).map(([name])=>({name:catalog[name].displayName,fishId:name,emoji:catalog[name].emoji,rarity:catalog[name].rarity,points:catalog[name].points,totalCaught:players.reduce((sum,p)=>sum+(Number(p.fish?.[name])||0),0),discovered:players.some(p=>(Number(p.fish?.[name])||0)>0)}));
  return {totalCatches:players.reduce((sum,p)=>sum+p.catches,0),totalPlayers:players.length,leaderboard:players.slice(0,10),recentCatches:state.recentCatches.slice(-10).reverse(),fishDex};
 }
 function recordCatch(input={}){
  let username=clean(input.username,24).replace(/^@/,'')||'Рыбак';
  if(['__proto__','prototype','constructor'].includes(username.toLowerCase()))username='Рыбак';
  const fishName=clean(input.fishName,40),baseFish=FISH[fishName],fish=baseFish?catalog[fishName]:null;
  if(!fish)return {ok:false,message:'Неизвестная рыба.'};
  const eventId=clean(input.eventId,128);
  if(eventId&&state.seenEvents.includes(eventId))return {ok:true,duplicate:true,stats:snapshot()};
  const platform=['twitch','goodgame','youtube','kick','vk'].includes(input.platform)?input.platform:'twitch';
  const time=new Date(now()).toISOString();
  const previousState=state;
  const players={...state.players};
  const player={...(players[username]||{catches:0,points:0,rareCatches:0,lastCatchAt:'',fish:{}}),fish:{...(players[username]?.fish||{})}};
  player.catches=Math.min(100000000,(Number(player.catches)||0)+1);
  player.points=Math.min(1000000000,(Number(player.points)||0)+fish.points);
  if(fish.rarity!=='Обычная')player.rareCatches=Math.min(100000000,(Number(player.rareCatches)||0)+1);
  player.lastCatchAt=time;player.fish[fishName]=Math.min(100000000,(Number(player.fish[fishName])||0)+1);
  players[username]=player;
  const recentCatches=[...state.recentCatches,{username,fishName,displayName:fish.displayName,emoji:fish.emoji,rarity:fish.rarity,points:fish.points,platform,time}].slice(-500);
  const seenEvents=eventId?[...state.seenEvents,eventId].slice(-2000):state.seenEvents;
  state={...state,players,recentCatches,seenEvents};
  try{write(file,state);}catch{state=previousState;return {ok:false,message:'Не удалось сохранить улов.'};}
  return {ok:true,duplicate:false,catch:{username,fishName,displayName:fish.displayName,emoji:fish.emoji,rarity:fish.rarity,points:fish.points,time},stats:snapshot()};
 }
 load();
 return Object.freeze({recordCatch,getStats:snapshot,setFishCatalog});
}
module.exports={createFishingStore};
