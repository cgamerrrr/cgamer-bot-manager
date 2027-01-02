'use strict';
const COMMAND_GROUPS = Object.freeze([
 ['!помощь','!help'],['!профиль','!profile'],['!баланс','!balance'],['!рыбалка','!рыба','!fish'],
 ['!ежедневно','!daily'],['!магазин','!shop'],['!купить','!buy'],['!награды','!rewards'],['!добавитьнаграду','!addreward'],['!удалитьнаграду','!delreward'],['!заказать','!redeem'],['!моинаграды','!myrewards'],['!перевести','!pay'],['!история','!history'],['!топ','!top'],
 ['!топуровней','!leveltop'],['!топрыбаки','!fishtop'],['!погода','!weather'],['!время','!time'],['!курс','!rate'],
 ['!конверт','!money'],['!перевод','!translate'],['!на'],
 ['!повезет','!повезёт'],['!рулетка'],['!удача'],['!дуэль'],['!скуф','!skuf'],['!кусь','!kus'],['!стат','!stats','!статистика'],
 ['!коллекция'],['!витрина'],['!обмен'],['!команда'],['!сезон']
]);
const commandMap = new Map(COMMAND_GROUPS.flatMap(group=>group.map(alias=>[alias,group[0]])));
const COMMAND_MODULES=Object.freeze([
 {id:'economy',label:'Экономика и рыбалка',commands:['!профиль','!баланс','!перевести','!история','!рыбалка','!ежедневно','!магазин','!награды','!добавитьнаграду','!удалитьнаграду','!заказать','!моинаграды','!купить']},
 {id:'rankings',label:'Рейтинги',commands:['!топ','!топуровней','!топрыбаки']},
 {id:'utilities',label:'Полезные команды',commands:['!погода','!время','!курс','!конверт','!стат']},
 {id:'translation',label:'Ручной перевод',commands:['!перевод','!на']},
 {id:'games',label:'Игры и развлечения',commands:['!повезет','!рулетка','!удача','!дуэль','!скуф','!кусь','!коллекция','!витрина','!обмен','!команда','!сезон']}
]);
const moduleByCommand=new Map(COMMAND_MODULES.flatMap(module=>module.commands.map(command=>[command,module.id])));
const login = (value, fallback) => /^[a-z0-9_]{1,25}$/.test(String(value||'').trim().toLowerCase()) ? String(value).trim().toLowerCase() : fallback;
function normalizeRuntime(value={}) {
 const disabledCommands=Array.isArray(value.disabledCommands)?[...new Set(value.disabledCommands.filter(x=>commandMap.has(x)).map(x=>commandMap.get(x)))]:[];
 const disabledCommandModules=Array.isArray(value.disabledCommandModules)?[...new Set(value.disabledCommandModules.filter(id=>COMMAND_MODULES.some(module=>module.id===id)))]:[];
 const cooldowns={};
 for(const [key,ms] of Object.entries(value.commandCooldowns||{})) if(commandMap.has(key)&&Number.isFinite(Number(ms))) cooldowns[commandMap.get(key)]=Math.max(500,Math.min(60000,Math.round(Number(ms))));
 return { botUsername:login(value.botUsername,'cgamer_bot'), twitchChannel:login(value.twitchChannel,'cgamer__'),
  notificationsEnabled:value.notificationsEnabled!==false, autoReconnect:value.autoReconnect!==false,
  disabledCommands, disabledCommandModules, commandCooldowns:cooldowns };
}
function commandPolicy(command,settings) {
 const key=commandMap.get(command);
 const module=moduleByCommand.get(key);
 return key?{key,module,enabled:!settings.disabledCommands.includes(key)&&!(module&&settings.disabledCommandModules?.includes(module)),cooldown:settings.commandCooldowns[key]??1500}:null;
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
module.exports={normalizeRuntime,commandPolicy,COMMAND_GROUPS,COMMAND_MODULES,createReconnectController};
