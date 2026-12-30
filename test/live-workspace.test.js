'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const {normalizeLayout,moveWidget,createHistory,mount}=require('../renderer/live-workspace');

test('navigation history branches and stays bounded',()=>{
 const h=createHistory();h.visit('bot');h.visit('fishing');
 assert.equal(h.back(),'bot');assert.equal(h.forward(),'fishing');
 h.back();h.visit('analytics');assert.equal(h.canForward,false);
 for(let i=0;i<100;i++)h.visit('page'+i);
 let count=0;while(h.back()!==null)count++;
 assert.equal(count,49);
});

test('layouts keep known widgets once and move within bounds',()=>{
 const layout=normalizeLayout({order:['activity','bad','activity'],hidden:['control','bad','control']});
 assert.equal(layout.order[0],'activity');assert.equal(layout.order.length,5);
 assert.deepEqual(layout.hidden,['control']);
 assert.equal(moveWidget(layout,'activity',1).order[1],'activity');
 assert.deepEqual(moveWidget(layout,'activity',-1),layout);
});

test('live workspace switches, customizes and restores profiles',async()=>{
 const dom=new JSDOM('<section id="page-overview"><div class="welcome"></div><div id="setupPrompt"></div><div class="workspace-shortcuts"></div><div class="cards"></div><section class="dashboard-live-control"></section><section class="dashboard-platforms"></section><section class="dashboard-live"></section></section><button id="startBtn"></button>',{url:'https://example.test'});
 const w=dom.window,d=w.document;let starts=0;d.getElementById('startBtn').onclick=()=>starts++;
 w.cgamer={fishingObsGet:()=>Promise.resolve({ready:true})};
 try{
  mount(w);await new Promise(resolve=>setImmediate(resolve));
  const center=d.getElementById('liveWorkspace'),select=center.querySelector('select');
  assert.equal(center.querySelectorAll('.live-readiness-item')[2].textContent.includes('Сервер готов'),true);
  w.dispatchEvent(new w.CustomEvent('cgamer-runtime-status',{detail:{running:true,twitchConnected:true}}));
  assert.equal(center.querySelector('[data-live-action]').disabled,true);
  w.dispatchEvent(new w.CustomEvent('cgamer-runtime-status',{detail:{running:false}}));
  center.querySelector('[data-live-action]').click();assert.equal(starts,1);
  select.value='analytics';select.dispatchEvent(new w.Event('change'));
  assert.equal(d.querySelector('#page-overview .dashboard-live').nextElementSibling.className,'cards');
  center.querySelector('.live-layout-row input').click();
  assert.equal(d.querySelector('.dashboard-live').classList.contains('workspace-widget-hidden'),true);
  center.querySelector('.live-profile-controls input').value='Мой эфир';
  center.querySelector('.live-profile-controls button').click();
  assert.equal(select.selectedOptions[0].textContent,'Мой эфир');
  const saved=JSON.parse(w.localStorage.getItem('cgamer:live-workspace:v1'));
  assert.equal(saved.custom[saved.profile],'Мой эфир');
  center.querySelector('.live-delete-profile').click();assert.equal(select.value,'stream');
 }finally{w.close();}
});
