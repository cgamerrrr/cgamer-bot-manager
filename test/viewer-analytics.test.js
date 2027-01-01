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

test('preserves corrupted viewer analytics before allowing a fresh store',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-viewers-corrupt-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'viewers.json'),original='{broken viewer data';fs.writeFileSync(file,original);
 assert.equal(recordViewerMessage(file,'viewer',Date.parse('2026-12-25T12:00:00Z')),true);
 assert.equal(flushViewerActivity(file),true);
 const backup=fs.readdirSync(dir).find(name=>name.startsWith('viewers.json.recovery-'));
 assert.ok(backup);assert.equal(fs.readFileSync(path.join(dir,backup),'utf8'),original);
 assert.equal(readViewerActivity(file).totalMessages,1);
});
test('blocks viewer analytics writes if corrupt data cannot be backed up',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-viewers-blocked-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'viewers.json'),original='{broken viewer data';fs.writeFileSync(file,original);
 const copy=fs.copyFileSync;fs.copyFileSync=()=>{throw Error('simulated backup failure');};
 try{assert.equal(recordViewerMessage(file,'viewer',Date.parse('2026-12-25T12:00:00Z')),null);}finally{fs.copyFileSync=copy;}
 assert.equal(fs.readFileSync(file,'utf8'),original);
 assert.equal(flushViewerActivity(file),false);
});


test('keeps legacy viewer records without daily activity instead of treating them as corrupt',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-viewers-legacy-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'viewers.json');
 const original=JSON.stringify({legacyviewer:{firstSeen:'2026-12-25T12:00:00.000Z',lastSeen:'2026-12-25T12:00:00.000Z',totalMessages:7}});
 fs.writeFileSync(file,original);
 assert.equal(readViewerActivity(file,Date.parse('2026-12-26T12:00:00Z')).totalMessages,7);
 assert.equal(fs.readdirSync(dir).some(name=>name.startsWith('viewers.json.recovery-')),false);
 assert.equal(recordViewerMessage(file,'legacyviewer',Date.parse('2026-12-26T12:00:00Z')),true);
 assert.equal(flushViewerActivity(file),true);
 const saved=JSON.parse(fs.readFileSync(file,'utf8'));
 assert.equal(saved.legacyviewer.totalMessages,8);
 assert.deepEqual(saved.legacyviewer.daily,{'2026-12-26':1});
});

test('preserves structurally invalid viewer analytics before accepting replacement data',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-viewers-invalid-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'viewers.json');
 const original=JSON.stringify({viewer:{firstSeen:'2026-12-25T12:00:00.000Z',lastSeen:'2026-12-25T12:00:00.000Z',totalMessages:-2,daily:{'2026-12-25':1}}});
 fs.writeFileSync(file,original);
 assert.equal(recordViewerMessage(file,'viewer',Date.parse('2026-12-26T12:00:00Z')),true);
 assert.equal(flushViewerActivity(file),true);
 const backup=fs.readdirSync(dir).find(name=>name.startsWith('viewers.json.recovery-'));
 assert.ok(backup);
 assert.equal(fs.readFileSync(path.join(dir,backup),'utf8'),original);
 assert.equal(readViewerActivity(file).totalMessages,1);
});

test('keeps lifetime-only viewer records when legacy daily history is an empty object',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-viewers-empty-daily-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'viewers.json');
 const original=JSON.stringify({legacyviewer:{firstSeen:'2026-12-25T12:00:00.000Z',lastSeen:'2026-12-25T12:00:00.000Z',totalMessages:9,daily:{}}});
 fs.writeFileSync(file,original);
 assert.equal(readViewerActivity(file,Date.parse('2026-12-26T12:00:00Z')).totalMessages,9);
 assert.equal(recordViewerMessage(file,'legacyviewer',Date.parse('2026-12-26T12:00:00Z')),true);
 assert.equal(flushViewerActivity(file),true);
 const saved=JSON.parse(fs.readFileSync(file,'utf8'));
 assert.equal(saved.legacyviewer.totalMessages,10);
 assert.deepEqual(saved.legacyviewer.daily,{'2026-12-26':1});
});
