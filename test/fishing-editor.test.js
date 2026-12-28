'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');

function createDom(){
 const names=['bitsMinimum','rewardKeywords','cooldownSeconds','command','queueLimit','castDurationMs','biteDurationMs','fishWeightPerch','fishWeightCrucian','fishWeightPike','fishWeightGolden','fishWeightMoon'];
 for(const id of ['Perch','Crucian','Pike','Golden','Moon'])for(const suffix of ['Name','Emoji','Rarity','Points'])names.push('fish'+suffix+id);
 const controls=names.map(name=>'<input name="'+name+'" value="'+(name.includes('Weight')?'10':'1')+'">').join('');
 return new JSDOM('<!doctype html><form id="fishingSettingsForm">'+controls+'<div id="customFishEditorList"></div><span id="customFishCount"></span><button id="addCustomFish" type="button">Add</button><button type="submit">Save</button></form><span id="fishingSaveStatus"></span>',{runScripts:'outside-only'});
}

test('visual custom fish editor adds, validates and saves fish without JSON input',async()=>{
 const dom=createDom();let saved=null;
 dom.window.cgamer={fishingSettingsGet:()=>Promise.resolve({settings:{customFish:[]}}),fishingSettingsSave:async value=>{saved=value;return {ok:true,settings:value};}};
 const script=fs.readFileSync(path.join(__dirname,'..','renderer','fishing-game.js'),'utf8');
 dom.window.eval(script);
 await new Promise(resolve=>setImmediate(resolve));
 const {document,Event}=dom.window;
 document.getElementById('addCustomFish').click();
 const row=document.querySelector('[data-custom-fish]');
 assert.ok(row,'new fish card should be rendered');
 const set=(name,value)=>{const input=row.querySelector('[data-field="'+name+'"]');input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));};
 set('id','abyssal');set('displayName','Бездна');set('emoji','🦑');
 set('rarity','Легендарная');set('points','27');set('weight','14');
 document.getElementById('fishingSettingsForm').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(saved.customFish.length,1);
 assert.equal(JSON.stringify(saved.customFish[0]),JSON.stringify({id:'abyssal',displayName:'Бездна',emoji:'🦑',rarity:'Легендарная',points:27,weight:14}));
 dom.window.close();
});

test('visual custom fish editor prevents duplicate IDs and supports removal',async()=>{
 const dom=createDom();
 dom.window.cgamer={fishingSettingsGet:()=>Promise.resolve({settings:{customFish:[]}}),fishingSettingsSave:async()=>{throw new Error('must not save');}};
 const script=fs.readFileSync(path.join(__dirname,'..','renderer','fishing-game.js'),'utf8');
 dom.window.eval(script);
 await new Promise(resolve=>setImmediate(resolve));
 const {document,Event}=dom.window;
 document.getElementById('addCustomFish').click();
 document.getElementById('addCustomFish').click();
 const rows=[...document.querySelectorAll('[data-custom-fish]')];
 assert.equal(rows.length,2);
 for(const row of rows){row.querySelector('[data-field="id"]').value='same';row.querySelector('[data-field="displayName"]').value='Рыба';}
 document.getElementById('fishingSettingsForm').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
 assert.match(document.getElementById('fishingSaveStatus').textContent,/уникальными/i);
 rows[0].querySelector('button').click();
 assert.equal(document.querySelectorAll('[data-custom-fish]').length,1);
 assert.equal(document.getElementById('customFishCount').textContent,'1 / 50');
 dom.window.close();
});
