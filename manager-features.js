'use strict';
const fs=require('node:fs');
const path=require('node:path');
const SAFE_CHANNEL=/^[a-z0-9_]{1,25}$/i;
const HOTKEYS=new Set(['CommandOrControl+Shift+F8','CommandOrControl+Shift+F9','CommandOrControl+Shift+F10','CommandOrControl+Shift+F11']);
function safeName(v){return String(v||'').trim().replace(/[^\p{L}\p{N} _-]/gu,'').slice(0,40)||'Профиль';}
function normalizeChannels(rows=[]){
 const seen=new Set();return (Array.isArray(rows)?rows:[]).slice(0,10).map(x=>({name:String(x?.name||'').trim().slice(0,40),channel:String(x?.channel||'').toLowerCase().trim(),enabled:x?.enabled!==false})).filter(x=>SAFE_CHANNEL.test(x.channel)&&!seen.has(x.channel)&&(seen.add(x.channel),true));
}
function normalizeProfiles(input={},options={}){
 const rows=Array.isArray(input.profiles)?input.profiles.slice(0,20):[];
 const used=new Set();
 const profiles=rows.map((p,i)=>{
  const requested=String(p?.id||`profile-${i+1}`).replace(/[^a-z0-9_-]/gi,'').slice(0,50)||`profile-${i+1}`;
  let id=requested,suffix=2;while(used.has(id)){const tail='-'+suffix++;id=requested.slice(0,50-tail.length)+tail;}used.add(id);
  return {id,name:safeName(p?.name),settings:sanitizeSettings(p?.settings||{}),channels:normalizeChannels(p?.channels)};
 });
 if(!profiles.length&&!options.allowEmpty)profiles.push({id:'default',name:'Основной',settings:{},channels:[]});
 const activeId=profiles.length?(profiles.some(p=>p.id===input.activeId)?input.activeId:profiles[0].id):'';
 return {profiles,activeId};
}
function sanitizeSettings(s,depth=0){
 const out={};if(!s||typeof s!=='object'||Array.isArray(s)||depth>4)return out;
 for(const [k,v] of Object.entries(s)){
  if(/token|oauth|secret|password|api.?key|providerKeys|credential|authorization|cookie|session|encrypted|event.?sub.?accounts/i.test(k))continue;
  if(['string','number','boolean'].includes(typeof v)){if(typeof v!=='number'||Number.isFinite(v))out[k]=typeof v==='string'?v.slice(0,1000):v;}
  else if(Array.isArray(v)&&v.length<=100){
   const safe=v.map(item=>{
    if(['string','number','boolean'].includes(typeof item))return typeof item==='string'?item.slice(0,200):item;
    if(item&&typeof item==='object'&&!Array.isArray(item)&&depth<3){const clean=sanitizeSettings(item,depth+1);return Object.keys(clean).length?clean:null;}
    return null;
   }).filter(item=>item!==null);
   if(safe.length===v.length)out[k]=safe;
  }else if(v&&typeof v==='object'&&!Array.isArray(v)&&depth<3)out[k]=sanitizeSettings(v,depth+1);
 }
 return out;
}
function normalizeSchedule(rows=[]){
 const used=new Set();
 return (Array.isArray(rows)?rows:[]).slice(0,30).map((r,i)=>{
  const fallback='schedule-'+(i+1);
  const base=String(r?.id||fallback).trim().replace(/[^a-z0-9_-]/gi,'').slice(0,40)||fallback;
  let id=base,suffix=2;while(used.has(id)){const tail='-'+suffix++;id=base.slice(0,40-tail.length)+tail;}used.add(id);
  const time=/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(r?.time)?r.time:'09:00';
  const lastRun=/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(r?.lastRun||''))?String(r.lastRun):'';
  return {id,enabled:r?.enabled===true,action:r?.action==='stop'?'stop':'start',days:[...(new Set((Array.isArray(r?.days)?r.days:[]).map(Number).filter(n=>Number.isInteger(n)&&n>=0&&n<=6)))],time,lastRun};
 }).filter(r=>r.id&&r.days.length);
}
function normalizeHotkeys(v={}){
 const allowed=['start','stop','toggleTimers','toggleTranslation'];const out={};
 for(const k of allowed){const key=String(v[k]||'');if(HOTKEYS.has(key))out[k]=key;}
 return out;
}
function diagnosticReport({version,platform,connectionState,metrics={},faults=[]}={}){
 return {generatedAt:new Date().toISOString(),version:String(version||'unknown'),platform:String(platform||'unknown'),connectionState:String(connectionState||'unknown'),metrics:sanitizeSettings(metrics),faults:(Array.isArray(faults)?faults:[]).slice(-50).map(x=>({time:String(x.time||''),kind:String(x.kind||'').slice(0,40)}))};
}
function updateDailyStats(file,metrics,now=new Date()){
 const all=(()=>{try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch{return {};}})();
 const day=now.toISOString().slice(0,10),clean=sanitizeSettings(metrics);
 all[day]={...(all[day]||{}),...Object.fromEntries(Object.entries(clean).filter(([,v])=>typeof v==='number'&&Number.isFinite(v)))};
 const keys=Object.keys(all).sort().slice(-365);const next=Object.fromEntries(keys.map(k=>[k,all[k]]));
 fs.mkdirSync(path.dirname(file),{recursive:true});const tmp=file+'.tmp';fs.writeFileSync(tmp,JSON.stringify(next,null,2));fs.renameSync(tmp,file);return next[day];
}
function dueSchedules(rows,now=new Date()){
 const key=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0')+'T'+now.toTimeString().slice(0,5),day=now.getDay(),time=now.toTimeString().slice(0,5);
 return normalizeSchedule(rows).filter(r=>r.enabled&&r.days.includes(day)&&r.time===time&&r.lastRun!==key).map(r=>({...r,lastRun:key}));
}
module.exports={normalizeProfiles,normalizeChannels,normalizeSchedule,normalizeHotkeys,diagnosticReport,updateDailyStats,dueSchedules,sanitizeSettings};
