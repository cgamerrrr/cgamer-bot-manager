'use strict';
const fs=require('node:fs');
const path=require('node:path');
const METRICS=['messages','participants','commands','translations'];
function readDailyStats(file){try{const value=JSON.parse(fs.readFileSync(file,'utf8'));return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}catch{return {};}}
function recordDailySnapshot(file,metrics={},now=new Date()){
 const all=readDailyStats(file),day=now.toISOString().slice(0,10),previous=all[day]||{},next={...previous};
 for(const key of METRICS){const value=metrics[key];if(Number.isFinite(value)&&value>=0)next[key]=Math.max(Number(previous[key])||0,value);}
 all[day]=next;
 const days=Object.keys(all).filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x)).sort().slice(-90);
 const output=Object.fromEntries(days.map(x=>[x,all[x]]));
 fs.mkdirSync(path.dirname(file),{recursive:true});
 const tmp=file+'.tmp';fs.writeFileSync(tmp,JSON.stringify(output,null,2));fs.renameSync(tmp,file);
 return next;
}
function toCsv(stats={}){
 const rows=[['date',...METRICS]];
 for(const day of Object.keys(stats).sort())rows.push([day,...METRICS.map(key=>Number(stats[day]?.[key])||0)]);
 return '\uFEFF'+rows.map(row=>row.map(value=>{const s=String(value);return /[",\r\n;]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;}).join(';')).join('\r\n');
}
module.exports={METRICS,readDailyStats,recordDailySnapshot,toCsv};
