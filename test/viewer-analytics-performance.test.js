'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {MAX_VIEWERS,recordViewerMessage,readViewerActivity,flushViewerActivity}=require('../viewer-analytics');

function fixture(){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-viewers-'));return {file:path.join(dir,'viewers.json'),cleanup:()=>fs.rmSync(dir,{recursive:true,force:true})};}

test('records case-insensitive chat activity and ranks viewers by last seven days',()=>{
 const f=fixture();try{
  const now=Date.parse('2026-12-25T12:00:00Z');
  recordViewerMessage(f.file,'Viewer',now);
  recordViewerMessage(f.file,'viewer',now+1000);
  recordViewerMessage(f.file,'another',now+2000);
  const result=readViewerActivity(f.file,now+3000);
  assert.equal(result.trackedViewers,2);
  assert.equal(result.totalMessages,3);
  assert.equal(result.activeLast7Days,2);
  assert.equal(result.topViewers[0].username,'viewer');
  assert.equal(result.topViewers[0].totalMessages,2);
  assert.equal(flushViewerActivity(f.file),true);
 }finally{f.cleanup();}
});

test('rejects invalid usernames and bounds stored viewer count',()=>{
 const f=fixture();try{
  const now=Date.parse('2026-12-25T12:00:00Z');
  assert.equal(recordViewerMessage(f.file,'bad name',now),null);
  const seed={};for(let i=0;i<MAX_VIEWERS+1;i++){const name='user'+i;seed[name]={firstSeen:new Date(now+i).toISOString(),lastSeen:new Date(now+i).toISOString(),totalMessages:1,daily:{'2026-12-25':1}};}
  fs.writeFileSync(f.file,JSON.stringify(seed));
  recordViewerMessage(f.file,'newviewer',now+MAX_VIEWERS+2);
  flushViewerActivity(f.file);
  const raw=JSON.parse(fs.readFileSync(f.file,'utf8'));
  assert.equal(Object.keys(raw).length,MAX_VIEWERS);
 }finally{f.cleanup();}
});

test('retains only 90 days of daily activity in summaries',()=>{
 const f=fixture();try{
  const now=Date.parse('2026-12-25T12:00:00Z');
  recordViewerMessage(f.file,'viewer',now-100*86400000);
  recordViewerMessage(f.file,'viewer',now);
  const result=readViewerActivity(f.file,now);
  assert.equal(result.totalMessages,1);
  assert.equal(result.topViewers[0].last7Days,1);
 }finally{f.cleanup();}
});

test('batches writes and persists only when flushed',()=>{
 const f=fixture();try{
  const now=Date.parse('2026-12-25T12:00:00Z');
  recordViewerMessage(f.file,'viewer',now);
  recordViewerMessage(f.file,'viewer',now+1);
  assert.equal(fs.existsSync(f.file),false);
  assert.equal(flushViewerActivity(f.file),true);
  const saved=JSON.parse(fs.readFileSync(f.file,'utf8'));
  assert.equal(saved.viewer.totalMessages,2);
  assert.equal(flushViewerActivity(f.file),false);
 }finally{f.cleanup();}
});
