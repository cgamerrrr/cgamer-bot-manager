'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {createObsServer}=require('../fishing-game/obs-server');

test('OBS announces burst catches in order and clears pending cards on reset',async()=>{
 let timer=null,cleared=0;
 const obs=createObsServer({directory:path.join(__dirname,'../fishing-game'),port:0,
  setTimer:fn=>{timer=fn;return 1;},clearTimer:()=>{timer=null;cleared++;}});
 obs.start();
 try{
  for(let i=0;i<100&&!obs.status().ready;i++)await new Promise(r=>setTimeout(r,10));
  const snapshot=async()=>{const response=await fetch(new URL('/overlay/events',obs.status().url));const reader=response.body.getReader();const chunk=await reader.read();await reader.cancel();return JSON.parse(new TextDecoder().decode(chunk.value).split('\ndata: ')[1].split('\n')[0]);};
  obs.caught({username:'Первый',displayName:'Окунь'});
  obs.caught({username:'Второй',displayName:'Щука'});
  assert.equal((await snapshot()).catch.username,'Первый');
  assert.equal((await snapshot()).catchCount,2);
  timer();
  assert.equal((await snapshot()).catch.username,'Второй');
  obs.reset();assert.equal(cleared,1);
  const reset=await snapshot();assert.equal(reset.catch,null);assert.equal(reset.catchCount,0);
 }finally{obs.close();}
});
test('OBS catch card names the fisher in the center announcement',()=>{
 const {JSDOM}=require('jsdom'),fs=require('node:fs');
 const dir=path.join(__dirname,'../fishing-game');
 const dom=new JSDOM(fs.readFileSync(path.join(dir,'obs.html'),'utf8'),{runScripts:'outside-only',url:'https://example.test/?cardScale=1.5'});
 let stream;
 dom.window.EventSource=class{constructor(){stream=this;this.listeners={};}addEventListener(name,fn){this.listeners[name]=fn;}};
 dom.window.eval(fs.readFileSync(path.join(dir,'catch-card.js'),'utf8'));
 dom.window.eval(fs.readFileSync(path.join(dir,'obs-display.js'),'utf8'));
 assert.equal(dom.window.document.documentElement.style.getPropertyValue('--catch-scale'),'1.5');
 stream.listeners.catch({data:JSON.stringify({value:{username:'Рыбак',displayName:'Щука',rarity:'Редкая',points:3},until:Date.now()+6500})});
 const toast=dom.window.document.getElementById('catchToast');
 assert.match(toast.querySelector('.catch-who').textContent,/@Рыбак/);
 assert.match(toast.textContent,/Щука/);
 assert.equal(toast.classList.contains('show'),true);
 stream.listeners.scene({data:JSON.stringify({active:false,count:0,until:0})});
 assert.equal(dom.window.document.querySelector('.scene').classList.contains('live'),true);
 stream.listeners.catch({data:JSON.stringify({value:null,until:0,count:0})});
 assert.equal(dom.window.document.querySelector('.scene').classList.contains('live'),false);
 dom.window.close();
});
test('OBS serves rounded scene and command-triggered timed snapshots',async()=>{
 const obs=createObsServer({directory:path.join(__dirname,'../fishing-game'),port:0});
 obs.start();
 try{
  for(let i=0;i<100&&!obs.status().ready;i++)await new Promise(r=>setTimeout(r,10));
  assert.equal(obs.status().ready,true);
  const url=obs.status().url;
  const page=await fetch(url);assert.equal(page.status,200);const html=await page.text();
  assert.match(html,/obs-display\.js\?v=/);assert.match(html,/catch-card\.js\?v=/);
  assert.match(html,/overlay\.css\?v=/);assert.equal(page.headers.get('cache-control'),'no-store');
  assert.equal((await fetch(new URL('/assets/scene-3d.js',url))).status,200);
  assert.equal((await fetch(new URL('/missing',url))).status,404);
  obs.scene({active:true,count:1,phase:'bite',weather:'rain',queue:[{name:'viewer',platform:'twitch'}]});
  obs.scene({active:false,count:0,phase:'waiting',weather:'rain'});
  obs.top([{username:'viewer',points:7,catches:2}]);
  obs.caught({username:'viewer',displayName:'Щука',rarity:'Редкая',points:3});
  const response=await fetch(new URL('/overlay/events',url));
  const reader=response.body.getReader();
  const {value}=await reader.read();
  const frame=new TextDecoder().decode(value);
  const snapshot=JSON.parse(frame.split('\ndata: ')[1].split('\n')[0]);
  assert.equal(snapshot.top[0].username,'viewer');
  assert.ok(snapshot.topUntil>Date.now());
  assert.ok(snapshot.sceneUntil>Date.now());
  assert.equal(snapshot.catch.displayName,'Щука');
  assert.equal(snapshot.catchCount,1);
  const stale=await fetch(new URL('/overlay/events?v=old',url));
  assert.match(await stale.text(),/event: reload/);
  await reader.cancel();
 }finally{obs.close();}
});
