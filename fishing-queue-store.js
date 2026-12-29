'use strict';
const fs=require('node:fs');
const {atomicJson}=require('./data-safety');
const PLATFORMS=new Set(['twitch','goodgame','youtube','kick','vk']);
function cleanName(value){return String(value??'').replace(/[<>\u0000-\u001f\r\n]/g,'').trim().slice(0,24);}
function normalizeQueue(value){
 if(!Array.isArray(value))return [];
 const result=[],ids=new Set(),identities=new Set();let nextId=0;
 for(const item of value.slice(0,500)){
  if(!item||typeof item!=='object'||Array.isArray(item))continue;
  const name=cleanName(item.name);if(!name||['__proto__','prototype','constructor'].includes(name.toLowerCase()))continue;
  const requested=String(item.platform||'twitch').trim().toLowerCase(),platform=PLATFORMS.has(requested)?requested:'twitch';
  const identity=platform+':'+name.toLocaleLowerCase('ru-RU');if(identities.has(identity))continue;identities.add(identity);
  let id=typeof item.id==='string'&&/^fish-\d{1,12}$/.test(item.id)&&!ids.has(item.id)?item.id:'';
  if(!id){do{id='fish-'+(++nextId)}while(ids.has(id));}
  ids.add(id);const numeric=Number(id.slice(5));if(Number.isSafeInteger(numeric))nextId=Math.max(nextId,numeric);
  result.push({id,name,platform,active:false});
 }
 return result;
}
function clone(queue){return queue.map(item=>({...item}));}
function createFishingQueueStore({file,write=atomicJson,now=Date.now}={}){
 if(!file)throw new TypeError('A fishing queue data file is required.');
 let queue=[],writeBlocked=false;
 function preserveRecoveryCopy(){
  if(!fs.existsSync(file))return true;
  const stamp=String(now());let target=file+'.recovery-'+stamp,suffix=0;
  while(fs.existsSync(target))target=file+'.recovery-'+stamp+'-'+(++suffix);
  try{fs.copyFileSync(file,target,fs.constants.COPYFILE_EXCL);return true;}catch{return false;}
 }
 function load(){
  try{
   if(!fs.existsSync(file))return [];
   if(fs.statSync(file).size>256*1024)throw Error('Queue file is too large.');
   const saved=JSON.parse(fs.readFileSync(file,'utf8'));
   if(saved?.format!=='cgamer-fishing-queue'||saved.schema!==1||!Array.isArray(saved.queue))throw Error('Unsupported queue format.');
   queue=normalizeQueue(saved.queue);
  }catch{if(fs.existsSync(file))writeBlocked=!preserveRecoveryCopy();queue=[];}
  return clone(queue);
 }
 function save(value){
  queue=normalizeQueue(value);
  if(writeBlocked)return {ok:false,queue:clone(queue)};
  try{write(file,{format:'cgamer-fishing-queue',schema:1,queue:clone(queue)});return {ok:true,queue:clone(queue)};}
  catch{return {ok:false,queue:clone(queue)};}
 }
 function snapshot(){return clone(queue);}
 return Object.freeze({load,save,snapshot});
}
module.exports={createFishingQueueStore,normalizeQueue};