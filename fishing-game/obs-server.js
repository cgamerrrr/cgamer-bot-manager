'use strict';
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const VERSION=require('../package.json').version;
const FILES=Object.freeze({
 '/overlay':['obs.html','text/html; charset=utf-8'],
 '/overlay/':['obs.html','text/html; charset=utf-8'],
 '/assets/overlay.css':['overlay.css','text/css; charset=utf-8'],
 '/assets/scene-3d.js':['scene-3d.js','text/javascript; charset=utf-8'],
 '/assets/scene-art.js':['scene-art.js','text/javascript; charset=utf-8'],
 '/assets/obs-display.js':['obs-display.js','text/javascript; charset=utf-8']
 ,'/assets/catch-card.js':['catch-card.js','text/javascript; charset=utf-8']
 ,'/assets/widget-layout.js':['widget-layout.js','text/javascript; charset=utf-8']
});
function createObsServer({directory,port=17843,onClient=()=>{},revision=VERSION,clock=Date.now,setTimer=setTimeout,clearTimer=clearTimeout}={}){
 const clients=new Set();
 const pendingCatches=[];let catchTimer=null;
 let state={revision,scene:{active:false,count:0,phase:'waiting',weather:'sunny',queue:[]},sceneUntil:0,top:[],topTitle:'ТОП РЫБАКОВ',topUntil:0,catch:null,catchUntil:0,catchCount:0};
 let status={ready:false,url:'http://127.0.0.1:'+port+'/overlay',message:'Запуск'};
 function send(res,event,value){res.write('event: '+event+'\ndata: '+JSON.stringify(value)+'\n\n');}
 function broadcast(event,value){for(const res of clients){try{send(res,event,value);}catch{clients.delete(res);}}}
 const server=http.createServer((req,res)=>{
  const route=String(req.url||'').split('?')[0];
  if(req.method!=='GET'){res.writeHead(405);res.end();return;}
  if(route==='/overlay/events'){
   const requested=new URL(req.url,'http://localhost').searchParams.get('v');
   res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache','Connection':'keep-alive'});
   if(requested&&requested!==revision){send(res,'reload',{revision});res.end();return;}
   send(res,'snapshot',state);clients.add(res);req.on('close',()=>clients.delete(res));onClient();return;
  }
  const file=FILES[route];
  if(!file){res.writeHead(404);res.end();return;}
  fs.readFile(path.join(directory,file[0]),(err,data)=>{
   if(err){res.writeHead(503);res.end('Overlay unavailable');return;}
   if(file[0]==='obs.html')data=Buffer.from(data.toString('utf8').replace(/(\/assets\/[\w.-]+)/g,'$1?v='+encodeURIComponent(revision)));
   res.writeHead(200,{'Content-Type':file[1],'Cache-Control':'no-store'});res.end(data);
  });
 });
 server.on('error',()=>{status={...status,ready:false,message:'Не удалось запустить OBS-источник. Проверь, свободен ли порт '+port+'.'};});
 function start(){server.listen(port,'127.0.0.1',()=>{const actual=server.address().port;status={ready:true,url:'http://127.0.0.1:'+actual+'/overlay?v='+encodeURIComponent(revision),message:'Готово'};});server.unref();}
 function scene(value={}){
  const phase=['waiting','casting','bite'].includes(value.phase)?value.phase:'waiting';
  const weather=['sunny','cloudy','rain','night'].includes(value.weather)?value.weather:'sunny';
  const count=Math.max(0,Math.min(500,Math.floor(Number(value.count)||0)));
  const wasActive=state.scene.active||state.scene.count>0;
  const queue=(Array.isArray(value.queue)?value.queue:[]).slice(0,4).map(p=>({name:String(p.name||'Рыбак').slice(0,24),platform:String(p.platform||'twitch').slice(0,12)}));
  state.scene={active:value.active===true,count,phase,weather,queue};
  state.sceneUntil=state.scene.active||count>0?0:wasActive?Date.now()+8000:state.sceneUntil;
  broadcast('scene',{...state.scene,until:state.sceneUntil});
 }
 function top(rows,{title='ТОП РЫБАКОВ',duration=12000}={}){
  state.top=(Array.isArray(rows)?rows:[]).slice(0,5).map(p=>({username:String(p.username||'Рыбак').slice(0,24),platform:String(p.platform||'').slice(0,12),points:Number(p.points)||0,catches:Number(p.catches)||0}));
  state.topTitle=String(title).slice(0,60);
  state.topUntil=Date.now()+Math.max(1000,Math.min(60000,duration));broadcast('top',{rows:state.top,title:state.topTitle,until:state.topUntil});
 }
 function showNextCatch(){
  catchTimer=null;
  if(!pendingCatches.length)return;
  state.catch=pendingCatches.shift();state.catchUntil=clock()+6500;
  broadcast('catch',{value:state.catch,until:state.catchUntil,count:state.catchCount});
  catchTimer=setTimer(showNextCatch,6500);catchTimer?.unref?.();
 }
 function caught(value={}){
  const card={username:String(value.username||'Рыбак').slice(0,24),displayName:String(value.displayName||value.fishName||'Рыба').slice(0,32),emoji:String(value.emoji||'🐟').slice(0,16),platform:String(value.platform||'twitch').slice(0,12),rarity:String(value.rarity||'').slice(0,16),points:Number(value.points)||0,...(typeof value.image==='string'&&/^data:image\/(png|jpeg|webp);base64,/.test(value.image)?{image:value.image}:{})};
  state.catchCount++;pendingCatches.push(card);
  if(pendingCatches.length>12)pendingCatches.shift();
  if(catchTimer===null)showNextCatch();
  else broadcast('count',{count:state.catchCount});
 }
 function clearCatches(){if(catchTimer!==null)clearTimer(catchTimer);catchTimer=null;pendingCatches.length=0;state.catchCount=0;state.catch=null;state.catchUntil=0;}
 function reset(){state.scene={active:false,count:0,phase:'waiting',weather:'sunny',queue:[]};state.sceneUntil=clock();clearCatches();broadcast('scene',{...state.scene,until:state.sceneUntil});broadcast('catch',{value:null,until:0,count:0});}
 function alert(type,data={}){
  if(!['twitch.follow','twitch.subscription','twitch.resubscription','twitch.cheer','twitch.raid'].includes(type))return;
  broadcast('stream-alert',{type,username:String(data.username||'Зритель').slice(0,50),bits:Math.max(0,Number(data.bits)||0),viewers:Math.max(0,Number(data.viewers)||0)});
 }
 function close(){clearCatches();for(const res of clients)res.end();clients.clear();server.close();}
 return {start,close,scene,top,caught,alert,reset,hasClients:()=>clients.size>0,status:()=>({...status})};
}
module.exports={createObsServer};
