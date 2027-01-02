'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createStudioPro,normalizeStudioConfig,reportHtml}=require('../studio-pro');
const {createStudioGames,seasonKey}=require('../studio-games');
const {authentication,createObsControl}=require('../obs-control');
const crypto=require('node:crypto');

test('studio sessions aggregate chat and events, report and escape text',()=>{
 let time=Date.UTC(2026,0,1),saved;
 const s=createStudioPro({now:()=>time,save:x=>{saved=JSON.parse(JSON.stringify(x));}});
 s.start();s.activity();s.event('twitch.follow',{username:'viewer'});s.mark('<moment>');
 time+=3600000;s.activity();s.event('donation',{username:'viewer',detail:'100'});
 const r=s.end();assert.equal(r.counts['chat.message'],2);assert.equal(r.counts['twitch.follow'],1);
 assert.equal(r.buckets[0],2);assert.equal(r.buckets[1],2);assert.equal(saved.reports.length,1);
 assert.match(reportHtml(r),/События по часам/);
 assert.equal(normalizeStudioConfig({theme:'invalid',hotkeys:{start:'bad'}}).theme,'fishing');
});

test('calendar reminders fire once and configuration is bounded',()=>{
 let time=100000,notifications=[];
 const s=createStudioPro({now:()=>time,notify:x=>notifications.push(x)});
 s.configure({schedules:[{id:'one',title:'Эфир',at:new Date(time+1000).toISOString()}],alertSeconds:500});
 assert.equal(s.config().alertSeconds,30);s.tick();assert.equal(notifications.length,0);
 time+=2000;s.tick();s.tick();assert.equal(notifications.length,1);
});

test('season, tournament prizes, team contributions and shop persist',()=>{
 let time=Date.UTC(2026,3,1),data=null;
 const g=createStudioGames({now:()=>time,save:x=>{data=JSON.parse(JSON.stringify(x));}});
 g.startTournament(1,[10,5,1]);g.startTeam(2,3);
 g.command('team','alice','twitch');g.command('team','bob','twitch');
 const fish={username:'alice',platform:'twitch',fishName:'Окунь',points:2};
 g.catchFish(fish);g.catchFish(fish);
 assert.equal(g.snapshot().seasonRanking[0].score,4);assert.equal(g.snapshot().team.complete,true);
 assert.equal(data.players['twitch:alice'].coins,7);assert.equal(data.players['twitch:bob'].coins,0);
 time+=60001;g.tick();g.tick();assert.equal(data.players['twitch:alice'].coins,17);
 g.setItems([{name:'Титул',price:5,type:'title'}]);
 assert.match(g.command('buy','alice','twitch',['1']),/Титул/);
 assert.equal(data.players['twitch:alice'].coins,12);
 assert.notEqual(seasonKey(new Date(2026,11,1)),seasonKey(new Date(2026,9,1)));
});

test('OBS authentication follows the v5 challenge',()=>{
 const hash=s=>crypto.createHash('sha256').update(s).digest('base64');
 assert.equal(authentication('password','salt','challenge'),hash(hash('passwordsalt')+'challenge'));
});

test('OBS identifies and sends scene requests through the websocket',async()=>{
 const {EventEmitter}=require('node:events');let socket;
 class FakeSocket extends EventEmitter{
  constructor(){super();socket=this;queueMicrotask(()=>this.emit('message',JSON.stringify({op:0,d:{}})));}
  send(raw){const m=JSON.parse(raw);if(m.op===1)queueMicrotask(()=>this.emit('message',JSON.stringify({op:2,d:{}})));
   if(m.op===6)queueMicrotask(()=>this.emit('message',JSON.stringify({op:7,d:{requestId:m.d.requestId,requestStatus:{result:true},responseData:{requestType:m.d.requestType}}})));}
  close(){}
 }
 const obs=createObsControl({Socket:FakeSocket});await obs.connect({port:4455});
 assert.equal((await obs.action({type:'scene',name:'Live'})).requestType,'SetCurrentProgramScene');
 obs.disconnect();assert.equal(obs.isReady(),false);assert.ok(socket);
});

test('reward fulfillment uses a stable ID for a recent request',()=>{
 let state;const g=createStudioGames({save:x=>{state=x;}});
 g.catchFish({username:'alice',platform:'twitch',fishName:'Окунь',points:100});
 g.setItems([{name:'Запрос',price:1,type:'reward'}]);
 for(let i=0;i<25;i++)g.command('buy','alice','twitch',['1']);
 const recent=g.snapshot().redemptions[5];assert.ok(recent.id);
 g.fulfill(recent.id);assert.equal(state.redemptions[5].done,true);assert.equal(state.redemptions[0].done,false);
});

test('pending rewards stay visible and are fulfilled by stable ID',()=>{
 const g=createStudioGames();g.catchFish({username:'alice',platform:'twitch',fishName:'Окунь',points:100});
 g.setItems([{name:'Запрос',price:1,type:'reward'}]);
 for(let i=0;i<25;i++)g.command('buy','alice','twitch',['1']);
 const first=g.snapshot().redemptions[0];assert.ok(first.id);assert.equal(g.snapshot().redemptions.length,25);
 g.fulfill(first.id);assert.equal(g.snapshot().redemptions.length,24);
 g.startTeam(1,0);assert.equal(g.snapshot().team.reward,0);
});

test('automatic session ownership does not include manually restarted sessions',()=>{
 const s=createStudioPro(),first=s.start();assert.equal(s.isCurrentSession(first),true);
 s.end();const next=s.start();assert.equal(s.isCurrentSession(first),false);assert.equal(s.isCurrentSession(next),true);
});

test('OBS session origin survives a restart',()=>{
 let saved;const s=createStudioPro({save:x=>{saved=JSON.parse(JSON.stringify(x));}});s.start('obs');
 const restored=createStudioPro({load:()=>saved});assert.equal(restored.currentSession().source,'obs');
});

test('studio management panel renders a real snapshot and submits reward IDs',async()=>{
 const fs=require('node:fs'),path=require('node:path'),{JSDOM}=require('jsdom');
 const root=path.resolve(__dirname,'..'),dom=new JSDOM(fs.readFileSync(path.join(root,'renderer/index.html'),'utf8'),{url:'https://localhost',runScripts:'outside-only'});
 const w=dom.window,d=w.document,g=createStudioGames();g.catchFish({username:'alice',platform:'twitch',fishName:'Окунь',points:100});
 g.setItems([{name:'Запрос',price:1,type:'reward'}]);g.command('buy','alice','twitch',['1']);
 let submitted;w.cgamer={studioPro:async input=>{if(input.action==='reward-fulfill'){submitted=input.id;g.fulfill(input.id);return {ok:true};}
  return {ok:true,studio:createStudioPro().snapshot(),games:g.snapshot(),checks:[],overlay:'http://127.0.0.1:17844/overlay'};}};
 try{
  w.eval(fs.readFileSync(path.join(root,'renderer/studio-pro-ui.js'),'utf8'));
  d.querySelector('[data-studio-tab="pro"]').click();await new Promise(r=>setImmediate(r));
  assert.match(d.getElementById('proSeason').textContent,/рыба сезона/);
  const id=g.snapshot().redemptions[0].id;d.querySelector('#proGameStatus button').click();await new Promise(r=>setImmediate(r));assert.equal(submitted,id);
 }finally{w.close();}
});

test('donation webhook requires a key and deduplicates events',async()=>{
 const {createStudioOverlay}=require('../studio-overlay');const path=require('node:path');let donations=[];
 const overlay=createStudioOverlay({directory:path.join(__dirname,'..','renderer'),mediaDirectory:path.join(__dirname,'unused-media'),onDonation:x=>donations.push(x)});
 try{
  for(let i=0;i<100&&!overlay.url();i++)await new Promise(r=>setTimeout(r,20));
  assert.ok(overlay.url());const endpoint=new URL('/donation',overlay.url());overlay.setDonationKey('test-key');
  const send=key=>fetch(endpoint,{method:'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify({id:'a',username:'alice',amount:100,currency:'RUB'})});
  assert.equal((await send('wrong')).status,401);assert.equal((await send('test-key')).status,200);
  assert.equal(await (await send('test-key')).text(),'duplicate');assert.equal(donations.length,1);
 }finally{overlay.close();}
});
