'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {select}=require('../renderer/chat-view');
test('visible chat and export share filtering and ordering',()=>{
 const rows=[{id:3,platform:'twitch',channel:'one',username:'Фёдор',text:'Привет'},{id:1,platform:'twitch',channel:'one',username:'Федор',text:'Привет всем'},{id:2,platform:'kick',channel:'two',username:'Федор',text:'Привет'}];
 assert.deepEqual(select(rows,{platform:'twitch',channel:'twitch|one',author:'федор',query:'привет',sort:'oldest'}).map(x=>x.id),[1,3]);
 assert.deepEqual(select(rows).map(x=>x.id),[3,2,1]);assert.deepEqual(rows.map(x=>x.id),[3,1,2]);
});
