'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
function createStudioOverlay({directory,mediaDirectory,onDonation=()=>{}}){
 const clients=new Set(),seen=new Set();let url='',latestStats=null,donationKey='';
 const files={'/overlay':['studio-overlay.html','text/html; charset=utf-8'],'/style.css':['studio-overlay.css','text/css; charset=utf-8'],'/client.js':['studio-overlay-client.js','text/javascript; charset=utf-8']};
 const mediaTypes={'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.webp':'image/webp','.mp3':'audio/mpeg','.wav':'audio/wav','.ogg':'audio/ogg'};
 function mediaFile(kind){if(!['image','sound'].includes(kind))return null;
  for(const ext of Object.keys(mediaTypes)){const f=path.join(mediaDirectory,kind+ext);if(fs.existsSync(f))return {file:f,type:mediaTypes[ext]};}return null;}
 const server=http.createServer((req,res)=>{
  const route=String(req.url||'').split('?')[0];
  if(route==='/donation'&&req.method==='POST'){
   const crypto=require('node:crypto'),given=String(req.headers.authorization||'').replace(/^Bearer /,'');
   const a=Buffer.from(given),b=Buffer.from(donationKey);
   if(!b.length||a.length!==b.length||!crypto.timingSafeEqual(a,b)){res.writeHead(401);res.end();return;}
   let body='',size=0,failed=false;
   req.on('data',chunk=>{size+=chunk.length;if(size>4096){failed=true;req.destroy();}else body+=chunk.toString('utf8');});
   req.on('end',()=>{if(failed)return;try{
    const p=JSON.parse(body),id=String(p.id||'').slice(0,100);
    if(id&&seen.has(id)){res.writeHead(200);res.end('duplicate');return;}
    const name=String(p.username||p.name||'Зритель').replace(/[<>\x00-\x1f]/g,' ').slice(0,25);
    const amount=String(p.amount??'').replace(/[<>\x00-\x1f]/g,' ').slice(0,25);
    const currency=String(p.currency||'').replace(/[^A-Za-zА-Яа-я₽$€]/g,'').slice(0,8);
    if(!amount){res.writeHead(400);res.end();return;}
    if(id){seen.add(id);if(seen.size>1000)seen.delete(seen.values().next().value);}
    onDonation({username:name,detail:amount+' '+currency});res.writeHead(200);res.end('ok');
   }catch{res.writeHead(400);res.end();}});return;
  }
  if(req.method!=='GET'){res.writeHead(405);res.end();return;}
  if(route==='/events'){
   res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});
   res.write(': connected\n\n');if(latestStats)res.write('data: '+JSON.stringify(latestStats)+'\n\n');clients.add(res);req.on('close',()=>clients.delete(res));return;
  }
  const media=route==='/media/image'?mediaFile('image'):route==='/media/sound'?mediaFile('sound'):null;
  const spec=files[route];const file=media?.file||(spec?path.join(directory,spec[0]):null);
  if(!file||!fs.existsSync(file)){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'Content-Type':media?.type||spec[1],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  fs.createReadStream(file).pipe(res);
 });
 let fallback=false;
 server.on('error',()=>{if(!fallback){fallback=true;server.listen(0,'127.0.0.1');}});
 server.on('listening',()=>{url='http://127.0.0.1:'+server.address().port+'/overlay';});
 server.listen(17844,'127.0.0.1');
 function broadcast(event,config){if(event.type==='studio.stats')latestStats={event,config};const data=JSON.stringify({event,config});for(const res of clients){try{res.write('data: '+data+'\n\n');}catch{clients.delete(res);}}}
 function setMedia(kind,source){
  if(!['image','sound'].includes(kind))throw Error('Неизвестный тип файла.');
  const ext=path.extname(source).toLowerCase();
  if(!mediaTypes[ext]||(kind==='image')!==mediaTypes[ext].startsWith('image/'))throw Error('Неподдерживаемый формат.');
  const stat=fs.statSync(source);if(!stat.isFile()||stat.size>5*1024*1024)throw Error('Файл должен быть не больше 5 МБ.');
  fs.mkdirSync(mediaDirectory,{recursive:true});
  const dest=path.join(mediaDirectory,kind+ext);fs.copyFileSync(source,dest);
  for(const other of Object.keys(mediaTypes))if(other!==ext&&fs.existsSync(path.join(mediaDirectory,kind+other)))fs.unlinkSync(path.join(mediaDirectory,kind+other));
 }
 return {url:()=>url,broadcast,setMedia,setDonationKey:key=>{donationKey=String(key||'');},close(){for(const res of clients)res.end();clients.clear();server.close();}};
}
module.exports={createStudioOverlay};
