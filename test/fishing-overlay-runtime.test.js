'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const dir=path.join(__dirname,'../fishing-game');
function setup(){
 const dom=new JSDOM(fs.readFileSync(path.join(dir,'overlay.html'),'utf8'),{runScripts:'outside-only',url:'https://cgamer.local/'});
 const w=dom.window,timers=new Map(),calls=[],demoResults=[];let next=0,settings,queueAction,demo;
 w.HTMLCanvasElement.prototype.getContext=()=>new Proxy({},{get:(o,k)=>o[k]||(()=>{}),set:(o,k,v)=>(o[k]=v,true)});
 w.requestAnimationFrame=()=>0;w.setInterval=()=>0;
 w.setTimeout=(fn,delay)=>{const id=++next;timers.set(id,{fn,delay});return id;};
 w.clearTimeout=id=>timers.delete(id);
 w.cgamer={onFishingSettings:fn=>settings=fn,onFishingQueueAction:fn=>queueAction=fn,onFishingDemoCast:fn=>demo=fn,fishingDemoResult:v=>demoResults.push(v),
  fishingRecordCatch:async data=>{calls.push(data);return {ok:true};},fishingQueueUpdate:()=>{}};
 w.eval(fs.readFileSync(path.join(dir,'game-engine.js'),'utf8'));
 w.eval(fs.readFileSync(path.join(dir,'catch-card.js'),'utf8'));
 w.eval(fs.readFileSync(path.join(dir,'overlay.js'),'utf8'));
 const cast=name=>w.dispatchEvent(new w.MessageEvent('message',{data:{type:'cgamer-fishing-cast',name}}));
 const run=delay=>{const entry=[...timers].find(([,t])=>t.delay===delay);assert.ok(entry,'missing timer '+delay);timers.delete(entry[0]);return entry[1].fn();};
 return {dom,w,calls,demoResults,demo:name=>demo(name),cast,run,settings:value=>settings(value),action:value=>queueAction(value),timers};
}
test('overlay runs automatic catches, pauses the next cast and resumes',async()=>{
 const x=setup();try{
  x.cast('one');x.cast('two');x.action('pause-queue');
  x.run(2600);x.run(1600);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(x.calls.length,1);assert.equal(x.calls[0].username,'one');
  assert.match(x.w.document.querySelector('#catchToast .catch-who').textContent,/@one/);
  assert.equal(x.w.document.getElementById('catchToast').classList.contains('show'),true);
  x.run(1500);assert.match(x.w.document.getElementById('queueCount').textContent,/1/);
  x.action('resume-queue');x.run(2600);x.run(1600);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(x.calls.length,2);assert.equal(x.calls[1].username,'two');
 }finally{x.dom.window.close();}
});
test('test cast works in manual mode without saving a real catch',async()=>{
 const x=setup();try{
  x.settings({autoCatch:false});x.demo('Тестовый зритель');
  x.run(2600);x.run(1600);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(x.calls.length,0);assert.equal(x.demoResults.length,1);
  assert.match(x.w.document.getElementById('catchToast').textContent,/Тестовый зритель/);
  x.run(1500);x.demo('Тестовый зритель');x.run(2600);x.run(1600);
  await new Promise(resolve=>setImmediate(resolve));assert.equal(x.demoResults.length,2);
 }finally{x.dom.window.close();}
});
test('weather selection and manual mode are applied to the running overlay',async()=>{
 const x=setup();try{
  x.settings({weatherMode:'rain',autoCatch:false});
  assert.equal(x.w.document.querySelector('.scene').dataset.weather,'rain');
  x.cast('one');x.run(2600);x.run(1600);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(x.calls.length,0);
  x.settings({weatherMode:'night'});assert.equal(x.w.document.querySelector('.scene').dataset.weather,'night');
 }finally{x.dom.window.close();}
});
test('both Russian fishing commands join the visual queue',()=>{
 const x=setup();try{
  for(const [username,text] of [['one','!рыбалка'],['two','!рыба']]){
   x.w.dispatchEvent(new x.w.MessageEvent('message',{data:{type:'cgamer-fishing-chat',message:{platform:'twitch',username,text}}}));
  }
  assert.match(x.w.document.getElementById('queueCount').textContent,/2/);
  assert.equal(x.w.document.querySelector('.scene').dataset.phase,'casting');
 }finally{x.dom.window.close();}
});
