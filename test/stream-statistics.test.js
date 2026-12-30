'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {recordDailySnapshot,recordMetricSample,recordTwitchEvent,readDailyStats,toCsv}=require('../stream-statistics');
test('daily statistics keep maximum session counters and last 90 days',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-stats-'));const file=path.join(dir,'stats.json');
 try{
  recordDailySnapshot(file,{messages:20,participants:5,commands:3,translations:2},new Date('2026-12-25T10:00:00Z'));
  recordDailySnapshot(file,{messages:12,participants:8,commands:1,translations:4},new Date('2026-12-25T11:00:00Z'));
  assert.deepEqual(readDailyStats(file)['2026-12-25'],{messages:20,participants:8,commands:3,translations:4});
  for(let day=1;day<=370;day++)recordDailySnapshot(file,{messages:day},new Date(Date.UTC(2026,0,day)));
  assert.equal(Object.keys(readDailyStats(file)).length,365);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('CSV export contains supported counters',()=>{
 const csv=toCsv({'2026-12-25':{messages:10,participants:2,commands:1,translations:4}});
 assert.match(csv,/date;messages;participants;commands;translations/);
 assert.match(csv,/2026-12-25;10;2;1;4/);
});

test('metric samples accumulate totals, handle process counter resets, and keep daily unique participants',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-metric-samples-'));const file=path.join(dir,'stats.json');
 try{
  const day=new Date('2026-12-25T10:00:00Z');
  recordMetricSample(file,{messages:5,commands:2,translations:1,participants:3},{},day);
  recordMetricSample(file,{messages:9,commands:3,translations:2,participants:4},{messages:5,commands:2,translations:1,participants:3},day);
  recordMetricSample(file,{messages:2,commands:1,translations:0,participants:2},{messages:9,commands:3,translations:2,participants:4},day);
  assert.deepEqual(readDailyStats(file)['2026-12-25'],{messages:11,commands:4,translations:2,participants:4});
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('Twitch event analytics persist subscriptions, gifts, Bits and raids by day',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-twitch-events-'));const file=path.join(dir,'stats.json');
 try{
  const day=new Date('2026-12-25T10:00:00Z');
  recordTwitchEvent(file,{type:'twitch.subscription',payload:{}},day);
  recordTwitchEvent(file,{type:'twitch.resubscription',payload:{}},day);
  recordTwitchEvent(file,{type:'twitch.subscription.gift',payload:{}},day);
  recordTwitchEvent(file,{type:'twitch.subscription.gift-bomb',payload:{count:5}},day);
  recordTwitchEvent(file,{type:'twitch.cheer',payload:{bits:250}},day);
  const totals=recordTwitchEvent(file,{type:'twitch.raid',payload:{viewers:42}},day);
  assert.deepEqual({
   subscriptions:totals.subscriptions,
   resubscriptions:totals.resubscriptions,
   giftedSubscriptions:totals.giftedSubscriptions,
   giftBombs:totals.giftBombs,
   cheers:totals.cheers,
   bits:totals.bits,
   raids:totals.raids,
   raidViewers:totals.raidViewers
  },{subscriptions:1,resubscriptions:1,giftedSubscriptions:1,giftBombs:1,cheers:1,bits:250,raids:1,raidViewers:42});
  const followTotals=recordTwitchEvent(file,{type:'twitch.follow',payload:{username:'newviewer'}},day);
  assert.equal(followTotals.follows,1);
  assert.equal(recordTwitchEvent(file,{type:'twitch.follow',payload:{}},day).follows,2);
  assert.equal(readDailyStats(file)['2026-12-25'].bits,250);
  assert.equal(readDailyStats(file)['2026-12-25'].follows,2);
  const csv=toCsv(readDailyStats(file));
  assert.match(csv,/follows;subscriptions;resubscriptions;giftedSubscriptions;giftBombs;cheers;bits;raids;raidViewers/);
  assert.match(csv,/2026-12-25;0;0;0;0;2;1;1;1;1;1;250;1;42/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('preserves corrupt daily analytics before writing fresh statistics',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-stats-corrupt-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'stats.json'),original='{broken stats';fs.writeFileSync(file,original);
 recordDailySnapshot(file,{messages:3},new Date('2026-12-25T10:00:00Z'));
 const backup=fs.readdirSync(dir).find(name=>name.startsWith('stats.json.recovery-'));
 assert.ok(backup);assert.equal(fs.readFileSync(path.join(dir,backup),'utf8'),original);
 assert.equal(readDailyStats(file)['2026-12-25'].messages,3);
});
test('blocks statistics writes if corrupt data cannot be backed up',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-stats-blocked-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'stats.json'),original='{broken stats';fs.writeFileSync(file,original);
 const copy=fs.copyFileSync;fs.copyFileSync=()=>{throw Error('simulated backup failure');};
 try{assert.throws(()=>recordDailySnapshot(file,{messages:3},new Date('2026-12-25T10:00:00Z')),/резервную копию/);}finally{fs.copyFileSync=copy;}
 assert.equal(fs.readFileSync(file,'utf8'),original);
});
test('preserves structurally invalid daily statistics before replacement',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-stats-invalid-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'stats.json'),original=JSON.stringify({'2026-12-25':{messages:-4}});fs.writeFileSync(file,original);
 recordDailySnapshot(file,{messages:3},new Date('2026-12-25T10:00:00Z'));
 const backup=fs.readdirSync(dir).find(name=>name.startsWith('stats.json.recovery-'));
 assert.ok(backup);assert.equal(fs.readFileSync(path.join(dir,backup),'utf8'),original);
});

test('preserves daily statistics with impossible dates or invalid counters',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-stats-invalid-values-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,value] of [
  ['impossible-date',{'2026-99-99':{messages:2}}],
  ['fractional-counter',{'2026-12-25':{messages:1.5}}],
  ['unknown-counter',{'2026-12-25':{unexpectedMetric:2}}]
 ]){
  const file=path.join(dir,name+'.json'),original=JSON.stringify(value);fs.writeFileSync(file,original);
  recordDailySnapshot(file,{messages:3},new Date('2026-12-26T10:00:00Z'));
  const backup=fs.readdirSync(dir).find(entry=>entry.startsWith(name+'.json.recovery-'));
  assert.ok(backup, name+' recovery copy missing');
  assert.equal(fs.readFileSync(path.join(dir,backup),'utf8'),original);
 }
});


test('generated analytics counters remain valid for large totals and reject fractional inputs',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-stats-counter-bounds-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'stats.json'),day=new Date('2026-12-27T10:00:00Z');
 recordDailySnapshot(file,{messages:100000001,commands:1.5},day);
 assert.deepEqual(readDailyStats(file)['2026-12-27'],{messages:100000001});
 recordMetricSample(file,{messages:Number.MAX_SAFE_INTEGER,commands:2.5},{messages:0,commands:0},day);
 assert.equal(readDailyStats(file)['2026-12-27'].messages,Number.MAX_SAFE_INTEGER);
 assert.equal(readDailyStats(file)['2026-12-27'].commands,undefined);
 recordTwitchEvent(file,{type:'twitch.cheer',payload:{bits:Number.MAX_SAFE_INTEGER}},day);
 recordTwitchEvent(file,{type:'twitch.cheer',payload:{bits:1}},day);
 assert.equal(readDailyStats(file)['2026-12-27'].bits,Number.MAX_SAFE_INTEGER);
});


test('creates only one recovery copy while unchanged corrupt statistics are read repeatedly',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-stats-recovery-repeat-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'stats.json');fs.writeFileSync(file,'{broken stats');
 assert.deepEqual(readDailyStats(file),{});
 assert.deepEqual(readDailyStats(file),{});
 assert.equal(fs.readdirSync(dir).filter(name=>name.startsWith('stats.json.recovery-')).length,1);
 fs.writeFileSync(file,JSON.stringify({'2026-12-25':{messages:4}}));
 assert.equal(readDailyStats(file)['2026-12-25'].messages,4);
});
