'use strict';
const WebSocket=require('ws');
const crypto=require('node:crypto');
const hash=s=>crypto.createHash('sha256').update(s).digest('base64');
function authentication(password,salt,challenge){return hash(hash(String(password)+salt)+challenge);}

function createObsControl({Socket=WebSocket,onStatus=()=>{}}={}){
 let socket=null,ready=false,sequence=0,connection=null;
 const pending=new Map();
 function rejectAll(){for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('Соединение с OBS закрыто.'));}pending.clear();}
 function disconnect(){
  const old=socket;socket=null;ready=false;
  if(connection){clearTimeout(connection.timer);connection.reject(Error('Подключение отменено.'));connection=null;}
  rejectAll();try{old?.close();}catch{}onStatus(false);
 }
 function connect({port=4455,password=''}={}){
  disconnect();
  const n=Number(port);if(!Number.isInteger(n)||n<1||n>65535)return Promise.reject(Error('Некорректный порт.'));
  return new Promise((resolve,reject)=>{
   const ws=new Socket('ws://127.0.0.1:'+n);socket=ws;
   const fail=()=>{if(socket!==ws)return;socket=null;ready=false;rejectAll();
    if(connection){clearTimeout(connection.timer);connection.reject(Error('Не удалось подключиться к OBS. Проверь порт и пароль.'));connection=null;}
    onStatus(false);try{ws.close();}catch{}
   };
   connection={reject,timer:setTimeout(fail,8000)};
   ws.on('message',raw=>{
    if(socket!==ws)return;
    let m;try{m=JSON.parse(String(raw));}catch{return;}
    if(m.op===0){
     const a=m.d?.authentication;
     ws.send(JSON.stringify({op:1,d:{rpcVersion:1,eventSubscriptions:0,...(a?{authentication:authentication(password,a.salt,a.challenge)}:{})}}));
    }else if(m.op===2){
     ready=true;if(connection){clearTimeout(connection.timer);connection=null;}onStatus(true);resolve(true);
    }else if(m.op===7){
     const p=pending.get(m.d?.requestId);if(!p)return;
     pending.delete(m.d.requestId);clearTimeout(p.timer);
     if(m.d.requestStatus?.result)p.resolve(m.d.responseData||{});
     else p.reject(Error(m.d.requestStatus?.comment||'OBS отклонил запрос.'));
    }
   });
   ws.on('error',fail);ws.on('close',fail);
  });
 }
 function request(type,data={}){
  if(!ready||!socket)return Promise.reject(Error('Сначала подключи OBS.'));
  const id=String(++sequence);
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{pending.delete(id);reject(Error('OBS не ответил вовремя.'));},7000);
   pending.set(id,{resolve,reject,timer});
   try{socket.send(JSON.stringify({op:6,d:{requestType:type,requestId:id,requestData:data}}));}
   catch{clearTimeout(timer);pending.delete(id);reject(Error('Ошибка отправки в OBS.'));}
  });
 }
 async function snapshot(){const [scenes,inputs]=await Promise.all([request('GetSceneList'),request('GetInputList')]);return {current:scenes.currentProgramSceneName,scenes:scenes.scenes||[],inputs:inputs.inputs||[]};}
 async function action(input={}){
  const name=v=>typeof v==='string'&&v.length>0&&v.length<=200?v:null;
  if(input.type==='scene'&&name(input.name))return request('SetCurrentProgramScene',{sceneName:input.name});
  if(input.type==='mute'&&name(input.name)&&typeof input.muted==='boolean')return request('SetInputMute',{inputName:input.name,inputMuted:input.muted});
  if(input.type==='items'&&name(input.scene))return request('GetSceneItemList',{sceneName:input.scene});
  if(input.type==='visibility'&&name(input.scene)&&Number.isInteger(input.id)&&typeof input.enabled==='boolean')
   return request('SetSceneItemEnabled',{sceneName:input.scene,sceneItemId:input.id,sceneItemEnabled:input.enabled});
  throw Error('Неизвестное действие OBS.');
 }
 async function createThemeScene(theme,url){
  if(!['neon','minimal','space','fishing'].includes(theme)||!/^http:\/\/127\.0\.0\.1:\d+\/overlay$/.test(url))throw Error('Некорректная тема.');
  const list=await request('GetSceneList'),base='CGamer '+theme;
  let scene=base,n=2;while((list.scenes||[]).some(s=>s.sceneName===scene))scene=base+' '+n++;
  await request('CreateScene',{sceneName:scene});
  await request('CreateInput',{sceneName:scene,inputName:scene+' оформление',inputKind:'browser_source',
   inputSettings:{url:url+'?theme='+theme+'&widgets=1&background=1',width:1920,height:1080,reroute_audio:true},sceneItemEnabled:true});
  return {scene};
 }
 return {connect,disconnect,snapshot,action,createThemeScene,streamStatus:()=>request('GetStreamStatus'),isReady:()=>ready};
}
module.exports={authentication,createObsControl};
