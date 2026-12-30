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

test('rejects prototype-sensitive IDs in custom fish catalog',()=>{
 const settings=normalizeFishingSettings({customFish:[
  {id:'__proto__',displayName:'Unsafe A',emoji:'🐟',rarity:'Обычная',points:1},
  {id:'prototype',displayName:'Unsafe B',emoji:'🐟',rarity:'Обычная',points:1},
  {id:'constructor',displayName:'Unsafe C',emoji:'🐟',rarity:'Обычная',points:1},
  {id:'safe_fish',displayName:'Безопасная',emoji:'🐠',rarity:'Редкая',points:4}
 ]});
 assert.deepEqual(settings.customFish.map(fish=>fish.id),['safe_fish']);
 assert.equal(Object.hasOwn(settings.fishCatalog,'__proto__'),false);
});

test('game mode and custom catch artwork are normalized',()=>{
 const image='data:image/png;base64,iVBORw0KGgo=';
 const settings=normalizeFishingSettings({autoCatch:false,weatherMode:'rain',customFish:[{id:'test',displayName:'Тест',image}]});
 assert.equal(settings.autoCatch,false);assert.equal(settings.weatherMode,'rain');assert.equal(settings.customFish[0].image,image);
 assert.equal(normalizeFishingSettings({weatherMode:'unknown'}).weatherMode,'auto');
 assert.equal(normalizeFishingSettings({customFish:[{id:'test',displayName:'Тест',image:'invalid'}]}).customFish[0].image,undefined);
});

test('all live fishing aliases and the configured command start the game',()=>{
 const {isFishingJoinCommand}=require('../fishing-settings');
 for(const command of ['!рыбалка',' !РЫБА ','!fish now','!ловить']){
  assert.equal(isFishingJoinCommand(command,{command:'!ловить'}),true,command);
 }
 assert.equal(isFishingJoinCommand('!рыбалка_монеты'),false);
 assert.equal(isFishingJoinCommand('!рыбалкой'),false);
 assert.equal(isFishingJoinCommand('!cast'),false);
 assert.equal(isFishingJoinCommand('!cast',{command:'!cast'}),true);
});
