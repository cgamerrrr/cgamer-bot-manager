'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const source=fs.readFileSync(path.join(__dirname,'../renderer/ux-enhancements.js'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'../renderer/index.html'),'utf8');
const appDom=new JSDOM(html);
const appDocument=appDom.window.document;
const pages=[...appDocument.querySelectorAll('.nav[data-page]')].map(button=>button.dataset.page);
function setup(saved=''){
 const dom=new JSDOM('<!doctype html><body>'+pages.map(name=>'<section id="page-'+name+'"></section>').join('')+'<button class="nav" data-page="bot"></button><input id="editor"></body>',{runScripts:'outside-only',url:'https://cgamer.local/'});
 const w=dom.window;w.localStorage.setItem('cgamer:last-page:v1',saved);
 const shown=[];w.showPage=name=>shown.push(name);w.document.querySelector('[data-page="bot"]').addEventListener('click',()=>w.showPage('bot'));w.eval(source);
 return {dom,w,shown};
}
test('every sidebar destination has a matching page and can be restored',()=>{
 assert.equal(pages.length,13,'update the expected navigation count when adding a workspace page');
 assert.equal(new Set(pages).size,pages.length,'sidebar page identifiers must be unique');
 for(const page of pages){
  assert.ok(appDocument.getElementById('page-'+page),`missing page section for sidebar destination: ${page}`);
  const {w,shown}=setup(page);
  assert.deepEqual(shown,[page],`failed to restore ${page}`);
  assert.equal(w.localStorage.getItem('cgamer:last-page:v1'),page);
 }
});
test('workspace persists navigation after a page switch',()=>{
 const {w,shown}=setup('events');
 assert.deepEqual(shown,['events']);
 w.document.querySelector('[data-page="bot"]').click();
 assert.equal(w.localStorage.getItem('cgamer:last-page:v1'),'bot');
 w.showPage('commands');
 assert.equal(w.localStorage.getItem('cgamer:last-page:v1'),'commands');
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
test('pages without a legacy shortcut do not receive an invented shortcut',()=>{
 const {w}=setup();
 const nav=appDocument.querySelector('.nav[data-page="admin"]');
 assert.ok(nav,'admin navigation entry must exist');
 const testDom=new JSDOM('<!doctype html><body>'+pages.map(name=>'<section id="page-'+name+'"></section>').join('')+[...appDocument.querySelectorAll('.nav[data-page]')].map(button=>'<button class="nav" data-page="'+button.dataset.page+'">'+button.textContent+'</button>').join('')+'</body>',{runScripts:'outside-only',url:'https://cgamer.local/'});
 testDom.window.showPage=()=>{};
 testDom.window.eval(source);
 assert.equal(testDom.window.document.querySelector('.nav[data-page="admin"]').hasAttribute('aria-keyshortcuts'),false);
 assert.equal(w.localStorage.getItem('cgamer:last-page:v1'),'');
});
test('invalid saved pages are ignored',()=>{
 const {shown}=setup('missing');
 assert.deepEqual(shown,[]);
});
