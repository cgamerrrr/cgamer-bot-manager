'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {recordDailySnapshot,recordMetricSample,readDailyStats,toCsv}=require('../stream-statistics');
test('daily statistics keep maximum session counters and last 90 days',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-stats-'));const file=path.join(dir,'stats.json');
 try{
  recordDailySnapshot(file,{messages:20,participants:5,commands:3,translations:2},new Date('2026-12-25T10:00:00Z'));
  recordDailySnapshot(file,{messages:12,participants:8,commands:1,translations:4},new Date('2026-12-25T11:00:00Z'));
  assert.deepEqual(readDailyStats(file)['2026-12-25'],{messages:20,participants:8,commands:3,translations:4});
  for(let day=1;day<=100;day++)recordDailySnapshot(file,{messages:day},new Date(Date.UTC(2026,0,day)));
  assert.equal(Object.keys(readDailyStats(file)).length,90);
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
