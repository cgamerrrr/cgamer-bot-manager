'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {createObsServer}=require('../fishing-game/obs-server');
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
