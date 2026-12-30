'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const source=fs.readFileSync(path.join(__dirname,'../renderer/ux-enhancements.js'),'utf8');
function setup(saved=''){
 const dom=new JSDOM('<!doctype html><body>'+['overview','bot','platforms','multichat','commands','automation','translations','events','logs','settings'].concat(['fishing','analytics','admin']).map(name=>'<section id="page-'+name+'"></section><button class="nav" data-page="'+name+'"></button>').join('')+'<button class="nav" data-page="bot"></button><input id="editor"></body>',{runScripts:'outside-only',url:'https://cgamer.local/'});
 const w=dom.window;w.localStorage.setItem('cgamer:last-page:v1',saved);
 const shown=[];w.showPage=name=>shown.push(name);w.document.querySelector('.nav').addEventListener('click',()=>w.showPage('bot'));w.eval(source);
 return {dom,w,shown};
}
test('workspace restores the last valid page and persists navigation',()=>{
 const {w,shown}=setup('events');
 assert.deepEqual(shown,['events']);
 w.document.querySelector('.nav').click();
 assert.equal(w.localStorage.getItem('cgamer:last-page:v1'),'bot');
 w.showPage('commands');
 assert.equal(w.localStorage.getItem('cgamer:last-page:v1'),'commands');
});
test('keyboard shortcuts switch pages but do not steal input focus',()=>{
 const {w,shown}=setup();
 const event=()=>new w.KeyboardEvent('keydown',{key:'3',ctrlKey:true,altKey:true,bubbles:true,cancelable:true});
 w.document.body.dispatchEvent(event());
 assert.deepEqual(shown,['platforms']);
 w.document.getElementById('editor').dispatchEvent(event());
 assert.deepEqual(shown,['platforms']);
 assert.equal(w.localStorage.getItem('cgamer:last-page:v1'),'platforms');
});
test('invalid saved pages are ignored',()=>{
 const {shown}=setup('missing');
 assert.deepEqual(shown,[]);
});

test('all sidebar pages restore and recent pages are bounded and deduplicated',()=>{
 const {w,shown}=setup('fishing');
 assert.deepEqual(shown,['fishing']);
 for(const page of ['analytics','admin','settings','logs','fishing','analytics'])w.showPage(page);
 assert.deepEqual(Array.from(w.cgamerRecentPages()),['analytics','fishing','logs','settings','admin']);
});
test('invalid navigation does not replace saved preferences',()=>{
 const {w}=setup('admin');
 w.showPage('missing');
 assert.equal(w.localStorage.getItem('cgamer:last-page:v1'),'admin');
});
