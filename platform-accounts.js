'use strict';
const http=require('node:http'),crypto=require('node:crypto');
const {atomicJson,readJson,preserveCorruptFile}=require('./data-safety');
const PLATFORM_NAMES=Object.freeze({twitch:'Twitch',kick:'Kick',vk:'VK Видео Live',youtube:'YouTube',goodgame:'GoodGame'});
const KICK='https://api.kick.com/public/v1';
const VK='https://api.live.vkvideo.ru/v1';
const WEBHOOK_PORT=17421;
const WEBHOOK_PATH='/kick/events';
function clean(value,max=500){return typeof value==='string'?value.replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,max):'';}
function bearer(token){return typeof token==='string'&&/^[\x21-\x7e]{8,4096}$/.test(token);}
function channelName(value){const name=clean(value,80);return /^[a-z0-9_-]{1,80}$/i.test(name)?name:'';}
function id(value){const n=Number(value);return Number.isSafeInteger(n)&&n>0?n:null;}
function normalChat(platform,row){if(!Object.hasOwn(PLATFORM_NAMES,platform))return null;const username=clean(row?.username,70),text=clean(row?.text,500);if(!username||!text)return null;const parsed=Date.parse(row?.time);return {platform,username,text,channel:clean(row.channel,80),time:Number.isFinite(parsed)?new Date(parsed).toISOString():new Date().toISOString(),messageId:clean(row?.messageId,160),type:clean(row?.type,40)||'chat.message',roles:{moderator:row?.roles?.moderator===true,broadcaster:row?.roles?.broadcaster===true,owner:row?.roles?.owner===true,subscriber:row?.roles?.subscriber===true}};}
function verifyKick(headers,body,key,now=Date.now()){
 const eventId=headers['kick-event-message-id'],timestamp=headers['kick-event-message-timestamp'],sig=headers['kick-event-signature'];
 if(typeof eventId!=='string'||!eventId||eventId.length>100||typeof timestamp!=='string'||typeof sig!=='string'||sig.length>2048||!Number.isFinite(Date.parse(timestamp))||Math.abs(now-Date.parse(timestamp))>5*60*1000)return false;
 try{return crypto.verify('RSA-SHA256',Buffer.concat([Buffer.from(eventId+'.'+timestamp+'.'),body]),key,Buffer.from(sig,'base64'));}catch{return false;}
}
function parseKick(body,target){if(!target||id(body?.broadcaster?.user_id)!==target)return null;return normalChat('kick',{username:body.sender?.username,text:body.content,channel:body.broadcaster?.channel_slug||String(target),roles:{moderator:body.sender?.is_moderator===true,broadcaster:body.sender?.is_broadcaster===true,owner:body.sender?.is_broadcaster===true,subscriber:body.sender?.is_subscriber===true}});}
function videoIdFromOnlineChannels(response,channel){const wanted=channelName(channel).toLowerCase();if(!wanted)return '';for(const item of Array.isArray(response?.data?.channels)?response.data.channels:[]){const owner=item?.channel||item;if(channelName(owner?.nick).toLowerCase()!==wanted)continue;const streams=[item?.stream,...(Array.isArray(item?.streams)?item.streams:[]),owner?.stream].filter(Boolean);for(const stream of streams){const value=String(stream?.video_id||'');if(/^\d{1,30}$/.test(value))return value;}}return '';}
async function findVideoIdInOnlineChannels(axios,token,channel){
 const wanted=channelName(channel).toLowerCase();if(!wanted)return '';
 // The official catalog caps each page at 200. Walk a bounded number of pages
 // so channels outside the first page can still be resolved without an unbounded scan.
 for(let offset=0;offset<2000;offset+=200){
  const response=await axios.get(VK+'/catalog/online_channels?limit=200&offset='+offset,{headers:{Authorization:'Bearer '+token},timeout:10000,maxRedirects:0,maxContentLength:512*1024});
  const page=response?.data?.data?.channels;
  const videoId=videoIdFromOnlineChannels(response?.data,channel);if(videoId)return videoId;
  if(response?.data?.data?.extra?.is_last===true||!Array.isArray(page)||page.length<200)break;
 }
 return '';
}
function publicAccount(account){return {hasToken:!!account?.encrypted,username:clean(account?.username,70),channel:clean(account?.channel,80),targetId:id(account?.targetId),videoId:clean(account?.videoId,30)};}
function createPlatformAccounts({axios,safeStorage,file,onChat=()=>{},onChange=()=>{},onSecret=()=>{},port=WEBHOOK_PORT,now=Date.now}){
 let records={};let writeBlocked=false;let server=null,active=false,busy=false,closed=false,lastSend=-Infinity,listenerStatus='stopped';const seen=new Map();
 function load(){try{const raw=readJson(file,65536);if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid platform account document');for(const [stored,key] of [['kick','kick'],['vk','vk'],['vkBot','vkBot']]){const a=raw[stored];if(a===undefined)continue;if(!a||typeof a!=='object'||Array.isArray(a)||typeof a.encrypted!=='string'||a.encrypted.length>25000)throw Error('Invalid platform account record');records[key]={encrypted:a.encrypted,username:clean(a.username,70),channel:channelName(a.channel),targetId:id(a.targetId),videoId:/^\d{1,30}$/.test(String(a.videoId||''))?String(a.videoId):''};const token=getToken(key);if(token)onSecret(token);}}catch{records={};if(file&&require('node:fs').existsSync(file))writeBlocked=!preserveCorruptFile(file);}}
 function getToken(platform){const key=platform==='vk-bot'?'vkBot':platform;try{return safeStorage.isEncryptionAvailable()&&records[key]?.encrypted?safeStorage.decryptString(Buffer.from(records[key].encrypted,'base64')):'';}catch{return '';}}
 function snapshot(){return {kick:{...publicAccount(records.kick),listenerStatus,listenerPort:server?.address()?.port||null},vk:{...publicAccount(records.vk),botAccount:publicAccount(records.vkBot)}};}
 function changed(){onChange(snapshot());}
 function commit(next){if(writeBlocked)throw Error('Platform account recovery copy could not be preserved.');atomicJson(file,next);records=next;changed();}
 function requestOptions(token){return {headers:{Authorization:'Bearer '+token},timeout:10000,maxRedirects:0,maxContentLength:512*1024};}
 async function connect(platform,input={}){
  if(closed||busy)return {ok:false,message:'Дождитесь завершения операции.'};
  if(!['kick','vk','vk-bot'].includes(platform)||!bearer(input.token)||!safeStorage.isEncryptionAvailable())return {ok:false,message:'Нужен действительный API access token и доступное защищённое хранилище.'};
  const recordKey=platform==='vk-bot'?'vkBot':platform;
  if(platform==='kick'&&server)return {ok:false,message:'Сначала остановите приём сообщений Kick.'};
  busy=true;const token=input.token;onSecret(token);
  try{
   let username='',channel=channelName(input.channel),targetId=null,videoId='';
   if(platform==='kick'){
    const response=await axios.get(KICK+'/users',requestOptions(token));
    const user=response.data?.data?.[0];targetId=id(user?.user_id);username=clean(user?.name||user?.username,70);
    if(!targetId||!username)return {ok:false,message:'Kick не подтвердил аккаунт. Нужен пользовательский токен с user:read.'};
   }else{
    if(!channel)return {ok:false,message:'Укажи имя канала VK Видео Live.'};
    const response=await axios.get(VK+'/token',requestOptions(token));
    const info=response.data?.data;
    if(!info||typeof info.type!=='string'||!Number.isFinite(Number(info.expired_at))||Number(info.expired_at)<=now()/1000)return {ok:false,message:'VK не подтвердил действующий API-токен.'};
    username='API: '+clean(info.type,30);
    try{videoId=await findVideoIdInOnlineChannels(axios,token,channel);}catch{/* Current-user metadata is optional; token validation remains authoritative. */}
   }
   if(closed)return {ok:false,message:'Менеджер завершает работу.'};
   const encrypted=safeStorage.encryptString(token).toString('base64');
   commit({...records,[recordKey]:{encrypted,username,channel,targetId,videoId}});return {ok:true,message:platform==='kick'?'Аккаунт Kick проверен и сохранён.':platform==='vk-bot'?'Токен аккаунта-бота VK Видео Live проверен и сохранён отдельно.':'Токен владельца канала VK Видео Live проверен и сохранён.'};
  }catch(e){return {ok:false,message:[401,403].includes(e.response?.status)?'Сервис отклонил токен или разрешения.':'Не удалось проверить API: сеть или сервис недоступны.'};}
  finally{busy=false;}
 }
 function stop(){active=false;listenerStatus='stopped';seen.clear();if(server){const current=server;server=null;if(current.listening){current.close();current.closeAllConnections?.();}}changed();return {ok:true,message:'Приём Kick остановлен.'};}
 function logout(platform){
  if(busy)return {ok:false,message:'Дождитесь завершения операции.'};
  if(!['kick','vk','vk-bot'].includes(platform))return {ok:false,message:'Неизвестная платформа.'};
  const recordKey=platform==='vk-bot'?'vkBot':platform;
  if(platform==='kick')stop();
  try{const next={...records};delete next[recordKey];commit(next);return {ok:true,message:'Локальная авторизация удалена. Токен на стороне сервиса при необходимости отзывается отдельно.'};}
  catch{return {ok:false,message:'Не удалось удалить локальную авторизацию. Проверьте доступ к диску.'};}
 }
 let key=null,keyAt=0,keyPromise=null;
 async function getKey(){
  if(key&&now()-keyAt<60*60*1000)return key;
  if(!keyPromise)keyPromise=axios.get(KICK+'/public-key',{timeout:5000,maxRedirects:0,maxContentLength:65536}).then(({data})=>{
   const pem=data?.data?.public_key||data?.public_key;if(typeof pem!=='string')throw Error('key');
   key=crypto.createPublicKey(pem);if(key.asymmetricKeyType!=='rsa')throw Error('key');keyAt=now();return key;
  }).finally(()=>{keyPromise=null;});
  return keyPromise;
 }
 async function receive(req,res){
  const currentServer=server;
  const respond=code=>{if(!res.destroyed&&!res.writableEnded){res.writeHead(code);res.end();}};
  if(!active||req.method!=='POST'||req.url!==WEBHOOK_PATH){respond(404);req.resume();return;}
  if(req.headers['kick-event-type']!=='chat.message.sent'||req.headers['kick-event-version']!=='1'){respond(204);req.resume();return;}
  const chunks=[];let size=0;
  try{
   for await(const chunk of req){size+=chunk.length;if(size>65536){respond(413);return;}chunks.push(chunk);}
   const body=Buffer.concat(chunks),publicKey=await getKey();
   if(!active||currentServer!==server){respond(503);return;}
   if(!verifyKick(req.headers,body,publicKey,now())){respond(401);return;}
   const eventId=req.headers['kick-event-message-id'];
   if(seen.has(eventId)){respond(204);return;}
   const entry=parseKick(JSON.parse(body.toString('utf8')),records.kick?.targetId);
   seen.set(eventId,now());while(seen.size>2000)seen.delete(seen.keys().next().value);
   if(entry){onChat(entry);if(listenerStatus!=='receiving'){listenerStatus='receiving';changed();}}
   respond(204);
  }catch{respond(503);}
 }
 async function start(){
  if(closed||busy||!getToken('kick')||!records.kick?.targetId)return {ok:false,message:'Сначала подключи аккаунт Kick.'};
  if(server)return {ok:true,message:'Приём уже запущен.'};
  const s=http.createServer({requestTimeout:10000,headersTimeout:5000,maxHeaderSize:8192},(req,res)=>{void receive(req,res);});
  server=s;s.maxConnections=16;
  try{await new Promise((resolve,reject)=>{s.once('error',reject);s.listen(port,'127.0.0.1',resolve);});if(server!==s||closed){s.close();return {ok:false,message:'Запуск отменён.'};}
   active=true;listenerStatus='waiting';changed();return {ok:true,message:'Локальный приём запущен. Настрой публичный HTTPS webhook и подписку на событие чата.'};
  }catch{if(server===s)server=null;active=false;listenerStatus='stopped';changed();return {ok:false,message:'Не удалось открыть локальный порт Kick.'};}
 }
 async function subscribe(){
  if(closed||busy||!active||!getToken('kick'))return {ok:false,message:'Сначала запусти приём Kick и настрой HTTPS webhook.'};
  busy=true;
  try{
   const response=await axios.post(KICK+'/events/subscriptions',{broadcaster_user_id:records.kick.targetId,events:[{name:'chat.message.sent',version:1}],method:'webhook'},requestOptions(getToken('kick')));
   const result=response.data?.data;
   return Array.isArray(result)&&result.some(x=>x?.subscription_id)?{ok:true,message:'Подписка создана. Ожидаем сообщения.'}:{ok:false,message:'Kick не подтвердил новую подписку. Проверь существующие подписки приложения.'};
  }catch{return {ok:false,message:'Подписка не создана. Проверь events:subscribe, настройку webhook и существующие подписки.'};}
  finally{busy=false;}
 }
 async function send(text){
  if(closed||busy||!getToken('kick'))return {ok:false,message:'Сначала подключи аккаунт Kick.'};
  const content=clean(text,500);
  if(!content||/^[!/]/.test(content))return {ok:false,message:'Введите обычное сообщение (не команду).'};
  if(now()-lastSend<2000)return {ok:false,message:'Подожди 2 секунды между сообщениями.'};
  busy=true;lastSend=now();
  try{const result=await axios.post(KICK+'/chat',{type:'user',broadcaster_user_id:records.kick.targetId,content},requestOptions(getToken('kick')));
   return result.data?.data?.is_sent===true?{ok:true,message:'Сообщение отправлено в Kick.'}:{ok:false,message:'Kick не подтвердил отправку.'};}
  catch{return {ok:false,message:'Не удалось отправить: проверь разрешение chat:write и токен.'};}
  finally{busy=false;}
 }
 function shutdown(){closed=true;stop();}
 load();return {snapshot,connect,logout,start,stop,send,subscribe,shutdown};
}
module.exports={createPlatformAccounts,verifyKick,parseKick,normalChat,videoIdFromOnlineChannels,findVideoIdInOnlineChannels,WEBHOOK_PORT,WEBHOOK_PATH,channelName};
