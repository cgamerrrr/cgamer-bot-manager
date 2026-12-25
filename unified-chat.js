'use strict';

const PLATFORMS=Object.freeze(['twitch','youtube','goodgame','kick']);
const MAX_USERNAME=70,MAX_TEXT=500,MAX_CHANNEL=100;

function clean(value,max){
 return typeof value==='string'?value.replace(/[\\x00-\\x1f\\x7f]/g,' ').trim().slice(0,max):'';
}
function normalizeUnifiedMessage(input){
 if(!input||!PLATFORMS.includes(input.platform))return null;
 const username=clean(input.username,MAX_USERNAME),text=clean(input.text,MAX_TEXT);
 if(!username||!text)return null;
 const parsed=Date.parse(input.time);
 return {
  platform:input.platform,username,text,
  channel:clean(input.channel,MAX_CHANNEL),
  time:Number.isFinite(parsed)?new Date(parsed).toISOString():new Date().toISOString(),
  messageId:clean(input.messageId,160)||null,
  type:clean(input.type,40)||'chat.message'
 };
}
function createUnifiedChatStore({limit=300}={}){
 const max=Math.max(1,Math.min(5000,Number(limit)||300));
 let entries=[],nextId=0;
 const seen=new Map();
 function add(input){
  const normalized=normalizeUnifiedMessage(input);if(!normalized)return null;
  const key=normalized.messageId?normalized.platform+':'+normalized.messageId:null;
  if(key&&seen.has(key))return null;
  const entry={...normalized,id:++nextId};
  entries.push(entry);
  if(key)seen.set(key,entry.id);
  while(entries.length>max){
   const removed=entries.shift();
   if(removed.messageId)seen.delete(removed.platform+':'+removed.messageId);
  }
  return entry;
 }
 function list(){return entries.slice();}
 function clear(platform){
  if(!platform){entries=[];seen.clear();return;}
  entries=entries.filter(entry=>entry.platform!==platform);
  for(const [key,id] of seen)if(!entries.some(entry=>entry.id===id))seen.delete(key);
 }
 function snapshot(){return {total:entries.length,platforms:Object.fromEntries(PLATFORMS.map(platform=>[platform,entries.filter(entry=>entry.platform===platform).length]))};}
 return Object.freeze({add,list,clear,snapshot});
}
module.exports={PLATFORMS,normalizeUnifiedMessage,createUnifiedChatStore};
