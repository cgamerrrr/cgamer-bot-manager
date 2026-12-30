'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createFishingQueueStore,normalizeQueue}=require('../fishing-queue-store');
function fixture(){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-fishing-queue-'));return {file:path.join(dir,'queue.json'),cleanup:()=>fs.rmSync(dir,{recursive:true,force:true})};}
test('persists queue order and platform identity across application restarts',()=>{
 const f=fixture();
 try{
  const store=createFishingQueueStore({file:f.file});
  const saved=store.save([{id:'fish-4',name:'ViewerA',platform:'twitch',active:true},{id:'fish-8',name:'ViewerB',platform:'goodgame',active:false}]);
  assert.equal(saved.ok,true);
  const restored=createFishingQueueStore({file:f.file}).load();
  assert.deepEqual(restored,[{id:'fish-4',name:'ViewerA',platform:'twitch',active:false},{id:'fish-8',name:'ViewerB',platform:'goodgame',active:false}]);
 }finally{f.cleanup();}
});
test('normalizes malformed queue entries without merging different platforms',()=>{
 const queue=normalizeQueue([
  {id:'fish-1',name:' SameViewer ',platform:'TWITCH'},
  {id:'fish-2',name:'sameviewer',platform:'twitch'},
  {id:'fish-2',name:'SameViewer',platform:'goodgame'},
  {id:'bad id',name:'<b>Clean</b>',platform:'unknown'},
  null,{id:'fish-5',name:'   ',platform:'youtube'}
 ]);
 assert.equal(queue.length,3);
 assert.deepEqual(queue.map(item=>item.platform),['twitch','goodgame','twitch']);
 assert.equal(queue[0].id,'fish-1');
 assert.notEqual(queue[1].id,queue[0].id);
 assert.equal(queue[2].name,'bClean/b');
 assert.ok(queue.every(item=>item.active===false));
});
test('keeps the live queue in memory when disk persistence fails',()=>{
 const f=fixture();
 try{
  const store=createFishingQueueStore({file:f.file,write:()=>{throw Error('disk full');}});
  const result=store.save([{id:'fish-3',name:'Viewer',platform:'youtube'}]);
  assert.equal(result.ok,false);
  assert.equal(store.snapshot()[0].name,'Viewer');
 }finally{f.cleanup();}
});
test('ignores corrupted or unsupported queue files safely',()=>{
 const f=fixture();
 try{
  fs.writeFileSync(f.file,'not json');
  assert.deepEqual(createFishingQueueStore({file:f.file}).load(),[]);
  fs.writeFileSync(f.file,JSON.stringify({format:'wrong',schema:1,queue:[{id:'fish-1',name:'Viewer'}]}));
  assert.deepEqual(createFishingQueueStore({file:f.file}).load(),[]);
 }finally{f.cleanup();}
});
test('preserves a corrupted queue file before accepting a new queue',()=>{
 const f=fixture();
 try{
  const original='not-json-but-keep-this';fs.writeFileSync(f.file,original);
  const store=createFishingQueueStore({file:f.file,now:()=>12345});
  assert.deepEqual(store.load(),[]);
  assert.equal(store.save([{id:'fish-1',name:'Viewer',platform:'twitch'}]).ok,true);
  const recovery=fs.readdirSync(path.dirname(f.file)).find(name=>name.startsWith('queue.json.recovery-'));
  assert.ok(recovery);
  assert.equal(fs.readFileSync(path.join(path.dirname(f.file),recovery),'utf8'),original);
  assert.equal(JSON.parse(fs.readFileSync(f.file,'utf8')).queue[0].name,'Viewer');
 }finally{f.cleanup();}
});

test('does not overwrite corrupted queue when recovery backup fails',()=>{
 const f=fixture();
 try{
  const original='keep-queue-original';fs.writeFileSync(f.file,original);
  const copy=fs.copyFileSync;fs.copyFileSync=()=>{throw Error('backup failed');};
  let store;try{store=createFishingQueueStore({file:f.file,now:()=>12345});store.load();}finally{fs.copyFileSync=copy;}
  assert.equal(store.save([{id:'fish-1',name:'Viewer',platform:'twitch'}]).ok,false);
  assert.equal(fs.readFileSync(f.file,'utf8'),original);
 }finally{f.cleanup();}
});

test('does not overwrite corrupted queue when recovery backup fails',()=>{
 const f=fixture();
 try{
  const original='keep-queue-original';fs.writeFileSync(f.file,original);
  const copy=fs.copyFileSync;fs.copyFileSync=()=>{throw Error('backup failed');};
  let store;try{store=createFishingQueueStore({file:f.file,now:()=>12345});store.load();}finally{fs.copyFileSync=copy;}
  assert.equal(store.save([{id:'fish-1',name:'Viewer',platform:'twitch'}]).ok,false);
  assert.equal(fs.readFileSync(f.file,'utf8'),original);
 }finally{f.cleanup();}
});
