'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createFishingStore}=require('../fishing-store');
function fixture(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-fishing-'));
 const file=path.join(dir,'game.json');
 return {file,cleanup:()=>fs.rmSync(dir,{recursive:true,force:true})};
}
test('records catches, builds a leaderboard and persists the fish collection',()=>{
 const f=fixture();let time=Date.parse('2026-12-28T12:00:00Z');
 try{
  const store=createFishingStore({file:f.file,now:()=>time++,write:(file,value)=>fs.writeFileSync(file,JSON.stringify(value))});
  assert.equal(store.recordCatch({username:'viewer1',fishName:'Щука',platform:'twitch'}).ok,true);
  store.recordCatch({username:'viewer2',fishName:'Окунь',platform:'twitch'});
  store.recordCatch({username:'viewer1',fishName:'Золотой карп',platform:'twitch'});
  const stats=store.getStats();
  assert.equal(stats.totalCatches,3);assert.equal(stats.totalPlayers,2);
  assert.equal(stats.leaderboard[0].username,'viewer1');assert.equal(stats.leaderboard[0].points,10);
  const restored=createFishingStore({file:f.file,now:()=>time});
  assert.equal(restored.getStats().totalCatches,3);
  assert.equal(restored.getStats().leaderboard[0].fish['Золотой карп'],1);
  assert.equal(restored.getStats().fishDex.find(f=>f.name==='Золотой карп').discovered,true);
  assert.equal(restored.getStats().fishDex.find(f=>f.name==='Лунная рыба').discovered,false);
  assert.deepEqual(restored.getStats().leaderboard[0].achievements,['Первый улов']);
  assert.equal(restored.recordCatch({username:'viewer1',fishName:'Лунная рыба'}).ok,true);
  assert.deepEqual(restored.getStats().leaderboard[0].achievements,['Первый улов','Легендарная добыча']);
 }finally{f.cleanup();}
});
test('deduplicates event IDs and rejects unknown fish',()=>{
 const f=fixture();
 try{
  const store=createFishingStore({file:f.file,write:(file,value)=>fs.writeFileSync(file,JSON.stringify(value))});
  assert.equal(store.recordCatch({username:'viewer',fishName:'???'}).ok,false);
  assert.equal(store.recordCatch({username:'viewer',fishName:'Окунь',eventId:'evt-1'}).duplicate,false);
  assert.equal(store.recordCatch({username:'viewer',fishName:'Окунь',eventId:'evt-1'}).duplicate,true);
  assert.equal(store.getStats().totalCatches,1);
 }finally{f.cleanup();}
});

test('rolls back in-memory progress when the save fails',()=>{
 const f=fixture();
 try{
  const store=createFishingStore({file:f.file,write:()=>{throw new Error('disk full');}});
  const result=store.recordCatch({username:'viewer',fishName:'Щука'});
  assert.equal(result.ok,false);
  assert.equal(store.getStats().totalCatches,0);
  assert.equal(store.getStats().totalPlayers,0);
 }finally{f.cleanup();}
});

test('failed save does not consume event ID and can be retried safely',()=>{
 const f=fixture();let fail=true;
 try{
  const store=createFishingStore({file:f.file,write:(file,value)=>{if(fail)throw new Error('disk full');fs.writeFileSync(file,JSON.stringify(value));}});
  const input={username:'viewer',fishName:'Щука',platform:'twitch',eventId:'retry-event-1'};
  const failed=store.recordCatch(input);
  assert.equal(failed.ok,false);
  assert.equal(store.getStats().totalCatches,0);
  fail=false;
  const retried=store.recordCatch(input);
  assert.equal(retried.ok,true);
  assert.equal(retried.duplicate,false);
  assert.equal(store.getStats().totalCatches,1);
  assert.equal(store.recordCatch(input).duplicate,true);
  assert.equal(store.getStats().totalCatches,1);
 }finally{f.cleanup();}
});

test('applies configurable fish metadata and scoring to catches and Fish Dex',()=>{
 const f=fixture();
 try{
  const store=createFishingStore({file:f.file,write:(file,value)=>fs.writeFileSync(file,JSON.stringify(value))});
  store.setFishCatalog({'Щука':{displayName:'Трофейная щука',emoji:'🦈',rarity:'Легендарная',points:42}});
  const result=store.recordCatch({username:'viewer',fishName:'Щука'});
  assert.equal(result.ok,true);
  assert.equal(result.catch.displayName,'Трофейная щука');
  assert.equal(result.catch.emoji,'🦈');
  assert.equal(result.catch.rarity,'Легендарная');
  assert.equal(result.catch.points,42);
  assert.equal(result.stats.leaderboard[0].points,42);
  const dex=result.stats.fishDex.find(item=>item.fishId==='Щука');
  assert.equal(dex.name,'Трофейная щука');
  assert.equal(dex.emoji,'🦈');
  assert.equal(dex.points,42);
 }finally{f.cleanup();}
});

test('custom fish catches persist and appear in Fish Dex',()=>{
 const f=fixture();
 try{
  const store=createFishingStore({file:f.file,write:(file,value)=>fs.writeFileSync(file,JSON.stringify(value))});
  store.setFishCatalog({'Окунь':{displayName:'Окунь',emoji:'🐟',rarity:'Обычная',points:1},abyssal:{displayName:'Бездна',emoji:'🦑',rarity:'Легендарная',points:27}});
  const result=store.recordCatch({username:'viewer',fishName:'abyssal'});
  assert.equal(result.ok,true);
  assert.equal(result.catch.displayName,'Бездна');
  assert.equal(result.catch.points,27);
  assert.equal(result.stats.leaderboard[0].fish.abyssal,1);
  assert.equal(result.stats.fishDex.find(item=>item.fishId==='abyssal').discovered,true);
  const restored=createFishingStore({file:f.file});
  restored.setFishCatalog({'Окунь':{displayName:'Окунь',emoji:'🐟',rarity:'Обычная',points:1},abyssal:{displayName:'Бездна',emoji:'🦑',rarity:'Легендарная',points:27}});
  assert.equal(restored.getStats().fishDex.find(item=>item.fishId==='abyssal').totalCaught,1);
 }finally{f.cleanup();}
});

test('same nickname on different platforms has independent collections and leaderboard rows',()=>{
 const f=fixture();let time=Date.parse('2026-12-29T12:00:00Z');
 try{
  const store=createFishingStore({file:f.file,now:()=>time++,write:(file,value)=>fs.writeFileSync(file,JSON.stringify(value))});
  store.recordCatch({username:'sameviewer',fishName:'Окунь',platform:'twitch',eventId:'tw-1'});
  store.recordCatch({username:'sameviewer',fishName:'Щука',platform:'goodgame',eventId:'gg-1'});
  const stats=store.getStats();
  assert.equal(stats.totalPlayers,2);
  assert.equal(stats.totalCatches,2);
  assert.deepEqual(stats.leaderboard.map(p=>p.platform).sort(),['goodgame','twitch']);
  assert.equal(stats.leaderboard.find(p=>p.platform==='twitch').fish['Окунь'],1);
  assert.equal(stats.leaderboard.find(p=>p.platform==='goodgame').fish['Щука'],1);
  const restored=createFishingStore({file:f.file,now:()=>time});
  assert.equal(restored.getStats().totalPlayers,2);
 }finally{f.cleanup();}
});

test('legacy username-keyed save data migrates to Twitch without losing progress',()=>{
 const f=fixture();
 try{
  fs.writeFileSync(f.file,JSON.stringify({format:'cgamer-fishing-game',schema:1,players:{LegacyViewer:{catches:3,points:7,rareCatches:1,lastCatchAt:'2026-12-28T00:00:00.000Z',fish:{'Золотой карп':1}}},recentCatches:[],seenEvents:[]}));
  const store=createFishingStore({file:f.file});
  const stats=store.getStats();
  assert.equal(stats.totalPlayers,1);
  assert.equal(stats.totalCatches,3);
  assert.equal(stats.leaderboard[0].username,'LegacyViewer');
  assert.equal(stats.leaderboard[0].platform,'twitch');
  assert.equal(stats.leaderboard[0].fish['Золотой карп'],1);
  store.recordCatch({username:'LegacyViewer',fishName:'Окунь',platform:'twitch'});
  assert.equal(store.getStats().totalPlayers,1);
  assert.equal(store.getStats().totalCatches,4);
 }finally{f.cleanup();}
});

test('normalizes platform names before storing catch identity',()=>{
 const f=fixture();
 try{
  const store=createFishingStore({file:f.file,write:(file,value)=>fs.writeFileSync(file,JSON.stringify(value))});
  const result=store.recordCatch({username:'CaseViewer',fishName:'Окунь',platform:'GoodGame'});
  assert.equal(result.ok,true);
  assert.equal(result.catch.platform,'goodgame');
  assert.equal(store.getStats().leaderboard[0].platform,'goodgame');
 }finally{f.cleanup();}
});

test('sanitizes malformed persisted player statistics and bounds restored records',()=>{
 const f=fixture();
 try{
  fs.writeFileSync(f.file,JSON.stringify({format:'cgamer-fishing-game',schema:1,players:{'twitch:viewer':{username:'viewer',platform:'twitch',catches:-5,points:'Infinity',rareCatches:999999999999,lastCatchAt:'<bad>',fish:{'Окунь':-3,'Щука':'12'}}},recentCatches:[{username:'viewer',fishName:'Щука',points:-9,platform:'invalid'}],seenEvents:['evt-1','evt-1',42]}));
  const store=createFishingStore({file:f.file});
  const stats=store.getStats();
  assert.equal(stats.totalPlayers,1);
  assert.equal(stats.totalCatches,0);
  assert.equal(stats.leaderboard[0].points,0);
  assert.equal(stats.leaderboard[0].rareCatches,100000000);
  assert.equal(stats.leaderboard[0].fish['Окунь'],0);
  assert.equal(stats.leaderboard[0].fish['Щука'],12);
  assert.equal(stats.recentCatches[0].points,0);
  assert.equal(stats.recentCatches[0].platform,'twitch');
 }finally{f.cleanup();}
});
test('ignores oversized persisted fishing data safely',()=>{
 const f=fixture();
 try{
  fs.writeFileSync(f.file,' '.repeat(5*1024*1024+1));
  const store=createFishingStore({file:f.file});
  assert.equal(store.getStats().totalPlayers,0);
  assert.equal(store.getStats().totalCatches,0);
 }finally{f.cleanup();}
});

test('ignores prototype-sensitive fish IDs in restored player collections',()=>{
 const f=fixture();
 try{
  fs.writeFileSync(f.file,JSON.stringify({format:'cgamer-fishing-game',schema:1,players:{'twitch:viewer':{username:'viewer',platform:'twitch',catches:3,points:5,rareCatches:0,fish:JSON.parse('{\"__proto__\":99,\"prototype\":88,\"constructor\":77,\"Окунь\":1}')}},recentCatches:[],seenEvents:[]}));
  const stats=createFishingStore({file:f.file}).getStats();
  const fish=stats.leaderboard[0].fish;
  assert.equal(fish['Окунь'],1);
  assert.equal(Object.hasOwn(fish,'__proto__'),false);
  assert.equal(Object.hasOwn(fish,'prototype'),false);
  assert.equal(Object.hasOwn(fish,'constructor'),false);
 }finally{f.cleanup();}
});

test('preserves unsupported fishing data before writing a fresh schema',()=>{
 const f=fixture();
 try{
  const original=JSON.stringify({format:'cgamer-fishing-game',schema:99,players:{keep:{catches:99}}});
  fs.writeFileSync(f.file,original);
  const store=createFishingStore({file:f.file,now:()=>12345});
  const result=store.recordCatch({username:'viewer',fishName:'Окунь'});
  assert.equal(result.ok,true);
  const recovery=fs.readdirSync(path.dirname(f.file)).find(name=>name.startsWith('game.json.recovery-'));
  assert.ok(recovery);
  assert.equal(fs.readFileSync(path.join(path.dirname(f.file),recovery),'utf8'),original);
  assert.equal(JSON.parse(fs.readFileSync(f.file,'utf8')).schema,1);
 }finally{f.cleanup();}
});

test('does not overwrite corrupted fishing collection when recovery backup fails',()=>{
 const f=fixture();
 try{
  const original='keep-fishing-original';fs.writeFileSync(f.file,original);
  const copy=fs.copyFileSync;fs.copyFileSync=()=>{throw Error('backup failed');};
  let store;try{store=createFishingStore({file:f.file,now:()=>12345});}finally{fs.copyFileSync=copy;}
  const result=store.recordCatch({username:'viewer',fishName:'Окунь'});
  assert.equal(result.ok,false);
  assert.equal(fs.readFileSync(f.file,'utf8'),original);
 }finally{f.cleanup();}
});
