'use strict';
const platforms=new Set(['twitch','goodgame','youtube','kick','vk']);
function weekKey(value=new Date()){
 const date=new Date(value);if(!Number.isFinite(date.getTime()))return '';
 date.setHours(0,0,0,0);date.setDate(date.getDate()-(date.getDay()+6)%7);
 return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');
}
function validKey(key){
 return /^\d{4}-\d{2}-\d{2}$/.test(key)&&weekKey(key+'T12:00:00')===key;
}
function addCatch(weeks,entry){
 if(!entry?.time)return weeks;
 const key=weekKey(entry?.time);if(!validKey(key))return weeks;
 const username=String(entry.username||'').replace(/[<>\u0000-\u001f]/g,'').trim().slice(0,24);
 if(!username)return weeks;
 const platform=platforms.has(entry.platform)?entry.platform:'twitch',id=platform+':'+username.toLocaleLowerCase('ru');
 const bucket={...(weeks[key]||{})},old=bucket[id]||{points:0,catches:0};
 if(!bucket[id]&&Object.keys(bucket).length>=5000)return weeks;
 const points=Number.isFinite(Number(entry.points))?Math.max(0,Math.min(10000,Math.floor(Number(entry.points)))):0;
 bucket[id]={username,platform,points:Math.min(1000000000,old.points+points),catches:Math.min(100000000,old.catches+1)};
 const next={...weeks,[key]:bucket};
 return Object.fromEntries(Object.keys(next).filter(validKey).sort().slice(-12).map(k=>[k,next[k]]));
}
function normalize(input,legacy=[]){
 if(!input||typeof input!=='object'||Array.isArray(input))return legacy.reduce(addCatch,{});
 const result={};
 for(const key of Object.keys(input).filter(validKey).sort().slice(-12)){
  const bucket={};
  for(const row of Object.values(input[key]||{}).slice(0,5000)){
   const username=String(row?.username||'').replace(/[<>\u0000-\u001f]/g,'').trim().slice(0,24);
   if(!username)continue;
   const platform=platforms.has(row.platform)?row.platform:'twitch';
   const bound=(n,max)=>Number.isFinite(Number(n))?Math.max(0,Math.min(max,Math.floor(Number(n)))):0;
   bucket[platform+':'+username.toLocaleLowerCase('ru')]={username,platform,points:bound(row.points,1000000000),catches:bound(row.catches,100000000)};
  }
  result[key]=bucket;
 }
 return result;
}
function leaderboard(weeks,key){return Object.values(weeks[key]||{}).sort((a,b)=>b.points-a.points||b.catches-a.catches||a.username.localeCompare(b.username,'ru')).slice(0,10);}
module.exports={weekKey,validKey,addCatch,normalize,leaderboard};
