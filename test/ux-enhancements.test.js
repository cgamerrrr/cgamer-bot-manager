'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const source=fs.readFileSync(path.join(__dirname,'../renderer/ux-enhancements.js'),'utf8');
const pages=['overview','bot','analytics','platforms','fishing','multichat','commands','automation','translations','events','logs','settings','admin'];
function setup(saved=''){
 const dom=new JSDOM('<!doctype html><body>'+pages.map(name=>'<section id="page-'+name+'"></section>').join('')+'<button class="nav" data-page="bot"></button><button class="nav" data-page="analytics"></button><button class="nav" data-page="fishing"></button><button class="nav" data-page="admin"></button><input id="editor"></body>',{runScripts:'outside-only',url:'https://cgamer.local/'});
 const w=dom.window;w.localStorage.setItem('cgamer:last-page:v1',saved);
 const shown=[];w.showPage=name=>shown.push(name);w.document.querySelector('[data-page="bot"]').addEventListener('click',()=>w.showPage('bot'));w.eval(source);
 return {dom,w,shown};
}
test('workspace restores the last valid page and persists navigation',()=>{
 const {w,shown}=setup('events');
 assert.deepEqual(shown,['events']);
 w.document.querySelector('[data-page="bot"]').click();
 assert.equal(w.localStorage.getItem('cgamer:last-page:v1'),'bot');
 w.showPage('commands');
 assert.equal(w.localStorage.getItem('cgamer:last-page:v1'),'commands');
});
test('all existing workspace pages, including analytics, fishing and admin, can be restored',()=>{
 for(const page of ['analytics','fishing','admin']){
  const {w,shown}=setup(page);
  assert.deepEqual(shown,[page]);
  assert.equal(w.localStorage.getItem('cgamer:last-page:v1'),page);
 }
});
test('keyboard shortcuts keep their original destinations and do not steal input focus',()=>{
 const {w,shown}=setup();
 const event=()=>new w.KeyboardEvent('keydown',{key:'3',ctrlKey:true,altKey:true,bubbles:true,cancelable:true});
 w.document.body.dispatchEvent(event());
 assert.deepEqual(shown,['platforms']);
 w.document.getElementById('editor').dispatchEvent(event());
 assert.deepEqual(shown,['platforms']);
 assert.equal(w.localStorage.getItem('cgamer:last-page:v1'),'platforms');
});
test('pages without a legacy shortcut still persist when opened',()=>{
 const {w}=setup();
 w.showPage('fishing');
 assert.equal(w.localStorage.getItem('cgamer:last-page:v1'),'fishing');
 const nav=w.document.querySelector('[data-page="admin"]');
 assert.equal(nav.hasAttribute('aria-keyshortcuts'),false);
});
test('invalid saved pages are ignored',()=>{
 const {shown}=setup('missing');
 assert.deepEqual(shown,[]);
});
