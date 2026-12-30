'use strict';

const ENDPOINT='wss://chat-1.goodgame.ru/chat2/';
const MAX_TEXT=500;
function normalizeGoodGameMessage(data,channelId){
 if(!data||String(data.channel_id)!==String(channelId))return null;
 const username=typeof data.user_name==='string'?data.user_name.replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,70):'';
 const text=typeof data.text==='string'?data.text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g,' ').trim().slice(0,MAX_TEXT):'';
 if(!username||!text)return null;
 const stamp=Number(data.timestamp);
 const timestampDate=Number.isFinite(stamp)&&stamp>0?new Date(stamp*1000):null;
 const time=timestampDate&&Number.isFinite(timestampDate.getTime())?timestampDate.toISOString():new Date().toISOString();
 return {platform:'goodgame',username,text,channel:String(channelId),time};
}
function normalizeChannelId(value){
 const raw=String(value??'').trim();
 return /^[1-9]\d{0,11}$/.test(raw)?raw:'';
}
function createGoodGameChat({WebSocketImpl=globalThis.WebSocket,resolveChannelId=null,onChat=()=>{},onChange=()=>{},now=Date.now,setIntervalFn=setInterval,clearIntervalFn=clearInterval,setTimeoutFn=setTimeout,clearTimeoutFn=clearTimeout}={}){
 let socket=null,channelId='',status='stopped',heartbeat=null,reconnect=null,connectTimeout=null,joinTimeout=null,attempt=0,closed=false,manualStop=true,lastError='',startGeneration=0,authUserId='0',authToken='',authenticated=false;
 function snapshot(){return {status,channelId,lastError,authenticated};}
 function changed(){onChange(snapshot());}
 function send(type,data={}){const current=socket;if(current?.readyState!==1)return false;try{current.send(JSON.stringify({type,data}));return true;}catch{failSocket(current,'Не удалось отправить данные в чат GoodGame.');return false;}}
 function clearConnectTimeout(){if(connectTimeout!==null)clearTimeoutFn(connectTimeout);connectTimeout=null;}
 function clearJoinTimeout(){if(joinTimeout!==null)clearTimeoutFn(joinTimeout);joinTimeout=null;}
 function cleanupTimers(){if(heartbeat)clearIntervalFn(heartbeat);if(reconnect)clearTimeoutFn(reconnect);clearConnectTimeout();clearJoinTimeout();heartbeat=null;reconnect=null;}
 function stop(){
  manualStop=true;startGeneration++;cleanupTimers();const current=socket;socket=null;status='stopped';lastError='';authUserId='0';authToken='';authenticated=false;
  if(current){try{current.close(1000,'client stop');}catch{}}
  changed();return {ok:true,message:'Чат GoodGame остановлен.'};
 }
 function failSocket(ws,message,{reconnect=true}={}){
  if(socket!==ws||manualStop||closed)return;
  socket=null;
  if(heartbeat)clearIntervalFn(heartbeat);heartbeat=null;clearConnectTimeout();clearJoinTimeout();
  lastError=message;status='error';authenticated=false;
  if(!reconnect)manualStop=true;
  changed();
  try{ws.close(1011,'connection error');}catch{}
  if(reconnect)scheduleReconnect();
 }
 function scheduleReconnect(){
  if(manualStop||closed||reconnect)return;
  status='reconnecting';changed();
  const delay=Math.min(30000,1000*2**Math.min(attempt++,5));
  reconnect=setTimeoutFn(()=>{reconnect=null;connectSocket();},delay);
 }
 function joinChannel(ws){
  if(socket!==ws||manualStop)return false;
  status='joining';
  const sent=send('join',{channel_id:channelId,hidden:0,mobile:false,reload:false});
  if(!sent)return false;
  clearJoinTimeout();
  joinTimeout=setTimeoutFn(()=>{joinTimeout=null;if(socket===ws&&status==='joining')failSocket(ws,'Сервер GoodGame не подтвердил вход в чат.');},15000);
  changed();return true;
 }
 function connectSocket(){
  if(manualStop||closed)return;
  if(typeof WebSocketImpl!=='function'){status='error';lastError='В этой версии Electron недоступен WebSocket.';changed();return;}
  status='connecting';changed();
  let ws;
  try{ws=new WebSocketImpl(ENDPOINT);socket=ws;}catch{status='error';lastError='Не удалось создать WebSocket-соединение GoodGame.';changed();scheduleReconnect();return;}
  connectTimeout=setTimeoutFn(()=>{connectTimeout=null;if(socket===ws&&status==='connecting')failSocket(ws,'Время ожидания соединения GoodGame истекло.');},15000);
  ws.addEventListener('open',()=>{
   if(socket!==ws||manualStop)return;
   clearConnectTimeout();
   status='authenticating';lastError='';authenticated=false;
   const authData={user_id:authUserId==='0'?0:authUserId};if(authToken)authData.token=authToken;
   send('auth',authData);
   if(socket!==ws)return;
   if(authUserId==='0')joinChannel(ws);
   else { clearJoinTimeout(); joinTimeout=setTimeoutFn(()=>{joinTimeout=null;if(socket===ws&&status==='authenticating')failSocket(ws,'GoodGame не подтвердил OAuth-авторизацию. Проверь токен и повтори вход.',{reconnect:false});},15000); }
   heartbeat=setIntervalFn(()=>{send('ping',{});},25000);
   changed();
  });
  ws.addEventListener('message',event=>{
   if(socket!==ws||manualStop)return;
   let frame;try{frame=JSON.parse(String(event.data));}catch{return;}
   if(!frame||typeof frame.type!=='string'||!frame.data||typeof frame.data!=='object')return;
   if(frame.type==='ping'){send('pong',{});return;}
   if(frame.type==='success_auth'){
    if(authUserId==='0'||status!=='authenticating')return;
    if(String(frame.data.user_id)!==authUserId){failSocket(ws,'GoodGame подтвердил другой аккаунт. Повтори авторизацию.',{reconnect:false});return;}
    authenticated=authUserId!=='0';
    if(!joinChannel(ws))return;
    return;
   }
   if(frame.type==='success_join'&&String(frame.data.channel_id)===channelId){
    if(status!=='joining')return;
    if(authUserId!=='0'&&!authenticated){failSocket(ws,'GoodGame подтвердил вход в канал до завершения OAuth-авторизации.',{reconnect:false});return;}
    clearJoinTimeout();attempt=0;status='receiving';lastError='';changed();return;
   }
   if(frame.type==='error'){failSocket(ws,authUserId!=='0'?'GoodGame отклонил авторизацию или вход в канал. Проверь токен и права.':'Сервер GoodGame сообщил об ошибке подключения.',{reconnect:authUserId==='0'});return;}
   if(frame.type==='message'){
    const entry=normalizeGoodGameMessage(frame.data,channelId);
    if(entry)onChat(entry);
   }
  });
  ws.addEventListener('error',()=>{failSocket(ws,'Ошибка соединения с сервером GoodGame.');});
  ws.addEventListener('close',()=>{
   if(socket!==ws)return;
   socket=null;if(heartbeat)clearIntervalFn(heartbeat);heartbeat=null;clearConnectTimeout();clearJoinTimeout();
   authenticated=false;
   if(!manualStop){scheduleReconnect();}else{status='stopped';changed();}
  });
 }
 function startResolved(next,auth={userId:'0',token:''}){
  if(channelId===next&&authUserId===auth.userId&&authToken===auth.token&&!manualStop&&['connecting','authenticating','joining','receiving','reconnecting'].includes(status))return {ok:true,message:'Подключение GoodGame уже выполняется.'};
  stop();channelId=next;authUserId=auth.userId;authToken=auth.token;manualStop=false;attempt=0;connectSocket();
  return {ok:true,message:authUserId==='0'?'Подключение к публичному чату GoodGame запущено (только чтение).':'Подключение авторизованного чата GoodGame запущено.'};
 }
 function start(input){
  if(closed)return {ok:false,message:'Менеджер завершает работу.'};
  if(!WebSocketImpl)return {ok:false,message:'В этой версии Electron недоступен WebSocket.'};
  const next=normalizeChannelId(input?.channelId);
  const auth=input?.auth&&typeof input.auth==='object'?input.auth:{};
  const requestedUserId=String(auth.userId??'0').trim();
  const requestedToken=typeof auth.token==='string'?auth.token.trim():'';
  if(!/^(?:0|[1-9]\d{0,11})$/.test(requestedUserId)||requestedToken.length>4096||(requestedUserId==='0'&&requestedToken)||(requestedUserId!=='0'&&requestedToken.length<8))return {ok:false,message:'Некорректные данные авторизации GoodGame.'};
  const authConfig={userId:requestedUserId,token:requestedToken};
  if(next)return startResolved(next,authConfig);
  const handle=typeof input?.handle==='string'?input.handle.trim().replace(/^@/,'').slice(0,120):'';
  if(!handle||typeof resolveChannelId!=='function')return {ok:false,message:'Не удалось определить ID чата GoodGame по ссылке канала.'};
  if(!(/^[\p{L}\p{N}._-]{1,120}$/u.test(handle)||/^user:[1-9]\d{0,11}$/.test(handle)))return {ok:false,message:'Некорректное имя канала GoodGame.'};
  if(channelId&&!manualStop&&['connecting','joining','receiving','reconnecting'].includes(status))return {ok:true,message:'Подключение GoodGame уже выполняется.'};
  stop();authUserId=authConfig.userId;authToken=authConfig.token;manualStop=false;status='resolving';lastError='';const generation=++startGeneration;changed();
  return Promise.resolve().then(()=>resolveChannelId(handle)).then(value=>{
   if(closed||manualStop||generation!==startGeneration)return {ok:false,message:'Подключение GoodGame отменено.'};
   const resolved=normalizeChannelId(value);
   if(!resolved){status='error';lastError='GoodGame не вернул ID чата для этого канала. Проверь ссылку и доступность канала.';changed();manualStop=true;return {ok:false,message:lastError};}
   channelId=resolved;attempt=0;connectSocket();
   return {ok:true,message:authUserId==='0'?'Канал GoodGame найден. Подключение к публичному чату запущено (только чтение).':'Канал GoodGame найден. Подключение авторизованного чата GoodGame запущено.'};
  }).catch(()=>{
   if(generation!==startGeneration)return {ok:false,message:'Подключение GoodGame отменено.'};
   status='error';lastError='Не удалось определить ID канала через API GoodGame. Попробуй позже.';changed();manualStop=true;
   return {ok:false,message:lastError};
  });
 }
 function shutdown(){closed=true;stop();}
 function sendMessage(text){
  const message=typeof text==='string'?text.replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,MAX_TEXT):'';
  if(!message)return {ok:false,message:'Введите текст сообщения.'};
  if(status!=='receiving'||!socket)return {ok:false,message:'Сначала подключи чат GoodGame.'};
  if(!authenticated)return {ok:false,message:'Отправка недоступна в гостевом режиме GoodGame.'};
  const ok=send('send_message',{channel_id:channelId,text:message,color:'',icon:'none',role:'',mobile:0});
  return ok?{ok:true,message:'Сообщение отправлено в GoodGame.'}:{ok:false,message:'Не удалось отправить сообщение в GoodGame.'};
 }
 return {start,stop,shutdown,snapshot,send:sendMessage};
}
module.exports={createGoodGameChat,normalizeGoodGameMessage,normalizeChannelId,ENDPOINT};
