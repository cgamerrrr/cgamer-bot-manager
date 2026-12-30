'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createFishingStore}=require('../fishing-store');
const {periodKey,previousPeriod}=require('../fishing-game/monthly');
test('monthly periods cross year boundaries in local time',()=>{
 const date=new Date(2027,0,1,0,1);
 assert.equal(periodKey(date),'2027-01');assert.equal(previousPeriod(date),'2026-12');
});
test('monthly ranking survives restart, separates months and ignores duplicate catches',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-month-')),file=path.join(dir,'game.json');
 let time=new Date(2026,11,31,23,59).getTime();
 try{
  let store=createFishingStore({file,now:()=>time});
  assert.equal(store.recordCatch({username:'one',fishName:'Щука',eventId:'a'}).ok,true);
  store.recordCatch({username:'one',fishName:'Щука',eventId:'a'});
  store.recordCatch({username:'two',fishName:'Карась',eventId:'b'});
  time=new Date(2027,0,1,0,1).getTime();
  store.recordCatch({username:'two',fishName:'Щука',eventId:'c'});
  const status=store.monthlyStatus();
  assert.deepEqual(status.previousRows.map(p=>[p.username,p.points,p.catches]),[['one',3,1],['two',1,1]]);
  assert.equal(status.rows[0].username,'two');assert.equal(status.rows[0].points,3);
  assert.equal(store.markMonthlyAnnounced(status.previous).ok,true);
  assert.equal(store.setMonthlyAuto(false).ok,true);
  store=createFishingStore({file,now:()=>time});
  assert.equal(store.monthlyStatus().announced,'2026-12');
  assert.equal(store.monthlyStatus().enabled,false);
  assert.equal(store.monthlyStatus().previousRows[0].catches,1);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('legacy monthly migration uses only available dated catches',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-month-')),file=path.join(dir,'game.json');
 try{
  const time=new Date(2026,11,15,12).toISOString();
  fs.writeFileSync(file,JSON.stringify({format:'cgamer-fishing-game',schema:1,players:{},recentCatches:[{username:'old',platform:'twitch',points:7,time}],seenEvents:[]}));
  const store=createFishingStore({file,now:()=>new Date(2027,0,2).getTime()});
  assert.equal(store.monthlyStatus().previousRows[0].points,7);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
