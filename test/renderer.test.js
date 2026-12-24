'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const {preferences}=require('../data-safety');
const dir=path.resolve(__dirname,'../renderer');
test('renderer initializes, quick toggles synchronize, diagnostics and backup work with mocked IPC',async()=>{
 const dom=new JSDOM(fs.readFileSync(path.join(dir,'index.html'),'utf8'),{runScripts:'outside-only'}),w=dom.window;
 const settings=preferences({botUsername:'demo_bot',twitchChannel:'demo',timers:[{text:'Example',minutes:2,minMessages:3,activityWindow:5,enabled:true}]});
 let patches=[],backups=0;const data={version:'1.4.0',status:{running:false,twitchChannel:'demo',botUsername:'demo_bot',connectionState:'stopped'},update:{status:'dev'},settings,metrics:{},faults:[],languages:[{code:'ru',name:'Русский'}],logs:[{id:1,time:'2026-12-23T10:00:00Z',level:'info',message:'Сохранённое событие'}],translations:[]};
 const mock={initial:async()=>data,quickSettings:async v=>{patches.push(v);return {ok:true,value:Object.values(v)[0],message:'OK'};},twitchDiagnostic:async()=>({ok:true,result:{token:{ok:true,message:'Токен действителен.',expiresIn:3600},state:'connected',joined:true,latency:42,advice:'OK',checkedAt:new Date().toISOString()}}),settingsBackup:async()=>{backups++;return {ok:true,message:'OK'};}};
 w.cgamer=new Proxy(mock,{get:(o,k)=>o[k]||(()=>{})});
 const wait=()=>new Promise(r=>setImmediate(r)), $=id=>w.document.getElementById(id);
 try{
  w.eval(fs.readFileSync(path.join(dir,'app.js'),'utf8'));await wait();
  assert.equal($('appVersion').textContent,'Версия 1.4.0');assert.equal($('quickTranslationEnabled').disabled,false);
  $('quickTranslationEnabled').click();await wait();
  assert.equal(patches.length,1);assert.equal(patches[0].translationEnabled,true);assert.equal($('translationEnabled').checked,true);assert.match($('translationStatus').textContent,/включён/);
  $('quickCommandsEnabled').click();await wait();assert.equal(patches[1].commandsEnabled,false);
  $('runDiagnostic').click();await wait();assert.match($('diagnosticResult').textContent,/42 мс/);
  $('settingsBackup').click();await wait();assert.equal(backups,1);
  assert.equal(w.document.querySelector('[data-field=activityWindow]').value,'5');
  assert.match($('allLogs').textContent,/Сохранённое событие/);
  $('clearLogs').click();assert.doesNotMatch($('allLogs').textContent,/Сохранённое событие/);
 }finally{w.close();}
});
