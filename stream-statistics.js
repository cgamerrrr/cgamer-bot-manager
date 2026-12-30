'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {preserveCorruptFile}=require('./data-safety');
const METRICS=['messages','participants','commands','translations','follows','subscriptions','resubscriptions','giftedSubscriptions','giftBombs','cheers','bits','raids','raidViewers'];
const ADDITIVE_METRICS=['messages','commands','translations'];
const EVENT_DELTAS={
 'twitch.subscription':event=>({subscriptions:1}),
 'twitch.resubscription':event=>({resubscriptions:1}),
 'twitch.subscription.gift':event=>({giftedSubscriptions:1}),
 'twitch.subscription.gift-bomb':event=>({giftBombs:1}),
 'twitch.cheer':event=>({cheers:1,bits:safeCount(event.payload?.bits,100000000)}),
 'twitch.raid':event=>({raids:1,raidViewers:safeCount(event.payload?.viewers,1000000)}),
 'twitch.follow':event=>({follows:1})
};
function safeCount(value,max=100000000){const n=Number(value);return Number.isSafeInteger(n)&&n>=0&&n<=max?n:0;}
function isValidDay(day){
 if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day))return false;
 const date=new Date(day+'T00:00:00.000Z');
 return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===day;
}
function readDailyStats(file){
 if(!fs.existsSync(file))return {};
 try{
  const value=JSON.parse(fs.readFileSync(file,'utf8'));
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid daily statistics format.');
  for(const [day,metrics] of Object.entries(value)){
   if(!isValidDay(day)||!metrics||typeof metrics!=='object'||Array.isArray(metrics))throw new Error('Invalid daily statistics entry.');
   for(const [key,count] of Object.entries(metrics)){
    if(!METRICS.includes(key)||typeof count!=='number'||!Number.isSafeInteger(count)||count<0||count>100000000)throw new Error('Invalid daily statistics counter: '+key);
   }
  }
  return value;
 }catch(error){
  if(!preserveCorruptFile(file))throw new Error('Повреждённая статистика не сохранена в резервную копию; запись заблокирована.',{cause:error});
  return {};
 }
}
function writeStats(file,all){
 const days=Object.keys(all).filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x)).sort().slice(-365);
 const output=Object.fromEntries(days.map(x=>[x,all[x]]));
 fs.mkdirSync(path.dirname(file),{recursive:true});
 const tmp=file+'.tmp';fs.writeFileSync(tmp,JSON.stringify(output,null,2));fs.renameSync(tmp,file);
}
function recordDailySnapshot(file,metrics={},now=new Date()){
 const all=readDailyStats(file),day=now.toISOString().slice(0,10),previous=all[day]||{},next={...previous};
 for(const key of METRICS){const value=metrics[key];if(Number.isFinite(value)&&value>=0)next[key]=Math.max(Number(previous[key])||0,value);}
 all[day]=next;writeStats(file,all);return next;
}
function recordMetricSample(file,metrics={},previous={},now=new Date()){
 const all=readDailyStats(file),day=now.toISOString().slice(0,10),current=all[day]||{},next={...current};
 for(const key of ADDITIVE_METRICS){
  const value=metrics[key],before=previous[key];
  if(!Number.isFinite(value)||value<0)continue;
  const baseline=Number.isFinite(before)&&before>=0?before:0;
  const delta=value>=baseline?value-baseline:value;
  next[key]=(Number(next[key])||0)+delta;
 }
 const participants=metrics.participants;
 if(Number.isFinite(participants)&&participants>=0)next.participants=Math.max(Number(next.participants)||0,participants);
 all[day]=next;writeStats(file,all);return next;
}
function recordTwitchEvent(file,event={},now=new Date()){
 const delta=EVENT_DELTAS[event.type]?.(event);
 if(!delta)return null;
 const all=readDailyStats(file),day=now.toISOString().slice(0,10),next={...(all[day]||{})};
 for(const [key,value] of Object.entries(delta))next[key]=(Number(next[key])||0)+value;
 all[day]=next;writeStats(file,all);return next;
}
function toCsv(stats={}){
 const rows=[['date',...METRICS]];
 for(const day of Object.keys(stats).sort())rows.push([day,...METRICS.map(key=>Number(stats[day]?.[key])||0)]);
 return '\uFEFF'+rows.map(row=>row.map(value=>{const s=String(value);return /[",\r\n;]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;}).join(';')).join('\r\n');
}
module.exports={METRICS,readDailyStats,recordDailySnapshot,recordMetricSample,recordTwitchEvent,toCsv};
