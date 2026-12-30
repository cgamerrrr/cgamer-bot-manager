'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const {normalize,search,mount}=require('../renderer/settings-finder');
test('settings search normalizes Russian text and ranks titles before context',()=>{
 assert.equal(normalize('  Уведомлённые · Twitch  '),'уведомленные twitch');
 const entries=[{title:'Параметры',section:'Тема'},{title:'Тема',section:'Настройки'}];
 assert.deepEqual(search(entries,'тема'),[entries[1],entries[0]]);
 assert.deepEqual(search(entries,'нет такого'),[]);
});
test('settings finder opens the matching section and supports the shortcut',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../renderer/index.html'),'utf8');
 const dom=new JSDOM(html,{url:'https://localhost'}),w=dom.window,d=w.document;let page='';
 w.showPage=id=>{page=id;};
 try{
  mount(w);
  const input=d.getElementById('settingsSearch');
  d.dispatchEvent(new w.KeyboardEvent('keydown',{key:'F',ctrlKey:true,shiftKey:true,bubbles:true}));
  assert.equal(page,'settings');assert.equal(d.activeElement,input);
  input.value='Восстанавливать соединение Twitch';
  d.getElementById('findSetting').click();
  const result=d.querySelector('.settings-finder-result');assert.ok(result);
  result.click();assert.equal(page,'bot');assert.equal(d.activeElement.id,'autoReconnect');
  assert.equal(d.getElementById('settingsFinderResults').hidden,true);
 }finally{w.close();}
});
