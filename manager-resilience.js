'use strict';
const fs=require('node:fs'),path=require('node:path');
const {readJson,preserveCorruptFile,atomicJson,redact,exportPreferences}=require('./data-safety');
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
function validLogDocument(data){
 return Array.isArray(data)&&data.every(e=>e&&typeof e==='object'&&!Array.isArray(e)&&['info','warn','error'].includes(e.level)&&typeof e.message==='string'&&typeof e.time==='string'&&Number.isFinite(Date.parse(e.time)));
}
function loadLogs(file,secrets=[]){
 if(!fs.existsSync(file))return [];
 let value;
 try{
  value=JSON.parse(fs.readFileSync(file,'utf8'));
  if(!validLogDocument(value))throw Error('Некорректная структура журнала.');
 }catch(error){
  const recoveryFile=preserveCorruptFile(file);
  if(!recoveryFile){const blocked=Error('Повреждённый журнал не удалось сохранить в резервную копию; запись заблокирована.');blocked.writeBlocked=true;throw blocked;}
  saveLogs(file,[],secrets);
  return [];
 }
 const cleaned=value.slice(-2000).map((e,i)=>({id:i+1,time:new Date(e.time).toISOString(),level:e.level,message:sanitizeLogMessage(e.message,secrets)}));
 // Rewrite the journal immediately so credentials from older app versions are removed from disk.
 saveLogs(file,cleaned,secrets);
 return cleaned;
}
function sanitizeLogMessage(message,secrets=[]){
 return redact(message,secrets).replace(/oauth:[^\s"'&,}]+/gi,'[скрыто]').slice(0,2000);
}
function saveLogs(file,entries,secrets=[]){
 atomicJson(file,entries.slice(-2000).map(e=>({time:e.time,level:e.level,message:sanitizeLogMessage(e.message,secrets)})));
}
function diagnosis(token,status,metrics,joined,now=Date.now()){
 const state=status.connectionState||'stopped';
 return {checkedAt:new Date(now).toISOString(),token:{ok:token.ok===true,invalid:token.invalid===true,message:token.message,expiresIn:token.expiresIn??null},state,joined:state==='connected'&&joined===true,latency:state==='connected'&&Number.isFinite(metrics.latency)?metrics.latency:null,advice:!token.ok?token.message:state!=='connected'?'Запустите бота или проверьте соединение Twitch.':!joined?'IRC подключён, но вход в канал ещё не подтверждён. Проверьте имя канала и журнал.':'Авторизация и вход в чат подтверждены.'};
}

function restoreProfiles({sourceFile,destinationFile,backupDir,now=Date.now()}){
 if(!sourceFile||!destinationFile||!backupDir)throw Error('Не заданы пути восстановления.');
 if(path.resolve(sourceFile)===path.resolve(destinationFile))throw Error('Нельзя восстанавливать файл поверх самого себя.');
 const restored=require('./data-safety').validateProfiles(readJson(sourceFile));
 fs.mkdirSync(backupDir,{recursive:true});
 let backupFile=null;
 if(fs.existsSync(destinationFile)){
  const stamp=new Date(now).toISOString().replace(/[:.]/g,'-');
  const validBackup=path.join(backupDir,'fish_data-before-restore-'+stamp+'.json');
  try{
   const current=require('./data-safety').validateProfiles(readJson(destinationFile));
   atomicJson(validBackup,current);
  }catch{
   const quarantine=path.join(backupDir,'fish_data-corrupt-'+stamp+'.json');
   fs.copyFileSync(destinationFile,quarantine,fs.constants.COPYFILE_EXCL);
  }
  backupFile=fs.existsSync(validBackup)?validBackup:path.join(backupDir,'fish_data-corrupt-'+stamp+'.json');
  const retained=fs.readdirSync(backupDir).filter(name=>/^fish_data-(?:before-restore|corrupt)-.*\.json$/.test(name))
   .map(name=>({name,time:fs.statSync(path.join(backupDir,name)).mtimeMs})).sort((a,b)=>b.time-a.time);
  for(const old of retained.slice(7))fs.unlinkSync(path.join(backupDir,old.name));
 }
 atomicJson(destinationFile,restored);
 return {restored:true,backupFile};
}

module.exports={quickPatch,safePreferences,backupSettings,loadLogs,saveLogs,diagnosis,restoreProfiles,FLAGS};
