'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {renderTemplate,createAutomation,normalizeAutomation}=require('../automation');
const {quickPatch,safePreferences,backupSettings,loadLogs,saveLogs,diagnosis,restoreProfiles}=require('../manager-resilience');
const {readJson,importPreferences,redact}=require('../data-safety');
test('templates substitute variables once, preserve unsupported placeholders, guard chat commands',()=>{
 assert.equal(renderTemplate('@{user} #{channel} {arg1} {args} {uptime} {other}',{user:'viewer',channel:'stream',args:['{user}','two'],uptime:3720000}),'@viewer #stream {user} {user} two 1ч 2м {other}');
 assert.equal(renderTemplate('{args}',{args:['/ban','someone']}),'');
 assert.equal(renderTemplate('{arg1}',{args:['.ban']}),'');
 assert.equal(renderTemplate('Hello {arg2}',{args:['x']}),'Hello');
});
test('commands quick switch covers built-in and custom; does not reset unrelated timer',()=>{
 let time=0;const sent=[];const config={customCommands:[{name:'!hello',reply:'Hi {arg1}'}],timers:[{enabled:true,text:'Test {channel}',minutes:2,minMessages:0}]};
 const a=createAutomation({now:()=>time,initial:config,channel:'stream',send:x=>sent.push(x)});
 a.setOnline(true);time=100000;a.configure({...config,commandsEnabled:false});assert.equal(a.command('!hello','v',{},['a']),true);assert.equal(a.permits('!help',{},'v'),false);
 time=120000;a.tick();assert.deepEqual(sent,['Test stream']);
 a.configure(config);a.command('!hello','v',{},['a']);assert.equal(sent.at(-1),'Hi a');
});
test('timers require fresh accepted activity; stale, commands and spam do not count',()=>{
 let time=0;const sent=[];const a=createAutomation({now:()=>time,send:x=>sent.push(x),initial:{antiSpam:true,timers:[{enabled:true,text:'Timer',minutes:2,minMessages:2,activityWindow:1}]}});
 a.setOnline(true);a.chat('a','old',{});a.chat('b','old',{});time=120000;a.chat('a','!help',{});a.chat('a','fresh',{});a.chat('a','fresh',{});a.tick();assert.deepEqual(sent,[]);
 a.chat('b','new',{});a.tick();assert.deepEqual(sent,['Timer']);time+=120000;a.tick();assert.equal(sent.length,1);
 a.setOnline(false);a.setOnline(true);time+=120000;a.tick();assert.equal(sent.length,1);
});
test('timer counts only accepted messages and avoids repeat on failed delivery',async()=>{
 let time=0;let calls=0;const counts=[];const a=createAutomation({now:()=>time,send:async()=>{calls++;return false;},record:k=>counts.push(k),initial:{timers:[{enabled:true,text:'x',minutes:2,minMessages:0}]}});
 a.setOnline(true);time=120000;a.tick();a.tick();await new Promise(r=>setImmediate(r));assert.equal(calls,1);assert.ok(!counts.includes('timers'));a.tick();assert.equal(calls,1);
});
test('timer settings migrate safely from 1.3.0',()=>{
 const a=normalizeAutomation({timers:[{text:'x',minutes:2,enabled:true}]});assert.equal(a.timers[0].activityWindow,5);assert.equal(a.commandsEnabled,true);assert.equal(a.timersEnabled,true);
});
test('quick patch permits only one known boolean, blocks secret and prototype fields',()=>{
 assert.deepEqual(quickPatch({translationEnabled:false}),{translationEnabled:false});
 for(const value of [{commandsEnabled:'false'},{oauth:'secret'},{commandsEnabled:true,timersEnabled:true},JSON.parse('{"__proto__":true}'),null])assert.throws(()=>quickPatch(value));
});
test('settings backups and logs retain only bounded, validated data and redact credentials',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-resilience-'));
 try{
  const settings={oauthEncrypted:'cipher',providerKeys:{deepl:'encrypted'},customCommands:[{name:'!test',reply:'hello oauth:abc123 key-1234'}]};
  const payload=safePreferences(settings,['key-1234']);const raw=JSON.stringify(payload);for(const secret of ['cipher','encrypted','abc123','key-1234'])assert.ok(!raw.includes(secret));
  assert.equal(importPreferences(payload).customCommands[0].name,'!test');
  let file;for(let i=0;i<9;i++)file=backupSettings(dir,settings,['key-1234'],1700000000000+i*1000);
  assert.equal(fs.readdirSync(path.dirname(file)).length,7);assert.deepEqual(readJson(file),payload);
  file=path.join(dir,'events.json');const entries=Array.from({length:2005},(_,i)=>({time:new Date(1700000000000+i).toISOString(),level:'info',message:'oauth:abc123 https://host/?api_key=private key-1234'}));
  saveLogs(file,entries,['key-1234']);const loaded=loadLogs(file);assert.equal(loaded.length,2000);assert.equal(loaded[0].id,1);assert.equal(loaded.at(-1).id,2000);assert.ok(!JSON.stringify(loaded).match(/abc123|private|key-1234/));
  fs.writeFileSync(file,'bad');
  assert.deepEqual(loadLogs(file),[]);
  const recovery=fs.readdirSync(dir).find(name=>name.startsWith('events.json.recovery-'));
  assert.ok(recovery);
  assert.equal(fs.readFileSync(path.join(dir,recovery),'utf8'),'bad');
  const blockedFile=path.join(dir,'blocked-events.json');
  fs.writeFileSync(blockedFile,'{broken');
  const copy=fs.copyFileSync;fs.copyFileSync=()=>{throw Error('simulated backup failure');};
  try{assert.throws(()=>loadLogs(blockedFile),error=>error.writeBlocked===true);}
  finally{fs.copyFileSync=copy;}
  assert.equal(fs.readFileSync(blockedFile,'utf8'),'{broken');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('Twitch diagnostics distinguish token validity, socket connection and confirmed chat join',()=>{
 const token={ok:true,message:'valid',expiresIn:120};
 assert.equal(diagnosis(token,{connectionState:'connected'},{latency:33},false).joined,false);
 assert.equal(diagnosis(token,{connectionState:'connected'},{latency:33},true).latency,33);
 assert.equal(diagnosis(token,{connectionState:'disconnected'},{latency:33},true).latency,null);
 assert.equal(diagnosis({ok:false,invalid:true,message:'expired'},{connectionState:'connected'},{},true).advice,'expired');
});

test('profile restore validates source and preserves the previous valid profile file',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-restore-'));
 try{
  const source=path.join(dir,'source.json'),destination=path.join(dir,'fish_data.json'),backups=path.join(dir,'backups');
  const previous={viewer:{level:3,xp:25,coins:10}},next={viewer:{level:4,xp:40,coins:15}};
  fs.writeFileSync(source,JSON.stringify(next));fs.writeFileSync(destination,JSON.stringify(previous));
  const result=restoreProfiles({sourceFile:source,destinationFile:destination,backupDir:backups,now:1700000000000});
  assert.equal(result.restored,true);assert.deepEqual(readJson(destination),next);assert.ok(result.backupFile);
  assert.deepEqual(readJson(result.backupFile),previous);
  fs.writeFileSync(source,JSON.stringify({bad:{level:-1}}));
  assert.throws(()=>restoreProfiles({sourceFile:source,destinationFile:destination,backupDir:backups,now:1700000001000}));
  assert.deepEqual(readJson(destination),next);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('profile restore quarantines a corrupt current file before replacing it',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-restore-corrupt-'));
 try{
  const source=path.join(dir,'source.json'),destination=path.join(dir,'fish_data.json'),backups=path.join(dir,'backups');
  const next={viewer:{level:1,xp:0,coins:0}};
  fs.writeFileSync(source,JSON.stringify(next));fs.writeFileSync(destination,'{broken');
  const result=restoreProfiles({sourceFile:source,destinationFile:destination,backupDir:backups,now:1700000000000});
  assert.deepEqual(readJson(destination),next);assert.match(fs.readFileSync(result.backupFile,'utf8'),/broken/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('redacts credentials in JSON, query strings, camelCase settings and authorization headers',()=>{
 const samples=[
  '{"access_token":"access-secret","refresh_token":"refresh-secret","client_secret":"client-secret"}',
  'refreshToken=camel-refresh-secret&apiKey=camel-api-secret',
  'Authorization: Bearer header-secret',
  'https://example.test/?token=query-secret'
 ];
 const output=samples.map(value=>redact(value)).join(' ');
 for(const secret of ['access-secret','refresh-secret','client-secret','camel-refresh-secret','camel-api-secret','header-secret','query-secret'])assert.ok(!output.includes(secret),'secret leaked: '+secret);
 assert.equal(redact('ordinary message without credentials'),'ordinary message without credentials');
});

test('profile restore keeps only the seven newest recovery copies',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-restore-retention-'));
 try{
  const source=path.join(dir,'source.json'),destination=path.join(dir,'fish_data.json'),backups=path.join(dir,'backups');
  fs.writeFileSync(source,JSON.stringify({viewer:{level:1,xp:0,coins:0}}));
  fs.writeFileSync(destination,JSON.stringify({viewer:{level:0,xp:0,coins:0}}));
  for(let i=0;i<9;i++)restoreProfiles({sourceFile:source,destinationFile:destination,backupDir:backups,now:1700000000000+i*1000});
  const retained=fs.readdirSync(backups).filter(name=>/^fish_data-(?:before-restore|corrupt)-.*\.json$/.test(name));
  assert.equal(retained.length,7);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
