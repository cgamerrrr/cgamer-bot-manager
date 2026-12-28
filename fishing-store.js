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
 let state=empty();
 function load(){
  try{
   const saved=require('node:fs').existsSync(file)?JSON.parse(require('node:fs').readFileSync(file,'utf8')):null;
   if(saved?.format==='cgamer-fishing-game'&&saved.schema===1&&saved.players&&typeof saved.players==='object'&&!Array.isArray(saved.players)){
    state={...empty(),players:saved.players,recentCatches:Array.isArray(saved.recentCatches)?saved.recentCatches.slice(-500):[],seenEvents:Array.isArray(saved.seenEvents)?saved.seenEvents.slice(-2000):[]};
   }
  }catch{state=empty();}
 }
 function snapshot(){
  const players=Object.entries(state.players).map(([username,p])=>({username,catches:p.catches,points:p.points,rareCatches:p.rareCatches,lastCatchAt:p.lastCatchAt,fish:{...p.fish}})).sort((a,b)=>b.points-a.points||b.catches-a.catches||a.username.localeCompare(b.username,'ru'));
  return {totalCatches:players.reduce((sum,p)=>sum+p.catches,0),totalPlayers:players.length,leaderboard:players.slice(0,10),recentCatches:state.recentCatches.slice(-10).reverse()};
 }
 function recordCatch(input={}){
  const username=clean(input.username,24).replace(/^@/,'')||'Рыбак';
  const fishName=clean(input.fishName,40),fish=FISH[fishName];
  if(!fish)return {ok:false,message:'Неизвестная рыба.'};
  const eventId=clean(input.eventId,128);
  if(eventId&&state.seenEvents.includes(eventId))return {ok:true,duplicate:true,stats:snapshot()};
  const platform=['twitch','goodgame','youtube','kick','vk'].includes(input.platform)?input.platform:'twitch';
  const time=new Date(now()).toISOString();
  const player=state.players[username]||{catches:0,points:0,rareCatches:0,lastCatchAt:'',fish:{}};
  player.catches=Math.min(100000000,player.catches+1);
  player.points=Math.min(1000000000,player.points+fish.points);
  if(fish.rarity!=='Обычная')player.rareCatches=Math.min(100000000,player.rareCatches+1);
  player.lastCatchAt=time;player.fish[fishName]=Math.min(100000000,(player.fish[fishName]||0)+1);
  state.players[username]=player;
  state.recentCatches.push({username,fishName,rarity:fish.rarity,points:fish.points,platform,time});
  state.recentCatches=state.recentCatches.slice(-500);
  if(eventId){state.seenEvents.push(eventId);state.seenEvents=state.seenEvents.slice(-2000);}
  try{write(file,state);}catch{return {ok:false,message:'Не удалось сохранить улов.'};}
  return {ok:true,duplicate:false,catch:{username,fishName,rarity:fish.rarity,points:fish.points,time},stats:snapshot()};
 }
 load();
 return Object.freeze({recordCatch,getStats:snapshot});
}
module.exports={createFishingStore};
