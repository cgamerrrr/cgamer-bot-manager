'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {createObsServer}=require('../fishing-game/obs-server');
test('OBS catch card names the fisher in the center announcement',()=>{
 const {JSDOM}=require('jsdom'),fs=require('node:fs');
 const dir=path.join(__dirname,'../fishing-game');
 const dom=new JSDOM(fs.readFileSync(path.join(dir,'obs.html'),'utf8'),{runScripts:'outside-only',url:'https://example.test/'});
 let stream;
 dom.window.EventSource=class{constructor(){stream=this;this.listeners={};}addEventListener(name,fn){this.listeners[name]=fn;}};
 dom.window.eval(fs.readFileSync(path.join(dir,'obs-display.js'),'utf8'));
 stream.listeners.catch({data:JSON.stringify({value:{username:'Рыбак',displayName:'Щука',rarity:'Редкая',points:3},until:Date.now()+6500})});
 const toast=dom.window.document.getElementById('catchToast');
 assert.match(toast.querySelector('.catch-who').textContent,/@Рыбак/);
 assert.match(toast.textContent,/Щука/);
 assert.equal(toast.classList.contains('show'),true);
 dom.window.close();
});
test('OBS serves rounded scene and command-triggered timed snapshots',async()=>{
 const obs=createObsServer({directory:path.join(__dirname,'../fishing-game'),port:0});
 obs.start();
 try{
  for(let i=0;i<100&&!obs.status().ready;i++)await new Promise(r=>setTimeout(r,10));
  assert.equal(obs.status().ready,true);
  const url=obs.status().url;
  const page=await fetch(url);assert.equal(page.status,200);assert.match(await page.text(),/obs-display\.js/);
  assert.equal((await fetch(new URL('/assets/scene-3d.js',url))).status,200);
  assert.equal((await fetch(new URL('/missing',url))).status,404);
  obs.scene({active:true,count:1,phase:'bite',weather:'rain'});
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
  await reader.cancel();
 }finally{obs.close();}
});
