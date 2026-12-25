'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {validateTwitchToken}=require('../token-check');
function client(scopes){return {get:async()=>({data:{login:'owner',user_id:'42',scopes,expires_in:3600}})};}
test('chat token validation requires chat scopes by default',async()=>{
 const ok=await validateTwitchToken(client(['chat:read','chat:edit']),'oauth:abc123','owner');
 assert.equal(ok.ok,true);
 const missing=await validateTwitchToken(client(['channel:read:subscriptions']),'oauth:abc123','owner');
 assert.equal(missing.code,'scopes');
 assert.match(missing.message,/chat:read/);
});
test('EventSub token validation accepts channel scopes without chat scopes',async()=>{
 const scopes=['channel:read:subscriptions','bits:read','moderator:read:followers'];
 const ok=await validateTwitchToken(client(scopes),'oauth:owner123','owner',scopes);
 assert.equal(ok.ok,true);
 assert.deepEqual(ok.scopes,scopes);
 const missing=await validateTwitchToken(client(scopes.slice(0,2)),'oauth:owner123','owner',scopes);
 assert.equal(missing.code,'scopes');
 assert.match(missing.message,/moderator:read:followers/);
});
test('identity mismatch is rejected for either OAuth role',async()=>{
 const result=await validateTwitchToken(client(['channel:read:subscriptions','bits:read','moderator:read:followers']),'oauth:owner123','another-channel',['channel:read:subscriptions','bits:read','moderator:read:followers']);
 assert.equal(result.code,'wrong-account');
});

test('EventSub account discovery returns its Twitch login when no expected account is set',async()=>{
 const scopes=['channel:read:subscriptions','bits:read','moderator:read:followers'];
 const result=await validateTwitchToken(client(scopes),'oauth:owner123','',scopes);
 assert.equal(result.ok,true);
 assert.equal(result.login,'owner');
});
