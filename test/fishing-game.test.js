'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {sanitizeName,isFishingCommand,chooseFish,createQueue}=require('../fishing-game/game-engine');
test('fishing commands are recognized without matching longer words',()=>{
 assert.equal(isFishingCommand('!рыбалка'),true);
 assert.equal(isFishingCommand('!FISH now'),true);
 assert.equal(isFishingCommand('!cast'),true);
 assert.equal(isFishingCommand('!fishing'),false);
 assert.equal(isFishingCommand('hello !fish'),false);
});
test('viewer names are sanitized and bounded',()=>{
 assert.equal(sanitizeName('@viewer'),'viewer');
 assert.equal(sanitizeName('<admin>'),'admin');
 assert.equal(sanitizeName('  '),'Рыбак');
 assert.equal(sanitizeName('x'.repeat(50)).length,24);
});
test('queue preserves order and rejects duplicate viewers',()=>{
 const queue=createQueue();
 assert.equal(queue.add('viewer1'),true);
 assert.equal(queue.add('viewer1'),false);
 assert.equal(queue.add('@viewer2'),true);
 assert.deepEqual(queue.list().map(x=>x.name),['viewer1','viewer2']);
 assert.equal(queue.next().name,'viewer1');
 assert.equal(queue.next().name,'viewer2');
 assert.equal(queue.next(),null);
});
test('fish rarity is selected deterministically from random roll',()=>{
 assert.equal(chooseFish(()=>0).rarity,'Легендарная');
 assert.equal(chooseFish(()=>.05).rarity,'Эпическая');
 assert.equal(chooseFish(()=>.2).rarity,'Редкая');
});

test('fishing redemption matching recognizes channel reward names',()=>{
 const {isFishingRedemption}=require('../fishing-game/game-engine');
 assert.equal(isFishingRedemption('Рыбалка'),true);
 assert.equal(isFishingRedemption('Fishing cast'),true);
 assert.equal(isFishingRedemption('Удочка для зрителя'),true);
 assert.equal(isFishingRedemption('Спасибо за стрим'),false);
});

test('fishing settings are normalized and bounded',()=>{
 const {normalizeFishingSettings}=require('../fishing-settings');
 assert.deepEqual(normalizeFishingSettings({bitsMinimum:0,cooldownSeconds:99999,command:'bad command',queueLimit:900}),{
  bitsMinimum:1,rewardKeywords:'рыбалка, fishing, удочка, cast',cooldownSeconds:3600,command:'!рыбалка',queueLimit:500
 });
});
test('fishing reward matching uses configured keywords',()=>{
 const {isFishingReward}=require('../fishing-settings');
 assert.equal(isFishingReward('Лови рыбку',{rewardKeywords:'рыбка, cast'}),true);
 assert.equal(isFishingReward('Большое спасибо',{rewardKeywords:'рыбалка, cast'}),false);
});
