'use strict';
const COMMAND_GROUPS = Object.freeze([
 ['!помощь','!help'],['!профиль','!profile'],['!баланс','!balance'],['!рыбалка','!рыба','!fish'],
 ['!ежедневно','!daily'],['!магазин','!shop'],['!купить','!buy'],['!награды','!rewards'],['!добавитьнаграду','!addreward'],['!удалитьнаграду','!delreward'],['!заказать','!redeem'],['!моинаграды','!myrewards'],['!перевести','!pay'],['!история','!history'],['!топ','!top'],
 ['!топуровней','!leveltop'],['!топрыбаки','!fishtop'],['!погода','!weather'],['!время','!time'],['!курс','!rate'],
 ['!конверт','!money'],['!перевод','!translate'],['!на'],
 ['!повезет','!повезёт'],['!рулетка'],['!удача'],['!дуэль']
]);
const commandMap = new Map(COMMAND_GROUPS.flatMap(group=>group.map(alias=>[alias,group[0]])));
const login = (value, fallback) => /^[a-z0-9_]{1,25}$/.test(String(value||'').trim().toLowerCase()) ? String(value).trim().toLowerCase() : fallback;
function normalizeRuntime(value={}) {
 const disabledCommands=Array.isArray(value.disabledCommands)?[...new Set(value.disabledCommands.filter(x=>commandMap.has(x)).map(x=>commandMap.get(x)))]:[];
 const cooldowns={};
 for(const [key,ms] of Object.entries(value.commandCooldowns||{})) if(commandMap.has(key)&&Number.isFinite(Number(ms))) cooldowns[commandMap.get(key)]=Math.max(500,Math.min(60000,Math.round(Number(ms))));
 return { botUsername:login(value.botUsername,'cgamer_bot'), twitchChannel:login(value.twitchChannel,'cgamer__'),
  notificationsEnabled:value.notificationsEnabled!==false, autoReconnect:value.autoReconnect!==false,
  disabledCommands, commandCooldowns:cooldowns };
}
function commandPolicy(command,settings) {
 const key=commandMap.get(command);
 return key?{key,enabled:!settings.disabledCommands.includes(key),cooldown:settings.commandCooldowns[key]??1500}:null;
}
function createReconnectController({connect,emit=()=>{},schedule=setTimeout,cancel=clearTimeout,enabled=true}) {
 let timer=null, attempt=0, connecting=false, stopped=false, online=false, blocked=false;
 function retry(reason) {
  if(stopped||blocked||online||!enabled||timer!==null||connecting)return;
  const delay=Math.min(1000*2**Math.min(attempt++,6),60000);
  emit('reconnecting', {delay,attempt,reason});
  timer=schedule(()=>{timer=null;void start();},delay);
 }
 async function start(){
  if(stopped||blocked||connecting||online)return;
  connecting=true;emit('connecting',{attempt});
  let failed=false;
  try{await connect();}catch{failed=true;}
  finally{connecting=false; if(failed||!online){if(!stopped&&!blocked&&!enabled)emit('disconnected',{reason:'connect-failed'});retry('connect-failed');}}
 }
 function connected(){if(stopped||blocked)return; online=true;attempt=0;if(timer!==null){cancel(timer);timer=null;}emit('connected',{});}
 function disconnected(reason='offline'){
  if(stopped||blocked)return;online=false;emit('disconnected',{reason});retry(reason);
 }
 function authFailed(){blocked=true;online=false;if(timer!==null){cancel(timer);timer=null;}emit('auth-error',{});}
 function stop(){stopped=true;online=false;if(timer!==null){cancel(timer);timer=null;}}
 return {start,connected,disconnected,authFailed,stop};
}
module.exports={normalizeRuntime,commandPolicy,COMMAND_GROUPS,createReconnectController};
