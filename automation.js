'use strict';
const clamp=(n,min,max,fallback)=>Number.isFinite(Number(n))?Math.min(max,Math.max(min,Math.round(Number(n)))):fallback;
const safeMessage=v=>typeof v==='string'?v.replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,350):'';
const roles=['all','subscriber','moderator','owner'];
function normalizeAutomation(input={}){
 const customCommands=[], seen=new Set();
 const reserved=new Set(require('./runtime-config').COMMAND_GROUPS.flat());
 for(const row of Array.isArray(input.customCommands)?input.customCommands.slice(0,50):[]){
  const name=String(row?.name||'').toLowerCase().trim(),reply=safeMessage(row?.reply);
  if(!/^![\p{L}\p{N}_-]{1,32}$/u.test(name)||reserved.has(name)||seen.has(name)||!reply||/^[!/]/.test(reply))continue;
  seen.add(name);customCommands.push({name,reply,role:roles.includes(row.role)?row.role:'all',enabled:row.enabled!==false,cooldown:clamp(row.cooldown,1000,600000,5000)});
 }
 const timers=(Array.isArray(input.timers)?input.timers.slice(0,10):[]).map(row=>({text:safeMessage(row?.text),minutes:clamp(row?.minutes,2,1440,10),minMessages:clamp(row?.minMessages,0,1000,5),enabled:row?.enabled===true})).filter(row=>row.text&&!/^[!/]/.test(row.text));
 const commandRoles={};for(const [k,v] of Object.entries(input.commandRoles||{}))if(reserved.has(k)&&roles.includes(v))commandRoles[k]=v;
 return {customCommands,timers,commandRoles,antiSpam:input.antiSpam===true,ignoreLinks:input.ignoreLinks===true,greetEnabled:input.greetEnabled===true,greetText:safeMessage(input.greetText)||'Привет, @{user}! Добро пожаловать!'};
}
function allowedRole(role,tags={},user='',channel=''){
 const owner=user===channel||tags.badges?.broadcaster==='1';
 const mod=owner||tags.mod===true||tags.badges?.moderator==='1';
 const sub=mod||tags.subscriber===true||!!tags.badges?.subscriber||!!tags.badges?.founder;
 return role==='owner'?owner:role==='moderator'?mod:role==='subscriber'?sub:true;
}
function createAutomation({now=Date.now,initial={},send=()=>{},channel='',record=()=>{}}={}){
 let config=normalizeAutomation(initial),online=false, total=0, lastGreeting=-Infinity,lastTimer=-Infinity;
 const users=new Set(),recent=new Map(),cooldowns=new Map(); let due=[];
 function configure(input){config=normalizeAutomation(input);due=config.timers.map(t=>({at:now()+t.minutes*60000,total}));}
 configure(initial);
 function setOnline(value){online=value;if(value){due=config.timers.map(t=>({at:now()+t.minutes*60000,total}));}}
 function chat(user,text,tags){
  total++;record('messages');const first=!users.has(user);
  if(first&&users.size<10000){users.add(user);record('participants');}
  const stamp=now(),prev=recent.get(user);
  recent.delete(user);recent.set(user,{text:text.toLowerCase(),time:stamp});
  while(recent.size>5000)recent.delete(recent.keys().next().value);
  if(config.antiSpam&&((prev&&prev.text===text.toLowerCase()&&stamp-prev.time<15000)||/(.)\1{6,}/u.test(text)||(config.ignoreLinks&&/(https?:\/\/|www\.|discord\.gg\/)/i.test(text)))){record('ignored');return false;}
  if(online&&first&&users.has(user)&&config.greetEnabled&&stamp-lastGreeting>=30000&&!text.startsWith('!')){
   const reply=config.greetText.replace(/\{user\}/g,user);if(!/^[!/]/.test(reply)){send(reply);lastGreeting=stamp;}
  }
  return true;
 }
 function command(name,user,tags){
  const row=config.customCommands.find(x=>x.name===name);
  if(!row)return false;
  if(!row.enabled||!allowedRole(row.role,tags,user,channel))return true;
  const n=now();if(n-(cooldowns.get(name)??-Infinity)<row.cooldown)return true;
  cooldowns.set(name,n);record('commands');send(row.reply.replace(/\{user\}/g,user));return true;
 }
 function permits(name,tags,user){return allowedRole(config.commandRoles[name]||'all',tags,user,channel);}
 function tick(){
  if(!online)return;
  const n=now();if(n-lastTimer<60000)return;
  for(let i=0;i<config.timers.length;i++){const row=config.timers[i],d=due[i];
   if(row.enabled&&n>=d.at&&total-d.total>=row.minMessages){send(row.text);record('timers');due[i]={at:n+row.minutes*60000,total};lastTimer=n;break;}
  }
 }
 return {configure,setOnline,chat,command,permits,tick};
}
module.exports={normalizeAutomation,allowedRole,createAutomation,clamp};
