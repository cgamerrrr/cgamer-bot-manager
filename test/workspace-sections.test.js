'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
test('bot, platform, translation and application controls have dedicated sections',()=>{
 const dom=new JSDOM(fs.readFileSync(path.join(__dirname,'../renderer/index.html'),'utf8'));
 const d=dom.window.document;
 try{
  for(const [id,page] of Object.entries({
   botUsername:'bot',twitchDeviceConnect:'bot',saveTwitchSetup:'bot',autoReconnect:'bot',
   autoStartBot:'bot',autoRestartBot:'bot',eventSubAccountSelect:'bot',
   kickConnect:'platforms',translationEnabled:'bot',translationProvider:'bot',
   uiDensity:'settings',launchAtLogin:'settings',updateChannel:'settings'
  })){
   assert.equal(d.querySelectorAll('#'+id).length,1,id);
   assert.equal(d.getElementById(id).closest('.page')?.id,'page-'+page,id);
  }
  for(const button of d.querySelectorAll('[data-twitch-section]')){
   assert.equal(d.getElementById(button.dataset.twitchSection)?.closest('.page')?.id,'page-bot');
  }
 }finally{dom.window.close();}
});
