'use strict';
const PLATFORMS=new Set(['twitch','goodgame','youtube','kick','vk']);
function periodKey(date=new Date()){
 const d=date instanceof Date?date:new Date(date);
 return Number.isFinite(d.getTime())?d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'):'';
}
function previousPeriod(date=new Date()){
 const d=date instanceof Date?date:new Date(date);
 return periodKey(new Date(d.getFullYear(),d.getMonth()-1,1));
}
function validPeriod(value){return typeof value==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(value);}
function bounded(value,max){return Number.isFinite(Number(value))?Math.max(0,Math.min(max,Math.floor(Number(value)))):0;}
function addCatch(months,entry){
 if(!entry?.time)return months;
 const month=periodKey(entry.time);if(!validPeriod(month))return months;
 const username=String(entry.username||'Рыбак').replace(/[<>\u0000-\u001f]/g,'').trim().slice(0,24)||'Рыбак';
 const platform=PLATFORMS.has(entry.platform)?entry.platform:'twitch',key=platform+':'+username.toLocaleLowerCase('ru-RU');
 const bucket={...(months[month]||{})},old=bucket[key]||{points:0,catches:0};
 if(!bucket[key]&&Object.keys(bucket).length>=5000)return months;
 bucket[key]={username,platform,points:bounded(old.points+bounded(entry.points,10000),1000000000),catches:bounded(old.catches+1,100000000)};
 const next={...months,[month]:bucket},keys=Object.keys(next).filter(validPeriod).sort().slice(-24);
 const retained=Object.fromEntries(keys.map(k=>[k,next[k]]));
 if(keys.reduce((n,k)=>n+Object.keys(retained[k]).length,0)<=20000)return retained;
 let remaining=20000;const kept={};
 for(const k of keys.reverse()){
  const entries=Object.entries(next[k]).slice(0,remaining);if(!entries.length)continue;
  kept[k]=Object.fromEntries(entries);remaining-=entries.length;
 }
 return kept;
}
function normalizeMonthly(input,legacy=[]){
 if(!input||typeof input!=='object'||Array.isArray(input)){
  return legacy.reduce((all,entry)=>addCatch(all,entry),{});
 }
 const result={};
 for(const month of Object.keys(input).filter(validPeriod).sort().slice(-24)){
  const bucket={};
  for(const row of Object.values(input[month]||{}).slice(0,5000)){
   if(!row||typeof row!=='object')continue;
   const username=String(row.username||'').replace(/[<>\u0000-\u001f]/g,'').trim().slice(0,24);
   const platform=PLATFORMS.has(row.platform)?row.platform:'twitch';
   if(!username)continue;
   bucket[platform+':'+username.toLocaleLowerCase('ru-RU')]={username,platform,points:bounded(row.points,1000000000),catches:bounded(row.catches,100000000)};
  }
  result[month]=bucket;
 }
 return result;
}
function leaderboard(months,month){
 return Object.values(months[month]||{}).sort((a,b)=>b.points-a.points||b.catches-a.catches||a.username.localeCompare(b.username,'ru')).slice(0,5);
}
module.exports={periodKey,previousPeriod,validPeriod,addCatch,normalizeMonthly,leaderboard};
