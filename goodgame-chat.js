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
function createGoodGameChat({WebSocketImpl=globalThis.WebSocket,onChat=()=>{},onChange=()=>{},now=Date.now,setIntervalFn=setInterval,clearIntervalFn=clearInterval,setTimeoutFn=setTimeout,clearTimeoutFn=clearTimeout}={}){
 let socket=null,channelId='',status='stopped',heartbeat=null,reconnect=null,connectTimeout=null,joinTimeout=null,attempt=0,closed=false,manualStop=true,lastError='';
 function snapshot(){return {status,channelId,lastError};}
 function changed(){onChange(snapshot());}
 function send(type,data={}){const current=socket;if(current?.readyState!==1)return false;try{current.send(JSON.stringify({type,data}));return true;}catch{failSocket(current,'Не удалось отправить данные в чат GoodGame.');return false;}}
 function clearConnectTimeout(){if(connectTimeout!==null)clearTimeoutFn(connectTimeout);connectTimeout=null;}
 function clearJoinTimeout(){if(joinTimeout!==null)clearTimeoutFn(joinTimeout);joinTimeout=null;}
 function cleanupTimers(){if(heartbeat)clearIntervalFn(heartbeat);if(reconnect)clearTimeoutFn(reconnect);clearConnectTimeout();clearJoinTimeout();heartbeat=null;reconnect=null;}
 function stop(){
  manualStop=true;cleanupTimers();const current=socket;socket=null;status='stopped';lastError='';
  if(current){try{current.close(1000,'client stop');}catch{}}
  changed();return {ok:true,message:'Чат GoodGame остановлен.'};
 }
 function failSocket(ws,message){
  if(socket!==ws||manualStop||closed)return;
  socket=null;
  if(heartbeat)clearIntervalFn(heartbeat);heartbeat=null;clearConnectTimeout();clearJoinTimeout();
  lastError=message;status='error';changed();
  try{ws.close(1011,'connection error');}catch{}
  scheduleReconnect();
 }
 function scheduleReconnect(){
  if(manualStop||closed||reconnect)return;
  status='reconnecting';changed();
  const delay=Math.min(30000,1000*2**Math.min(attempt++,5));
  reconnect=setTimeoutFn(()=>{reconnect=null;connectSocket();},delay);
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
   status='joining';lastError='';
   send('auth',{user_id:0});
   if(socket!==ws)return;
   send('join',{channel_id:channelId,hidden:0,mobile:false,reload:false});
   if(socket!==ws)return;
   heartbeat=setIntervalFn(()=>{send('ping',{});},25000);
   clearJoinTimeout();
   joinTimeout=setTimeoutFn(()=>{joinTimeout=null;if(socket===ws&&status==='joining')failSocket(ws,'Сервер GoodGame не подтвердил вход в чат.');},15000);
   changed();
  });
  ws.addEventListener('message',event=>{
   if(socket!==ws||manualStop)return;
   let frame;try{frame=JSON.parse(String(event.data));}catch{return;}
   if(!frame||typeof frame.type!=='string'||!frame.data||typeof frame.data!=='object')return;
   if(frame.type==='ping'){send('pong',{});return;}
   if(frame.type==='success_join'&&String(frame.data.channel_id)===channelId){clearJoinTimeout();attempt=0;status='receiving';lastError='';changed();return;}
   if(frame.type==='error'){failSocket(ws,'Сервер GoodGame сообщил об ошибке подключения.');return;}
   if(frame.type==='message'){
    const entry=normalizeGoodGameMessage(frame.data,channelId);
    if(entry)onChat(entry);
   }
  });
  ws.addEventListener('error',()=>{failSocket(ws,'Ошибка соединения с сервером GoodGame.');});
  ws.addEventListener('close',()=>{
   if(socket!==ws)return;
   socket=null;if(heartbeat)clearIntervalFn(heartbeat);heartbeat=null;clearConnectTimeout();clearJoinTimeout();
   if(!manualStop){scheduleReconnect();}else{status='stopped';changed();}
  });
 }
 function start(input){
  const next=normalizeChannelId(input?.channelId);
  if(closed)return {ok:false,message:'Менеджер завершает работу.'};
  if(!next)return {ok:false,message:'Укажи числовой ID чата GoodGame (из ссылки /chat/ID).'};
  if(!WebSocketImpl)return {ok:false,message:'Текущая версия Electron не поддерживает WebSocket.'};
  if(channelId===next&&!manualStop&&['connecting','joining','receiving','reconnecting'].includes(status))return {ok:true,message:'Подключение GoodGame уже выполняется.'};
  stop();channelId=next;manualStop=false;attempt=0;connectSocket();
  return {ok:true,message:'Подключение к публичному чату GoodGame запущено. Гостевой режим доступен только для чтения.'};
 }
 function shutdown(){closed=true;stop();}
 return {start,stop,shutdown,snapshot};
}
module.exports={createGoodGameChat,normalizeGoodGameMessage,normalizeChannelId,ENDPOINT};
