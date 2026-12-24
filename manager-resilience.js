'use strict';
const fs=require('node:fs'),path=require('node:path');
const {readJson,atomicJson,redact,exportPreferences}=require('./data-safety');
const FLAGS=Object.freeze(['commandsEnabled','timersEnabled','translationEnabled','greetEnabled','antiSpam','notificationsEnabled']);
function quickPatch(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Некорректный переключатель.');
 const keys=Object.keys(input);
 if(keys.length!==1||!FLAGS.includes(keys[0])||typeof input[keys[0]]!=='boolean')throw Error('Некорректный переключатель.');
 return {[keys[0]]:input[keys[0]]};
}
function cleanTree(value,secrets){
 if(typeof value==='string')return redact(value,secrets);
 if(Array.isArray(value))return value.map(x=>cleanTree(x,secrets));
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,cleanTree(v,secrets)]));
 return value;
}
function safePreferences(settings,secrets=[]){return cleanTree(exportPreferences(settings),secrets);}
function backupSettings(dir,settings,secrets=[],now=Date.now()){
 const folder=path.join(dir,'backups');const file=path.join(folder,'settings-'+new Date(now).toISOString().replace(/[:.]/g,'-')+'.json');
 atomicJson(file,safePreferences(settings,secrets));
 const names=fs.readdirSync(folder).filter(x=>/^settings-\d{4}-\d{2}-\d{2}T[\d-]+Z\.json$/.test(x)).sort().reverse();
 for(const name of names.slice(7))fs.unlinkSync(path.join(folder,name));
 return file;
}
function loadLogs(file,secrets=[]){
 if(!fs.existsSync(file))return [];
 const data=readJson(file,16*1024*1024);
 if(!Array.isArray(data))throw Error('Некорректный журнал.');
 return data.slice(-2000).filter(e=>e&&['info','warn','error'].includes(e.level)&&typeof e.message==='string'&&typeof e.time==='string'&&Number.isFinite(Date.parse(e.time))).map((e,i)=>({id:i+1,time:new Date(e.time).toISOString(),level:e.level,message:redact(e.message,secrets).slice(0,2000)}));
}
function saveLogs(file,entries,secrets=[]){
 atomicJson(file,entries.slice(-2000).map(e=>({time:e.time,level:e.level,message:redact(e.message,secrets).slice(0,2000)})));
}
function diagnosis(token,status,metrics,joined,now=Date.now()){
 const state=status.connectionState||'stopped';
 return {checkedAt:new Date(now).toISOString(),token:{ok:token.ok===true,invalid:token.invalid===true,message:token.message,expiresIn:token.expiresIn??null},state,joined:state==='connected'&&joined===true,latency:state==='connected'&&Number.isFinite(metrics.latency)?metrics.latency:null,advice:!token.ok?token.message:state!=='connected'?'Запустите бота или проверьте соединение Twitch.':!joined?'IRC подключён, но вход в канал ещё не подтверждён. Проверьте имя канала и журнал.':'Авторизация и вход в чат подтверждены.'};
}
module.exports={quickPatch,safePreferences,backupSettings,loadLogs,saveLogs,diagnosis,FLAGS};
