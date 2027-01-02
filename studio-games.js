'use strict';
const SEASONS=[
 {name:'Зима',fish:'Ледяной голец',emoji:'❄️'},
 {name:'Весна',fish:'Весенний линь',emoji:'🌱'},
 {name:'Лето',fish:'Солнечный тунец',emoji:'☀️'},
 {name:'Осень',fish:'Медный лосось',emoji:'🍂'}
];
function seasonAt(date=new Date()){return SEASONS[Math.floor(((date.getMonth()+1)%12)/3)];}
function seasonKey(date=new Date()){const month=date.getMonth();return (date.getFullYear()+(month===11?1:0))+'-'+Math.floor(((month+1)%12)/3);}
function cleanName(v){const s=String(v||'').replace(/^@/,'').toLowerCase();return /^[a-z0-9_]{1,25}$/.test(s)?s:'';}
const DEFAULT_ITEMS=[{id:'title',name:'Титул «Моряк»',price:25,type:'title'},{id:'reward',name:'Запрос стримеру',price:50,type:'reward'}];
function createStudioGames({load=()=>null,save=()=>{},now=Date.now}={}){
 let state={players:{},items:DEFAULT_ITEMS.map(x=>({...x})),seasons:{},tournament:null,team:null,redemptions:[],...(load()||{})};
 state.redemptions.forEach((r,i)=>{if(!r.id)r.id='legacy-'+i+'-'+r.time;});
 const persist=()=>save(state);
 function player(name,platform='twitch'){
  const user=cleanName(name),p=['twitch','kick','youtube','goodgame','vk'].includes(platform)?platform:'twitch';
  if(!user)return null;
  const key=p+':'+user;
  if(!state.players[key])state.players[key]={name:user,platform:p,coins:0,collections:{},titles:[],team:false};
  return state.players[key];
 }
 function key(p){return p.platform+':'+p.name;}
 function ranking(rows={}){return Object.entries(rows).map(([id,score])=>({id,score})).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));}
 function finish(){
  const t=state.tournament;if(!t||t.finished)return null;
  t.finished=true;t.results=ranking(t.scores).slice(0,3);
  t.results.forEach((r,i)=>{const p=state.players[r.id],prize=t.prizes[i]||0;if(p){p.coins+=prize;p.titles=[...new Set([...p.titles,'Призёр турнира'])];}});
  persist();return t.results;
 }
 function tick(){if(state.tournament&&!state.tournament.finished&&now()>=state.tournament.end)finish();}
 function catchFish(c){
  const p=player(c.username,c.platform);if(!p)return;
  tick();p.coins=Math.min(1000000000,p.coins+Math.max(1,Number(c.points)||1));
  p.collections[c.fishName]=(p.collections[c.fishName]||0)+1;
  const period=seasonKey(new Date(now()));state.seasons[period]=state.seasons[period]||{};
  state.seasons[period][key(p)]=(state.seasons[period][key(p)]||0)+(Number(c.points)||1);
  for(const old of Object.keys(state.seasons).sort().slice(0,-8))delete state.seasons[old];
  if(Object.keys(p.collections).length>=5)p.titles=[...new Set([...p.titles,'Коллекционер'])];
  const t=state.tournament;if(t&&!t.finished)t.scores[key(p)]=(t.scores[key(p)]||0)+(Number(c.points)||1);
  if(state.team&&p.team&&!state.team.complete){
   state.team.progress++;state.team.contributors=state.team.contributors||{};state.team.contributors[key(p)]=true;
   if(state.team.progress>=state.team.goal){state.team.complete=true;for(const [id,x] of Object.entries(state.players))if(state.team.contributors[id]){x.coins+=state.team.reward;x.titles=[...new Set([...x.titles,'Командный рыбак'])];}}
  }
  persist();
 }
 function startTournament(minutes,prizes){
  tick();if(state.tournament&&!state.tournament.finished)throw Error('Турнир уже идёт.');
  const duration=Math.max(1,Math.min(10080,Math.round(Number(minutes)||60)));
  const amounts=[0,1,2].map(i=>Math.max(0,Math.min(100000,Math.round(Number(prizes?.[i])||0))));
  state.tournament={start:now(),end:now()+duration*60000,prizes:amounts,scores:{},finished:false};persist();
 }
 function startTeam(goal,reward){state.team={goal:Math.max(1,Math.min(100000,Math.round(Number(goal)||20))),reward:Math.max(0,Math.min(10000,Math.round(Number.isFinite(Number(reward))?Number(reward):10))),progress:0,complete:false};for(const p of Object.values(state.players))p.team=false;persist();}
 function setItems(items){
  if(!Array.isArray(items)||!items.length||items.length>30)throw Error('Укажи от 1 до 30 товаров.');
  const next=items.map((x,i)=>({id:'item'+(i+1),name:String(x.name||'').replace(/[<>\x00-\x1f]/g,'').trim().slice(0,60),price:Math.max(1,Math.min(100000,Math.round(Number(x.price)||1))),type:x.type==='reward'?'reward':'title'}));
  if(next.some(x=>!x.name))throw Error('Название товара пустое.');state.items=next;persist();
 }
 function command(cmd,name,platform,args=[]){
  tick();const p=player(name,platform);if(!p)return 'Недоступно для этого имени.';
  if(cmd==='collection')return '@'+name+' · Коллекция: '+(Object.entries(p.collections).slice(0,6).map(([f,n])=>f+' ×'+n).join(', ')||'пока пуста')+' · Титулы: '+(p.titles.slice(0,5).join(', ')||'нет')+' · Монеты рыбалки: '+p.coins;
  if(cmd==='shop'){const page=Math.max(1,Math.min(6,Number(args[0])||1)),start=(page-1)*5;return '@'+name+' · Витрина '+page+': '+(state.items.slice(start,start+5).map((x,i)=>(start+i+1)+'. '+x.name+' — '+x.price).join(' | ')||'пусто')+' · !обмен номер';}
  if(cmd==='buy'){
   const item=state.items[Number(args[0])-1];if(!item)return '@'+name+', укажи номер из !витрина.';
   if(item.type==='reward'&&state.redemptions.filter(r=>r.type==='reward'&&!r.done).length>=200)return '@'+name+', очередь наград заполнена. Попробуй позже.';
   if(p.coins<item.price)return '@'+name+', мало монет рыбалки.';
   p.coins-=item.price;if(item.type!=='reward')p.titles=[...new Set([...p.titles,item.name])];
   state.redemptions.push({id:require('node:crypto').randomUUID(),name,platform,item:item.name,time:now(),type:item.type||'title',done:item.type!=='reward'});
   if(state.redemptions.length>400){const done=state.redemptions.filter(r=>r.done).slice(-200),pending=state.redemptions.filter(r=>!r.done);state.redemptions=[...done,...pending].sort((a,b)=>a.time-b.time);}
   persist();
   return item.type==='reward'?'@'+name+', запрос «'+item.name+'» передан стримеру.':'@'+name+' получил(а) '+item.name+'!';
  }
  if(cmd==='team'){
   if(!state.team||state.team.complete)return '@'+name+', активного задания нет.';
   p.team=true;persist();return '@'+name+' в команде! Уловы участников идут в общий зачёт '+state.team.progress+'/'+state.team.goal+'.';
  }
  if(cmd==='season')return '@'+name+' · Сезон '+seasonAt(new Date(now())).name+' · Рыба сезона: '+seasonAt(new Date(now())).fish+' · Топ: '+(ranking(state.seasons[seasonKey(new Date(now()))]).slice(0,3).map(r=>r.id.split(':')[1]+' '+r.score).join(', ')||'нет уловов');
  return '';
 }
 function fulfill(id){const r=typeof id==='number'?state.redemptions[id]:state.redemptions.find(r=>r.id===id);if(!r||r.type!=='reward')throw Error('Запрос не найден.');r.done=true;persist();}
 return {catchFish,command,startTournament,finishTournament:finish,startTeam,setItems,tick,fulfill,
  snapshot(){tick();return JSON.parse(JSON.stringify({season:seasonAt(new Date(now())),seasonRanking:ranking(state.seasons[seasonKey(new Date(now()))]).slice(0,10),tournament:state.tournament,team:state.team,items:state.items,redemptions:state.redemptions.map((r,index)=>({...r,index})).filter((r,i)=>i>=state.redemptions.length-20||(r.type==='reward'&&!r.done)),ranking:ranking(state.tournament?.scores).slice(0,10)}));}};
}
module.exports={SEASONS,seasonAt,seasonKey,createStudioGames};
