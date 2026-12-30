'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const script=fs.readFileSync(path.join(__dirname,'../renderer/display-preferences.js'),'utf8');
test('display preferences apply, persist and reset independently',()=>{
 const dom=new JSDOM('<section id="page-settings"><section class="appearance-builder"></section></section>',{url:'https://localhost',runScripts:'outside-only'});
 const w=dom.window,root=w.document.documentElement;
 let change;
 const media={matches:true,addEventListener:(_,fn)=>change=fn};
 w.matchMedia=()=>media;
 try{
  w.eval(script);
  assert.equal(root.dataset.displayMotion,'reduced');
  const text=w.document.getElementById('displayTextSize'),motion=w.document.getElementById('displayMotion');
  text.value='larger';text.dispatchEvent(new w.Event('change'));
  motion.value='full';motion.dispatchEvent(new w.Event('change'));
  assert.equal(root.dataset.displayText,'larger');
  assert.equal(root.dataset.displayMotion,'full');
  assert.deepEqual(JSON.parse(w.localStorage.getItem('cgamer.displayPreferences')),{motion:'full',text:'larger'});
  w.document.getElementById('resetDisplayPreferences').click();
  assert.equal(root.dataset.displayText,'normal');
  media.matches=false;change();
  assert.equal(root.dataset.displayMotion,'full');
 }finally{w.close();}
});
