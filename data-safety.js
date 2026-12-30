'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {normalizeRuntime}=require('./runtime-config');
const {normalizeAutomation,clamp}=require('./automation');
const {normalizeTranslationSettings}=require('./translation-config');
const {normalizeProvider}=require('./translation-providers');
const {normalizeSchedule}=require('./manager-features');
function preferences(v={}){
 return {autoStartBot:v.autoStartBot!==false,autoRestartBot:v.autoRestartBot!==false,launchAtLogin:v.launchAtLogin===true,startMinimized:v.startMinimized===true,
 closeToTray:v.closeToTray!==false,theme:v.theme==='light'?'light':'dark',zoom:clamp(v.zoom,80,125,100),updateChannel:v.updateChannel==='beta'?'beta':'latest',
 ...normalizeRuntime(v),...normalizeAutomation(v),schedules:normalizeSchedule(v.schedules),...normalizeTranslationSettings(v),...normalizeProvider(v)};
}
function redact(text,secrets=[]){
 let result=String(text)
  // Redact complete authorization credentials before parsing key/value fields.
  .replace(/(?:Bearer|DeepL-Auth-Key)\s+[^\s,;"']+/gi,'[скрыто]')
  .replace(/(["']?(?:access[_-]?token|refresh[_-]?token|oauth[_-]?token|client[_-]?secret|api[_-]?key|auth[_-]?key|authorization|password|secret|token)["']?\s*[:=]\s*["']?)[^"'&\s},]+/gi,'$1[скрыто]')
  .replace(/([?&](?:api_key|access_token|refresh_token|auth_key|token|key|client_secret)=)[^&\s#]+/gi,'$1[скрыто]')
  .replace(/oauth:[a-z0-9]+/gi,'[скрыто]');
 for(const s of secrets.filter(x=>typeof x==='string'&&x.length>=4).sort((a,b)=>b.length-a.length))result=result.split(s).join('[скрыто]');
 return result;
}
function readJson(file,max=10*1024*1024){if(fs.statSync(file).size>max)throw Error('Файл слишком большой.');return JSON.parse(fs.readFileSync(file,'utf8'));}
function atomicJson(file,value){fs.mkdirSync(path.dirname(file),{recursive:true});const tmp=file+'.'+process.pid+'.tmp';try{fs.writeFileSync(tmp,JSON.stringify(value,null,2),{mode:0o600});fs.renameSync(tmp,file);}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}}

function preserveCorruptFile(file,now=Date.now){
 if(typeof file!=='string'||!file||!fs.existsSync(file))return '';
 const stamp=String(now());let target=file+'.recovery-'+stamp,suffix=0;
 while(fs.existsSync(target))target=file+'.recovery-'+stamp+'-'+(++suffix);
 try{fs.copyFileSync(file,target,fs.constants.COPYFILE_EXCL);return target;}catch{return '';}
}
function readJsonRecover(file,max=10*1024*1024,now=Date.now,validate=()=>true){
 if(!fs.existsSync(file))return {exists:false,ok:true,value:null,recoveryFile:'',writeBlocked:false};
 try{
  const value=readJson(file,max);
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Некорректная структура JSON.');
  if(typeof validate!=='function'||validate(value)!==true)throw Error('Некорректная структура JSON.');
  return {exists:true,ok:true,value,recoveryFile:'',writeBlocked:false};
 }catch(error){
  const recoveryFile=preserveCorruptFile(file,now);
  return {exists:true,ok:false,value:null,recoveryFile,writeBlocked:!recoveryFile,error};
 }
}


function validateSettingsDocument(value){
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const strings=['oauthEncrypted','oauthRefreshEncrypted','eventsubOAuthEncrypted','eventsubOAuthRefreshEncrypted','botUsername','twitchChannel','activeEventSubUsername','translationTarget','translationProvider','fallbackProvider','libreEndpoint','theme','updateChannel','greetText'];
 const booleans=['autoStartBot','autoRestartBot','launchAtLogin','startMinimized','closeToTray','notificationsEnabled','autoReconnect','translationEnabled','translationToChat','wordFilterEnabled','commandsEnabled','timersEnabled','antiSpam','ignoreLinks','greetEnabled'];
 const arrays=['eventsubAccounts','disabledCommands','disabledCommandModules','schedules','customCommands','timers','eventRules','blockedWords','translationIgnoredUsers'];
 for(const key of strings)if(value[key]!==undefined&&typeof value[key]!=='string')return false;
 for(const key of booleans)if(value[key]!==undefined&&typeof value[key]!=='boolean')return false;
 for(const key of arrays)if(value[key]!==undefined&&!Array.isArray(value[key]))return false;
 for(const key of ['providerKeys','commandCooldowns'])if(value[key]!==undefined&&(!value[key]||typeof value[key]!=='object'||Array.isArray(value[key])))return false;
 if(value.providerKeys&&Object.values(value.providerKeys).some(item=>typeof item!=='string'))return false;
 if(value.commandCooldowns&&Object.values(value.commandCooldowns).some(item=>!Number.isFinite(item)))return false;
 if(value.eventsubAccounts&&value.eventsubAccounts.some(row=>!row||typeof row!=='object'||Array.isArray(row)||typeof row.username!=='string'||(row.accessEncrypted!==undefined&&typeof row.accessEncrypted!=='string')||(row.refreshEncrypted!==undefined&&typeof row.refreshEncrypted!=='string')))return false;
 if(value.schedules&&value.schedules.some(row=>!row||typeof row!=='object'||Array.isArray(row)|| (row.days!==undefined&&!Array.isArray(row.days))))return false;
 if(value.customCommands&&value.customCommands.some(row=>!row||typeof row!=='object'||Array.isArray(row)))return false;
 if(value.timers&&value.timers.some(row=>!row||typeof row!=='object'||Array.isArray(row)))return false;
 if(value.eventRules&&value.eventRules.some(row=>!row||typeof row!=='object'||Array.isArray(row)))return false;
 if(value.zoom!==undefined&&!Number.isFinite(value.zoom))return false;
 for(const key of ['translationMinLength'])if(value[key]!==undefined&&!Number.isFinite(value[key]))return false;
 return true;
}
function validateFishingSettingsDocument(value){
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const strings=['rewardKeywords','command'];
 const booleans=['enableChatCommands','enableChannelPoints','enableBits','enableSubscriptions','enableGiftSubscriptions'];
 const numbers=['bitsMinimum','cooldownSeconds','queueLimit','castDurationMs','biteDurationMs'];
 for(const key of strings)if(value[key]!==undefined&&typeof value[key]!=='string')return false;
 for(const key of booleans)if(value[key]!==undefined&&typeof value[key]!=='boolean')return false;
 for(const key of numbers)if(value[key]!==undefined&&(!Number.isFinite(value[key])||value[key]<0))return false;
 for(const key of ['fishWeights','fishCatalog'])if(value[key]!==undefined&&(!value[key]||typeof value[key]!=='object'||Array.isArray(value[key])))return false;
 if(value.customFish!==undefined&&(!Array.isArray(value.customFish)||value.customFish.some(row=>!row||typeof row!=='object'||Array.isArray(row))))return false;
 if(value.fishWeights&&Object.values(value.fishWeights).some(n=>!Number.isFinite(n)||n<0))return false;
 if(value.fishCatalog&&Object.values(value.fishCatalog).some(row=>!row||typeof row!=='object'||Array.isArray(row)))return false;
 return true;
}

function validateConfigProfilesDocument(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||!Array.isArray(value.profiles)||value.profiles.length>20)return false;
 if(value.activeId!==undefined&&typeof value.activeId!=='string')return false;
 return value.profiles.every(profile=>{
  if(!profile||typeof profile!=='object'||Array.isArray(profile))return false;
  if(profile.id!==undefined&&typeof profile.id!=='string')return false;
  if(profile.name!==undefined&&typeof profile.name!=='string')return false;
  if(profile.settings!==undefined&&(!profile.settings||typeof profile.settings!=='object'||Array.isArray(profile.settings)))return false;
  if(profile.channels!==undefined&&(!Array.isArray(profile.channels)||profile.channels.length>10||profile.channels.some(channel=>!channel||typeof channel!=='object'||Array.isArray(channel)||(channel.channel!==undefined&&typeof channel.channel!=='string'))))return false;
  return true;
 });
}
function validateProfiles(data){
 if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).length>100000)throw Error('Неверный файл профилей.');
 for(const [name,row] of Object.entries(data)){
  // Legacy keys are plain viewer names. New multi-platform records use
  // @v1:<platform>:<connection-id>:<viewer-name>; validate both formats.
  const legacy=/^[a-z0-9_]{1,25}$/i.test(name);
  const namespaced=/^@v1:[a-z0-9_-]{1,24}:[a-z0-9:_-]{1,160}:[a-z0-9_]{1,25}$/i.test(name);
  const viewerName=namespaced?name.slice(name.lastIndexOf(':')+1):name;
  if((!legacy&&!namespaced)||['__proto__','constructor','prototype'].includes(viewerName.toLowerCase())||!row||typeof row!=='object'||Array.isArray(row))throw Error('Неверная запись профиля.');
  for(const k of ['level','xp','coins','fish','rareFish','legendaryFish','totalCatches'])if(row[k]!==undefined&&(!Number.isFinite(row[k])||row[k]<0))throw Error('Неверные числовые данные профиля.');
 }
 return data;
}
function exportPreferences(settings){return {format:'cgamer-preferences',schema:1,settings:preferences(settings)};}
function importPreferences(data){if(data?.format!=='cgamer-preferences'||data.schema!==1||!data.settings||typeof data.settings!=='object'||Array.isArray(data.settings))throw Error('Неподдерживаемый формат настроек.');return preferences(data.settings);}
module.exports={preferences,redact,readJson,readJsonRecover,preserveCorruptFile,atomicJson,validateProfiles,validateSettingsDocument,validateFishingSettingsDocument,validateConfigProfilesDocument,exportPreferences,importPreferences};
