'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const {normalizePins,mount}=require('../renderer/workspace-menu');

test('pins exclude unknown and duplicate sections and respect the limit',()=>{
 assert.deepEqual(normalizePins(['bot','missing','bot','fishing'],['bot','fishing']),['bot','fishing']);
 assert.equal(normalizePins(Array.from({length:10},(_,i)=>String(i)),Array.from({length:10},(_,i)=>String(i))).length,8);
 assert.deepEqual(normalizePins(null,['bot']),[]);
});

test('workspace pins, compact menu and shortcuts work and persist',async()=>{
 const dom=new JSDOM('<aside class="sidebar"><div class="brand"></div><nav><button class="nav active" data-page="overview"><i></i><span>Главная</span></button><button class="nav" data-page="bot"><i></i><span>Бот</span></button><button class="nav" data-page="fishing"><i></i><span>Рыбалка</span></button></nav></aside><div class="top-right"></div><section id="page-overview"><div class="welcome"></div></section>',{url:'https://example.test'});
 const w=dom.window,d=w.document;
 w.showPage=id=>d.querySelectorAll('.nav').forEach(b=>b.classList.toggle('active',b.dataset.page===id));
 try{
  mount(w);mount(w);
  assert.equal(d.querySelectorAll('#workspaceMenuToggle').length,1);
  d.getElementById('workspaceMenuToggle').click();
  assert.equal(d.documentElement.classList.contains('workspace-compact'),true);
  assert.equal(JSON.parse(w.localStorage.getItem('cgamer:workspace-compact:v1')),true);
  d.getElementById('workspacePin').click();
  assert.ok(d.querySelector('.workspace-link[data-workspace-page="overview"]'));
  d.querySelector('.workspace-shortcut').click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(d.querySelector('.nav.active').dataset.page,'bot');
  assert.equal(d.getElementById('workspacePin').getAttribute('aria-pressed'),'true');
 }finally{w.close();}
});
