'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const layout=require('../fishing-game/widget-layout');
const tournament=require('../fishing-game/tournament');
const studio=require('../renderer/studio');
const {createFishingChatCommands}=require('../fishing-chat-commands');
test('widget positions and alert templates are bounded and formatted',()=>{
 const result=layout.normalize({catch:{x:-10,y:150,scale:9,opacity:0}});
 assert.deepEqual(result.catch,{x:0,y:100,scale:2,opacity:0.2});
 assert.equal(layout.formatAlert('cheer',{username:'Alex',bits:25},{cheer:'{user}: {count}'}),'Alex: 25');
 assert.equal(layout.alertKind('twitch.follow'),'follow');
});
test('weekly tournaments reset on Monday and aggregate by platform',()=>{
 const a=new Date(2026,11,30,12),b=new Date(2027,0,4,12);
 let weeks=tournament.addCatch({}, {username:'Alex',platform:'twitch',points:3,time:a});
 weeks=tournament.addCatch(weeks,{username:'Alex',platform:'twitch',points:1,time:a});
 assert.equal(tournament.leaderboard(weeks,tournament.weekKey(a))[0].points,4);
 assert.equal(tournament.leaderboard(weeks,tournament.weekKey(b)).length,0);
 assert.deepEqual(tournament.normalize(weeks),weeks);
 let message='';createFishingChatCommands({getStats:()=>({tournament:{rows:tournament.leaderboard(weeks,tournament.weekKey(a))}}),say:s=>message=s}).fishTournamentCommand();
 assert.match(message,/Alex.*4 оч/);
});
test('session reports use differences and escape text',()=>{
 assert.equal(studio.totalsBetween({'2026-12-30':{messages:5}},{'2026-12-30':{messages:9},'2026-12-31':{messages:2}}).messages,6);
 assert.doesNotMatch(studio.reportHtml({start:'<script>',end:'today',metrics:{}}),/<script>/);
});
test('studio panels and assets exist in the application',()=>{
 const root=path.resolve(__dirname,'..'),dom=new JSDOM(fs.readFileSync(path.join(root,'renderer/index.html'),'utf8'));
 try{
  const d=dom.window.document;
  assert.ok(d.querySelector('.nav[data-page="studio"]'));
  assert.equal(d.querySelectorAll('#page-studio [data-studio-panel]').length,7);
  for(const file of ['renderer/studio.js','renderer/studio.css','fishing-game/widget-layout.js'])assert.ok(fs.existsSync(path.join(root,file)));
 }finally{dom.window.close();}
});
test('studio opens widget editor, saves profiles and builds an OBS URL',async()=>{
 const root=path.resolve(__dirname,'..'),dom=new JSDOM(fs.readFileSync(path.join(root,'renderer/index.html'),'utf8'),{url:'https://localhost',runScripts:'outside-only'});
 const w=dom.window,d=w.document;
 w.CGamerWidgetLayout=layout;
 w.cgamer={fishingObsGet:async()=>({ready:true,url:'http://127.0.0.1:17843/overlay'}),fishingStatsGet:async()=>({ok:true,stats:{}})};
 try{
  studio.mount(w);
  d.querySelector('[data-studio-tab="widgets"]').click();
  await new Promise(resolve=>setImmediate(resolve));
  const url=new URL(d.getElementById('studioObsUrl').value);
  assert.equal(url.searchParams.get('obs'),'1');
  assert.equal(JSON.parse(url.searchParams.get('layout')).catch.x,50);
  const x=d.getElementById('studioWidgetX');x.value='72';x.dispatchEvent(new w.Event('input'));
  assert.equal(JSON.parse(new URL(d.getElementById('studioObsUrl').value).searchParams.get('layout')).catch.x,72);
  d.getElementById('studioProfileName').value='Эфир';d.getElementById('studioSaveProfile').click();
  assert.equal(JSON.parse(w.localStorage.getItem('cgamer:studio:v1')).profiles[0].name,'Эфир');
 }finally{w.close();}
});
