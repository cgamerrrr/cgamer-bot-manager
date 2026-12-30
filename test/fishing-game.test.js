'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {sanitizeName,isFishingCommand,chooseFish,createQueue,viewerIdentityKey}=require('../fishing-game/game-engine');
test('fishing commands are recognized without matching longer words',()=>{
 assert.equal(isFishingCommand('!рыбалка'),true);
 assert.equal(isFishingCommand('!рыба'),true);
 assert.equal(isFishingCommand('!FISH now'),true);
 assert.equal(isFishingCommand('!cast'),false);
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
  autoCatch:true,weatherMode:'auto',enableChatCommands:true,enableChannelPoints:true,enableBits:true,enableSubscriptions:true,enableGiftSubscriptions:true,bitsMinimum:1,rewardKeywords:'рыбалка, fishing, удочка, cast',cooldownSeconds:3600,command:'!рыба',queueLimit:500,castDurationMs:2600,biteDurationMs:1600,fishWeights:{'Окунь':35,'Карась':35,'Щука':18,'Золотой карп':9,'Лунная рыба':3},
  fishCatalog:require('../fishing-settings').DEFAULTS.fishCatalog,
  customFish:[]
 });
});
test('legacy default !рыбалка setting migrates to the separate viewer queue command',()=>{
 const {normalizeFishingSettings}=require('../fishing-settings');
 assert.equal(normalizeFishingSettings({command:'!рыбалка'}).command,'!рыба');
 assert.equal(normalizeFishingSettings({}).command,'!рыба');
});

test('fishing reward matching uses configured keywords',()=>{
 const {isFishingReward}=require('../fishing-settings');
 assert.equal(isFishingReward('рыбка',{rewardKeywords:'рыбка, cast'}),true);
 assert.equal(isFishingReward('Большое спасибо',{rewardKeywords:'рыбалка, cast'}),false);
});

test('weighted fish selection follows configured weights and can disable a fish',()=>{
 const weights={'Окунь':0,'Карась':0,'Щука':1,'Золотой карп':0,'Лунная рыба':0};
 assert.equal(chooseFish(()=>0,weights).name,'Щука');
});
test('fish settings clamp animation durations and weights',()=>{
 const {normalizeFishingSettings}=require('../fishing-settings');
 const value=normalizeFishingSettings({castDurationMs:1,biteDurationMs:99999,fishWeights:{'Окунь':-5,'Карась':1200}});
 assert.equal(value.castDurationMs,500);
 assert.equal(value.biteDurationMs,10000);
 assert.equal(value.fishWeights['Окунь'],0);
 assert.equal(value.fishWeights['Карась'],1000);
});

test('all-zero fish weights restore defaults so the game cannot become unwinnable',()=>{
 const {normalizeFishingSettings,DEFAULTS}=require('../fishing-settings');
 const value=normalizeFishingSettings({fishWeights:{'Окунь':0,'Карась':0,'Щука':0,'Золотой карп':0,'Лунная рыба':0}});
 assert.deepEqual(value.fishWeights,DEFAULTS.fishWeights);
});

test('custom fish are normalized with safe IDs, metadata and configurable weights',()=>{
 const {normalizeFishingSettings}=require('../fishing-settings');
 const value=normalizeFishingSettings({customFish:[{id:'deep_sea',displayName:'Глубинный сом',emoji:'🐟',rarity:'Эпическая',points:27,weight:14},{id:'bad id',displayName:'<script>'},{id:'Окунь',displayName:'duplicate'}]});
 assert.equal(value.fishCatalog.deep_sea.displayName,'Глубинный сом');
 assert.equal(value.fishCatalog.deep_sea.rarity,'Эпическая');
 assert.equal(value.fishCatalog.deep_sea.points,27);
 assert.equal(value.fishWeights.deep_sea,14);
 assert.equal(value.fishCatalog['badid'],undefined);
 assert.equal(value.customFish.length,1);
});
test('custom fish can be selected by their configured weight',()=>{
 const catalog={Окунь:{emoji:'🐟',rarity:'Обычная',points:1},deep_sea:{emoji:'🦑',rarity:'Легендарная',points:27}};
 const selected=chooseFish(()=>0.99,{Окунь:0,deep_sea:10},catalog);
 assert.equal(selected.name,'deep_sea');
 assert.equal(selected.rarity,'Легендарная');
});

test('hook commands are recognized as exact chat commands',()=>{
 const {isHookCommand}=require('../fishing-game/game-engine');
 assert.equal(isHookCommand('!подсечь'),true);
 assert.equal(isHookCommand('!ПОДСЕКАЙ'),true);
 assert.equal(isHookCommand('!hook now'),true);
 assert.equal(isHookCommand('!reel'),true);
 assert.equal(isHookCommand('!hooked'),false);
 assert.equal(isHookCommand('hello !hook'),false);
});

test('viewer identity is isolated by platform but normalized within a platform',()=>{
 assert.equal(viewerIdentityKey('Viewer','Twitch'),viewerIdentityKey('@viewer','twitch'));
 assert.notEqual(viewerIdentityKey('Viewer','twitch'),viewerIdentityKey('Viewer','goodgame'));
 assert.notEqual(viewerIdentityKey('Viewer','youtube'),viewerIdentityKey('Viewer','kick'));
});

test('join cooldown tracker expires entries and stays bounded under unique viewers',()=>{
 const {createCooldownTracker}=require('../fishing-game/game-engine');
 const cooldown=createCooldownTracker({limit:2});
 assert.equal(cooldown.allow('twitch:a',1000,30000),true);
 assert.equal(cooldown.allow('twitch:a',2000,30000),false);
 assert.equal(cooldown.allow('goodgame:a',2000,30000),true);
 assert.equal(cooldown.allow('youtube:b',2000,30000),true);
 assert.equal(cooldown.size,2);
 assert.equal(cooldown.allow('twitch:a',32000,30000),true);
 assert.equal(cooldown.size,1);
 cooldown.clear();assert.equal(cooldown.size,0);
});

test('overlay accepts the demo-cast IPC event emitted by the test button',()=>{
 const fs=require('node:fs');
 const source=fs.readFileSync(require.resolve('../fishing-game/overlay.js'),'utf8');
 assert.match(source,/onFishingDemoCast/);
 assert.match(source,/cgamer-fishing-demo-cast[^;]*cast\(event\.data\.name,'twitch',true\)/);
});

test('overlay keeps the same player and catch identity when catch persistence fails',()=>{
 const fs=require('node:fs');
 const source=fs.readFileSync(require.resolve('../fishing-game/overlay.js'),'utf8');
 assert.match(source,/currentCatchEventId\|\|/);
 assert.match(source,/currentCatchFish\|\|\(currentCatchFish=game\.chooseFish/);
 assert.match(source,/else\{resolvingPlayer=null;active=true;biteWindowOpen=true;/);
 assert.match(source,/if\(result\.duplicate===true\).*return true;/);
});
