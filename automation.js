'use strict';
const clamp=(n,min,max,fallback)=>Number.isFinite(Number(n))?Math.min(max,Math.max(min,Math.round(Number(n)))):fallback;
const safeMessage=v=>typeof v==='string'?v.replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,350):'';
const roles=['all','subscriber','moderator','owner'];
const eventTypes=['twitch.follow','twitch.subscription','twitch.resubscription','twitch.subscription.gift','twitch.subscription.gift-bomb','twitch.cheer','twitch.raid'];
function normalizeAutomation(input={}){
 input=input&&typeof input==='object'?input:{};
 const customCommands=[],seen=new Set(),reserved=new Set(require('./runtime-config').COMMAND_GROUPS.flat());
 for(const row of Array.isArray(input.customCommands)?input.customCommands.slice(0,50):[]){
  const name=String(row?.name||'').toLowerCase().trim(),reply=safeMessage(row?.reply);
  if(!/^![\p{L}\p{N}_-]{1,32}$/u.test(name)||reserved.has(name)||seen.has(name)||!reply||/^[!/]/.test(reply))continue;
  seen.add(name);customCommands.push({name,reply,role:roles.includes(row.role)?row.role:'all',enabled:row.enabled!==false,cooldown:clamp(row.cooldown,1000,600000,5000)});
 }
 const timers=(Array.isArray(input.timers)?input.timers.slice(0,10):[]).map(row=>({text:safeMessage(row?.text),minutes:clamp(row?.minutes,2,1440,10),minMessages:clamp(row?.minMessages,0,1000,5),activityWindow:clamp(row?.activityWindow,1,60,5),enabled:row?.enabled===true})).filter(row=>row.text&&!/^[!/]/.test(row.text));
 const commandRoles={};for(const [k,v] of Object.entries(input.commandRoles||{}))if(reserved.has(k)&&roles.includes(v))commandRoles[k]=v;
 const eventRules=[],eventSeen=new Set();
 for(const row of Array.isArray(input.eventRules)?input.eventRules.slice(0,20):[]){const type=String(row?.type||''),reply=safeMessage(row?.reply);if(!eventTypes.includes(type)||eventSeen.has(type)||!reply||/^[!/]/.test(reply))continue;eventSeen.add(type);eventRules.push({type,reply,enabled:row.enabled===true,cooldown:clamp(row.cooldown,5000,600000,30000)});}
 const blockedWords=[...new Set((Array.isArray(input.blockedWords)?input.blockedWords:[]).map(x=>String(x||'').trim().toLocaleLowerCase('ru-RU').slice(0,60)).filter(x=>x&&!/[\x00-\x1f\x7f]/.test(x)))].slice(0,50);
 return {customCommands,timers,commandRoles,eventRules,blockedWords,followThanksEnabled:input.followThanksEnabled!==false,followThanksLanguage:['ru','en','both'].includes(input.followThanksLanguage)?input.followThanksLanguage:'both',wordFilterEnabled:input.wordFilterEnabled===true,commandsEnabled:input.commandsEnabled!==false,timersEnabled:input.timersEnabled!==false,antiSpam:input.antiSpam===true,ignoreLinks:input.ignoreLinks===true,greetEnabled:input.greetEnabled===true,greetText:safeMessage(input.greetText)||'Привет, @{user}! Добро пожаловать!'};
}
function allowedRole(role,tags={},user='',channel=''){const owner=user===channel||tags.badges?.broadcaster==='1',mod=owner||tags.mod===true||tags.badges?.moderator==='1',sub=mod||tags.subscriber===true||!!tags.badges?.subscriber||!!tags.badges?.founder;return role==='owner'?owner:role==='moderator'?mod:role==='subscriber'?sub:true;}
function renderTemplate(template,{user='',channel='',args=[],uptime=0,count=0,tier='',bits=0,viewers=0,recipient='',event=''}={}){
 const seconds=Math.max(0,Math.floor(uptime/1000)),values={user,channel,args:args.join(' '),count:String(clamp(count,0,1000000,0)),tier:safeMessage(tier),bits:String(clamp(bits,0,100000000,0)),viewers:String(clamp(viewers,0,1000000,0)),recipient:safeMessage(recipient),event:safeMessage(event),uptime:Math.floor(seconds/3600)+'ч '+Math.floor(seconds%3600/60)+'м'};
 for(let i=1;i<=9;i++)values['arg'+i]=args[i-1]||'';
 const result=safeMessage(String(template).replace(/\{(user|channel|args|arg[1-9]|uptime|count|tier|bits|viewers|recipient|event)\}/g,(_,key)=>values[key]));
 return !result||/^[!/.]/.test(result)?'':result;
}
function containsBlockedWord(text,words=[]){const normalize=value=>' '+String(value||'').toLocaleLowerCase('ru-RU').replace(/[^\p{L}\p{N}_]+/gu,' ').trim()+' ',haystack=normalize(text);return words.some(word=>{const needle=normalize(word);return needle.length>0&&haystack.includes(needle);});}
function createAutomation({now=Date.now,initial={},send=()=>{},channel='',record=()=>{},onError=()=>{}}={}){
 let config=normalizeAutomation(initial),online=false,connectedAt=0,lastTimer=-Infinity;
 const lastGreetings=new Map();
 const seenFollows=new Set();
 const users=new Set(),recent=new Map(),cooldowns=new Map(),eventCooldowns=new Map();let due=[],activity=[],pending=false,epoch=0,sequence=0;
 const reset=()=>{epoch++;activity=[];due=config.timers.map(t=>({at:now()+t.minutes*60000,sequence}));};
 function configure(input){const next=normalizeAutomation(input),changed=JSON.stringify(config.timers)!==JSON.stringify(next.timers)||config.timersEnabled!==next.timersEnabled;config=next;if(changed)reset();}
 reset();
 function setOnline(value){if(online===value)return;online=value;if(value)connectedAt=now();reset();}
 function output(text){try{const r=send(text);return r&&typeof r.then==='function'?Promise.resolve(r).catch(()=>{onError();return false;}):r;}catch{onError();return false;}}
 function chat(user,text,tags,scope='legacy'){record('messages');const userKey=`${scope}:${String(user).toLowerCase()}`;const first=!users.has(userKey);if(first&&users.size<10000){users.add(userKey);record('participants');}const stamp=now(),prev=recent.get(userKey);recent.delete(userKey);recent.set(userKey,{text:text.toLowerCase(),time:stamp});while(recent.size>5000)recent.delete(recent.keys().next().value);if(config.antiSpam&&((prev&&prev.text===text.toLowerCase()&&stamp-prev.time<15000)||/(.)\1{6,}/u.test(text)||(config.ignoreLinks&&/(https?:\/\/|www\.|discord\.gg\/)/i.test(text)))){record('ignored');return false;}if(config.wordFilterEnabled&&containsBlockedWord(text,config.blockedWords)){record('ignored');return false;}if(online&&!/^[!/]/.test(text)){activity.push({at:stamp,sequence:++sequence});if(activity.length>1000)activity.shift();}const lastGreeting=lastGreetings.get(scope)??-Infinity;if(online&&first&&config.greetEnabled&&stamp-lastGreeting>=30000&&!text.startsWith('!')){const reply=renderTemplate(config.greetText,{user,channel,uptime:stamp-connectedAt});if(reply){output(reply);lastGreetings.set(scope,stamp);}}return true;}
 function command(name,user,tags,args=[],scope='legacy'){const row=config.customCommands.find(x=>x.name===name);if(!row)return false;if(!config.commandsEnabled||!row.enabled||!allowedRole(row.role,tags,user,channel))return true;const key=`${scope}:${name}`,n=now();if(n-(cooldowns.get(key)??-Infinity)<row.cooldown)return true;const reply=renderTemplate(row.reply,{user,channel,args,uptime:online?n-connectedAt:0});if(!reply)return true;cooldowns.set(key,n);record('commands');output(reply);return true;}
 function permits(name,tags,user){return config.commandsEnabled&&allowedRole(config.commandRoles[name]||'all',tags,user,channel);}
 function event(input={}){const type=String(input.type||''),payload=input.payload&&typeof input.payload==='object'?input.payload:{},rule=config.eventRules.find(row=>row.type===type&&row.enabled);if(!rule)return false;const n=now(),last=eventCooldowns.get(type)??-Infinity;if(n-last<rule.cooldown)return true;const reply=renderTemplate(rule.reply,{user:payload.username||'',channel:payload.channel||channel,count:payload.count||0,tier:payload.tier||'',bits:payload.bits||0,viewers:payload.viewers||0,recipient:payload.recipient||'',event:type,uptime:online?n-connectedAt:0});if(!reply)return true;eventCooldowns.set(type,n);output(reply);return true;}
 function tick(){if(!online||!config.timersEnabled||pending)return;const n=now();if(n-lastTimer<60000)return;for(let i=0;i<config.timers.length;i++){const row=config.timers[i];if(!row.enabled||n<due[i].at||activity.filter(t=>t.at>=n-row.activityWindow*60000&&t.sequence>due[i].sequence).length<row.minMessages)continue;const text=renderTemplate(row.text,{channel,uptime:n-connectedAt});due[i]={at:n+row.minutes*60000,sequence};lastTimer=n;if(!text)break;const result=output(text),generation=epoch,done=ok=>{if(ok!==false)record('timers');else if(generation===epoch)due[i].at=Math.max(now()+60000,due[i].at);};if(result&&typeof result.then==='function'){pending=true;Promise.resolve(result).then(done,()=>{onError();done(false);}).finally(()=>{pending=false;});}else done(result);break;}}
 function followEvent(input){
  const p=input?.payload||{},user=String(p.username||'').toLowerCase(),room=String(p.channel||'').replace(/^#/,'').toLowerCase();
  if(!/^[a-z0-9_]{1,25}$/.test(user)||room!==String(channel).toLowerCase())return false;
  const key=p.followedAt?room+':'+user+':'+p.followedAt:'';
  if(key&&seenFollows.has(key))return true;
  if(key){seenFollows.add(key);if(seenFollows.size>2000)seenFollows.delete(seenFollows.values().next().value);}
  const rule=config.eventRules.find(row=>row.type==='twitch.follow'&&row.enabled);
  if(rule)return event(input);
  if(!config.followThanksEnabled)return false;
  const ru='Спасибо за фоллоу, @'+user+'! ❤️',en='Thank you for following @'+user+'! :)';
  output(config.followThanksLanguage==='ru'?ru:config.followThanksLanguage==='en'?en:ru+' '+en);
  return true;
 }
 return {configure,setOnline,chat,command,permits,event:input=>input?.type==='twitch.follow'?followEvent(input):event(input),tick};
}
module.exports={normalizeAutomation,allowedRole,createAutomation,renderTemplate,containsBlockedWord,clamp};
