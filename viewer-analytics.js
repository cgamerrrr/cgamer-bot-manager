'use strict';

const fs=require('node:fs');
const path=require('node:path');
const MAX_VIEWERS=5000;
const RETENTION_DAYS=90;
const NAME=/^[a-z0-9_]{1,25}$/;

function readStore(file){
 try{
  const value=JSON.parse(fs.readFileSync(file,'utf8'));
  return value&&typeof value==='object'&&!Array.isArray(value)?value:{};
 }catch{return {};}
}
function dayKey(value){return new Date(value).toISOString().slice(0,10);}
function pruneViewer(viewer,cutoff){
 const daily=viewer.daily&&typeof viewer.daily==='object'&&!Array.isArray(viewer.daily)?viewer.daily:{};
 for(const day of Object.keys(daily))if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||day<cutoff)delete daily[day];
 viewer.daily=daily;
}
function writeStore(file,store){
 fs.mkdirSync(path.dirname(file),{recursive:true});
 const temp=file+'.tmp';
 fs.writeFileSync(temp,JSON.stringify(store,null,2),'utf8');
 fs.renameSync(temp,file);
}
function recordViewerMessage(file,username,now=Date.now()){
 const name=String(username||'').trim().toLowerCase();
 if(!NAME.test(name))return null;
 const timestamp=Number(now);
 if(!Number.isFinite(timestamp)||timestamp<0)return null;
 const store=readStore(file),today=dayKey(timestamp);
 const cutoff=dayKey(timestamp-RETENTION_DAYS*86400000);
 for(const [key,viewer] of Object.entries(store)){
  if(!NAME.test(key)||!viewer||typeof viewer!=='object'||Array.isArray(viewer)){delete store[key];continue;}
  pruneViewer(viewer,cutoff);
  if(!viewer.daily||!Object.keys(viewer.daily).length)delete store[key];
 }
 let viewer=store[name];
 if(!viewer)viewer=store[name]={firstSeen:new Date(timestamp).toISOString(),lastSeen:new Date(timestamp).toISOString(),totalMessages:0,daily:{}};
 viewer.firstSeen=Number.isFinite(Date.parse(viewer.firstSeen))?viewer.firstSeen:new Date(timestamp).toISOString();
 viewer.lastSeen=new Date(timestamp).toISOString();
 viewer.totalMessages=Math.min(Number.MAX_SAFE_INTEGER,Math.max(0,Number(viewer.totalMessages)||0)+1);
 viewer.daily[today]=Math.min(Number.MAX_SAFE_INTEGER,Math.max(0,Number(viewer.daily[today])||0)+1);
 const names=Object.keys(store);
 if(names.length>MAX_VIEWERS){
  names.sort((a,b)=>Date.parse(store[a].lastSeen||0)-Date.parse(store[b].lastSeen||0));
  for(const key of names.slice(0,names.length-MAX_VIEWERS))delete store[key];
 }
 writeStore(file,store);
 return summarizeViewerActivity(store,timestamp);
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
 const store=readStore(file),cutoff=dayKey(Number(now)-RETENTION_DAYS*86400000);
 for(const [key,viewer] of Object.entries(store)){
  if(!NAME.test(key)||!viewer||typeof viewer!=='object'||Array.isArray(viewer)){delete store[key];continue;}
  pruneViewer(viewer,cutoff);
  if(!Object.keys(viewer.daily).length)delete store[key];
 }
 return summarizeViewerActivity(store,now);
}
module.exports={MAX_VIEWERS,RETENTION_DAYS,recordViewerMessage,readViewerActivity,summarizeViewerActivity};
