'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {DEFAULTS,normalizeFishingSettings}=require('../fishing-settings');

test('all fishing participation triggers are enabled by default',()=>{
 const settings=normalizeFishingSettings();
 for(const key of ['enableChatCommands','enableChannelPoints','enableBits','enableSubscriptions','enableGiftSubscriptions']){
  assert.equal(settings[key],true,key);
  assert.equal(DEFAULTS[key],true,key);
 }
});

test('each participation trigger can be disabled independently',()=>{
 const settings=normalizeFishingSettings({
  enableChatCommands:false,
  enableChannelPoints:true,
  enableBits:false,
  enableSubscriptions:true,
  enableGiftSubscriptions:false
 });
 assert.deepEqual({
  chat:settings.enableChatCommands,
  points:settings.enableChannelPoints,
  bits:settings.enableBits,
  subs:settings.enableSubscriptions,
  gifts:settings.enableGiftSubscriptions
 },{chat:false,points:true,bits:false,subs:true,gifts:false});
});

test('legacy saved settings keep all new triggers enabled',()=>{
 const settings=normalizeFishingSettings({bitsMinimum:250,command:'!cast'});
 assert.equal(settings.bitsMinimum,250);
 assert.equal(settings.command,'!cast');
 assert.equal(settings.enableChatCommands,true);
 assert.equal(settings.enableChannelPoints,true);
 assert.equal(settings.enableBits,true);
 assert.equal(settings.enableSubscriptions,true);
 assert.equal(settings.enableGiftSubscriptions,true);
});

test('non-object settings do not disable default triggers',()=>{
 const settings=normalizeFishingSettings(null);
 assert.equal(settings.enableChatCommands,true);
 assert.equal(settings.enableGiftSubscriptions,true);
});
