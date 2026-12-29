'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {normalizeUnifiedMessage,createUnifiedChatStore}=require('../unified-chat');

test('unified chat normalizes supported platform messages and preserves source timestamps',()=>{
 const time='2026-12-25T12:34:56.000Z';
 const entry=normalizeUnifiedMessage({platform:'goodgame',username:' viewer\nname ',text:' hello ',channel:'42',time});
 assert.equal(entry.platform,'goodgame');
 const vk=normalizeUnifiedMessage({platform:'vk',username:'vk-viewer',text:'Привет из VK Видео Live'});
 assert.equal(vk.platform,'vk');
 assert.equal(vk.text,'Привет из VK Видео Live');
 assert.equal(normalizeUnifiedMessage({platform:'unsupported',username:'x',text:'y'}),null);
 assert.equal(entry.username,'viewer name');
 assert.equal(entry.text,'hello');
 assert.equal(entry.time,time);
 assert.equal(normalizeUnifiedMessage({platform:'twitch',username:' ',text:'y'}),null);
});

test('unified chat assigns monotonic IDs, deduplicates source IDs and bounds history',()=>{
 const store=createUnifiedChatStore({limit:2});
 const first=store.add({platform:'youtube',username:'a',text:'one',messageId:'m1'});
 assert.equal(first.id,1);
 assert.equal(store.add({platform:'youtube',username:'a',text:'duplicate',messageId:'m1'}),null);
 assert.equal(store.add({platform:'twitch',username:'b',text:'two'}).id,2);
 assert.equal(store.add({platform:'goodgame',username:'c',text:'three'}).id,3);
 assert.deepEqual(store.list().map(x=>x.id),[2,3]);
 assert.equal(store.snapshot().total,2);
 store.clear('twitch');
 assert.deepEqual(store.list().map(x=>x.platform),['goodgame']);
 store.clear();
 assert.equal(store.snapshot().total,0);
});

test('Twitch native emote IDs and badge metadata survive unified normalization',()=>{
 const entry=normalizeUnifiedMessage({
  platform:'twitch',username:'viewer',text:'Kappa hello',
  twitchEmotes:[{id:'25',start:0,end:4},{id:'1902',start:6,end:10},{id:'bad-id',start:0,end:4}],
  twitchBadges:[{name:'moderator',version:'1'},{name:'subscriber',version:'12'}]
 });
 assert.deepEqual(entry.twitchEmotes,[
  {id:'25',start:0,end:4},
  {id:'1902',start:6,end:10}
 ]);
 assert.deepEqual(entry.twitchBadges,[
  {name:'moderator',version:'1'},
  {name:'subscriber',version:'12'}
 ]);
});
