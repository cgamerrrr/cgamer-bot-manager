'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const {mount}=require('../renderer/notification-center');
const {normalizeScale}=require('../fishing-game/catch-card');

test('notification panel displays updates, opens events and closes with Escape',()=>{
 const dom=new JSDOM('<div class="top-right"></div><button id="managerEventMarkAllRead"></button>',{url:'https://example.test'});
 const w=dom.window,d=w.document;let opened=0,all=0,page='';
 w.notificationPreview=()=>({unread:1,items:[{id:7,summary:'Подписка',time:'2026-12-30T12:00:00Z'}]});
 w.openNotification=id=>opened=id;w.showPage=id=>page=id;
 d.getElementById('managerEventMarkAllRead').onclick=()=>all++;
 try{
  mount(w);const trigger=d.getElementById('notificationCenterButton'),panel=d.getElementById('notificationCenterPanel');
  assert.equal(panel.parentElement,d.body);
  trigger.getBoundingClientRect=()=>({left:12,top:20,bottom:56});
  trigger.click();assert.equal(panel.hidden,false);
  assert.equal(panel.style.left,'12px');assert.equal(panel.style.top,'65px');
  panel.querySelector('.notification-item').click();assert.equal(opened,7);assert.equal(panel.hidden,true);
  trigger.click();panel.querySelector('.notification-read-all').click();assert.equal(all,1);
  w.dispatchEvent(new w.CustomEvent('cgamer-notifications-changed',{detail:{unread:0,items:[]}}));
  assert.equal(panel.querySelector('.notification-read-all').disabled,true);
  d.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape'}));assert.equal(panel.hidden,true);
  trigger.click();panel.querySelector('.notification-open-all').click();assert.equal(page,'events');
 }finally{w.close();}
});

test('OBS card scale accepts supported sizes and defaults to normal',()=>{
 for(const size of [0.8,1,1.25,1.5])assert.equal(normalizeScale(String(size)),size);
 for(const size of [undefined,0,100,'invalid'])assert.equal(normalizeScale(size),1);
});
