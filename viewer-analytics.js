'use strict';

const fs=require('node:fs');
const path=require('node:path');
const {preserveCorruptFile}=require('./data-safety');
const MAX_VIEWERS=5000;
const RETENTION_DAYS=90;
const FLUSH_DELAY_MS=1500;
const PRUNE_INTERVAL_MS=60*60*1000;
const NAME=/^[a-z0-9_]{1,25}$/;
const stores=new Map();

function validateStore(value){
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid viewer analytics format.');
 for(const [name,viewer] of Object.entries(value)){
  if(!NAME.test(name)||!viewer||typeof viewer!=='object'||Array.isArray(viewer))throw new Error('Invalid viewer analytics entry.');
  if(viewer.totalMessages!==undefined&&(!Number.isSafeInteger(viewer.totalMessages)||viewer.totalMessages<0))throw new Error('Invalid viewer message counter.');
  for(const field of ['firstSeen','lastSeen']){
   if(viewer[field]!==undefined&&(typeof viewer[field]!=='string'||!Number.isFinite(Date.parse(viewer[field]))))throw new Error('Invalid viewer timestamp.');
  }
  // Older viewer records may omit daily activity; the runtime already treats it as empty.
  if(viewer.daily!==undefined&&(!viewer.daily||typeof viewer.daily!=='object'||Array.isArray(viewer.daily)))throw new Error('Invalid viewer daily activity.');
  for(const [day,count] of Object.entries(viewer.daily||{})){
   if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||new Date(day).toISOString?.().slice(0,10)!==day||!Number.isSafeInteger(count)||count<0)throw new Error('Invalid viewer daily counter.');
  }
 }
 return value;
}
function readStore(file){
 if(!fs.existsSync(file))return {data:{},writeBlocked:false,recoveryFile:''};
 try{
  const value=validateStore(JSON.parse(fs.readFileSync(file,'utf8')));
  return {data:value,writeBlocked:false,recoveryFile:''};
 }catch{
  const recoveryFile=preserveCorruptFile(file);
  return {data:{},writeBlocked:!recoveryFile,recoveryFile};
 }
}
function stateFor(file){
 let state=stores.get(file);
 if(!state){const loaded=readStore(file);state={...loaded,dirty:false,timer:null,lastPrunedAt:0};stores.set(file,state);}
 return state;
}
function dayKey(value){return new Date(value).toISOString().slice(0,10);}
function pruneViewer(viewer,cutoff){
 const daily=viewer.daily&&typeof viewer.daily==='object'&&!Array.isArray(viewer.daily)?viewer.daily:{};
 let changed=false;
 for(const day of Object.keys(daily))if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||day<cutoff){delete daily[day];changed=true;}
 viewer.daily=daily;
 return changed;
}
function writeStore(file,store){
 fs.mkdirSync(path.dirname(file),{recursive:true});
 const temp=file+'.tmp';
 fs.writeFileSync(temp,JSON.stringify(store,null,2),'utf8');
 fs.renameSync(temp,file);
}
function scheduleFlush(file,state){
 if(state.writeBlocked)return;
 state.dirty=true;
 if(state.timer)clearTimeout(state.timer);
 state.timer=setTimeout(()=>{state.timer=null;try{flushViewerActivity(file);}catch{state.dirty=true;}},FLUSH_DELAY_MS);
 state.timer.unref?.();
}
function flushViewerActivity(file){
 const state=stores.get(file);
 if(!state||!state.dirty)return false;
 if(state.timer){clearTimeout(state.timer);state.timer=null;}
 writeStore(file,state.data);
 state.dirty=false;
 return true;
}
function pruneStore(store,cutoff){
 let changed=false;
 for(const [key,viewer] of Object.entries(store)){
  if(!NAME.test(key)||!viewer||typeof viewer!=='object'||Array.isArray(viewer)){delete store[key];changed=true;continue;}
  const hadDatedActivity=!!viewer.daily&&typeof viewer.daily==='object'&&!Array.isArray(viewer.daily)&&Object.keys(viewer.daily).length>0;
  if(pruneViewer(viewer,cutoff))changed=true;
  // Keep lifetime-only records with no dated history, but remove records whose dated activity has expired.
  if(!Object.keys(viewer.daily).length&&(hadDatedActivity||!(Number.isSafeInteger(viewer.totalMessages)&&viewer.totalMessages>0))){delete store[key];changed=true;}
 }
 return changed;
}
function recordViewerMessage(file,username,now=Date.now()){
 const name=String(username||'').trim().toLowerCase();
 if(!NAME.test(name))return null;
 const timestamp=Number(now);
 if(!Number.isFinite(timestamp)||timestamp<0)return null;
 const state=stateFor(file);if(state.writeBlocked)return null;
 const store=state.data,today=dayKey(timestamp);
 if(timestamp-state.lastPrunedAt>=PRUNE_INTERVAL_MS){
  if(pruneStore(store,dayKey(timestamp-RETENTION_DAYS*86400000)))state.dirty=true;
  state.lastPrunedAt=timestamp;
 }
 let viewer=store[name];
 if(!viewer)viewer=store[name]={firstSeen:new Date(timestamp).toISOString(),lastSeen:new Date(timestamp).toISOString(),totalMessages:0,daily:{}};
 viewer.firstSeen=Number.isFinite(Date.parse(viewer.firstSeen))?viewer.firstSeen:new Date(timestamp).toISOString();
 viewer.lastSeen=new Date(timestamp).toISOString();
 viewer.totalMessages=Math.min(Number.MAX_SAFE_INTEGER,Math.max(0,Number(viewer.totalMessages)||0)+1);
 if(!viewer.daily||typeof viewer.daily!=='object'||Array.isArray(viewer.daily))viewer.daily={};
 viewer.daily[today]=Math.min(Number.MAX_SAFE_INTEGER,Math.max(0,Number(viewer.daily[today])||0)+1);
 const names=Object.keys(store);
 if(names.length>MAX_VIEWERS){
  names.sort((a,b)=>Date.parse(store[a].lastSeen||0)-Date.parse(store[b].lastSeen||0));
  for(const key of names.slice(0,names.length-MAX_VIEWERS))delete store[key];
 }
 scheduleFlush(file,state);
 return true;
}
function summarizeViewerActivity(store,now=Date.now()){
 const cutoff=dayKey(Number(now)-7*86400000);
 const viewers=Object.entries(store||{}).map(([username,value])=>{
  const daily=value.daily&&typeof value.daily==='object'?value.daily:{};
  const last7Days=Object.entries(daily).reduce((sum,[day,count])=>sum+(day>=cutoff?Math.max(0,Number(count)||0):0),0);
  return {username,totalMessages:Math.max(0,Number(value.totalMessages)||0),last7Days,firstSeen:value.firstSeen||null,lastSeen:value.lastSeen||null};
 }).sort((a,b)=>b.last7Days-a.last7Days||b.totalMessages-a.totalMessages||a.username.localeCompare(b.username));
 const totalMessages=viewers.reduce((sum,item)=>sum+item.totalMessages,0);
 return {trackedViewers:viewers.length,totalMessages,activeLast7Days:viewers.filter(item=>item.last7Days>0).length,topViewers:viewers.slice(0,10)};
}
function readViewerActivity(file,now=Date.now()){
 const state=stateFor(file),timestamp=Number(now);
 if(state.writeBlocked)return summarizeViewerActivity({},Number.isFinite(timestamp)&&timestamp>=0?timestamp:Date.now());
 if(!Number.isFinite(timestamp)||timestamp<0)return summarizeViewerActivity({},Date.now());
 if(pruneStore(state.data,dayKey(timestamp-RETENTION_DAYS*86400000)))scheduleFlush(file,state);
 state.lastPrunedAt=Math.max(state.lastPrunedAt,timestamp);
 return summarizeViewerActivity(state.data,timestamp);
}
module.exports={MAX_VIEWERS,RETENTION_DAYS,recordViewerMessage,readViewerActivity,summarizeViewerActivity,flushViewerActivity};
