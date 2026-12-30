'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const {clampBounds,defaultBounds}=require('../fishing-game/widget-bounds');
const primary={x:0,y:0,width:1920,height:1040};
const left={x:-1280,y:0,width:1280,height:984};
test('widget defaults and saved bounds stay inside available displays',()=>{
 assert.deepEqual(defaultBounds(primary),{x:1256,y:656,width:640,height:360});
 assert.deepEqual(clampBounds({x:-1200,y:30,width:600,height:340},[primary,left]),{x:-1200,y:30,width:600,height:340});
 assert.deepEqual(clampBounds({x:4000,y:3000,width:5000,height:3000},[primary]),primary);
 assert.deepEqual(clampBounds({x:-100,y:-100,width:1,height:1},[primary]),{x:0,y:0,width:320,height:200});
 assert.deepEqual(clampBounds(null,[{x:20,y:30,width:250,height:160}]),{x:20,y:30,width:250,height:160});
});
test('overlay renders live leaderboard safely and switches widget controls',async()=>{
 const html=fs.readFileSync(path.join(__dirname,'../fishing-game/overlay.html'),'utf8');
 const dom=new JSDOM(html,{url:'https://example.test/',runScripts:'outside-only'});
 const {window}=dom;let statsListener,widgetListener;const actions=[];
 window.cgamer={
  onFishingStats:fn=>{statsListener=fn;},onFishingWidget:fn=>{widgetListener=fn;},
  fishingStatsGet:async()=>({stats:{leaderboard:[]}}),
  fishingWidgetGet:async()=>({state:{enabled:false,locked:false}}),
  fishingWidgetAction:async action=>{actions.push(action);return {state:{enabled:true,locked:false}};}
 };
 window.eval(fs.readFileSync(path.join(__dirname,'../fishing-game/widget-ui.js'),'utf8'));
 await new Promise(resolve=>setTimeout(resolve,0));
 statsListener({leaderboard:[{username:'<b>Рыбак</b>',points:12,catches:4}]});
 const list=window.document.getElementById('overlayLeaderboard');
 assert.match(list.textContent,/<b>Рыбак<\/b>/);
 assert.equal(list.querySelectorAll('b').length,1);
 widgetListener({enabled:true,locked:false});
 assert.equal(window.document.documentElement.classList.contains('widget-mode'),true);
 window.document.getElementById('toggleTop').click();
 assert.equal(list.hidden,true);
 window.document.getElementById('widgetLock').click();
 assert.deepEqual(actions,['lock']);
 dom.window.close();
});
test('window controls minimize and toggle the on-top preference',async()=>{
 const html=fs.readFileSync(path.join(__dirname,'../fishing-game/overlay.html'),'utf8');
 const dom=new JSDOM(html,{url:'https://example.test/',runScripts:'outside-only'});
 const {window}=dom,actions=[];let update;
 window.cgamer={
  onFishingWidget:fn=>{update=fn;},
  fishingWindowAction:async action=>{actions.push(action);return {ok:true,state:{enabled:false,pinned:action==='pin'}};}
 };
 window.eval(fs.readFileSync(path.join(__dirname,'../fishing-game/widget-ui.js'),'utf8'));
 update({enabled:false,pinned:true});
 window.document.getElementById('widgetPin').click();
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(window.document.getElementById('widgetPin').getAttribute('aria-pressed'),'false');
 window.document.getElementById('widgetMinimize').click();
 assert.deepEqual(actions,['unpin','minimize']);
 dom.window.close();
});
