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

test('expired access tokens and revoked tokens are reported distinctly',async()=>{
 const expired=await validateTwitchToken({get:async()=>({data:{login:'owner',scopes:['chat:read','chat:edit'],expires_in:0}})},'oauth:abc123','owner');
 assert.equal(expired.code,'expired');assert.equal(expired.invalid,true);
 const revoked=await validateTwitchToken({get:async()=>{const error=new Error('unauthorized');error.response={status:401};throw error;}},'oauth:abc123','owner');
 assert.equal(revoked.code,'revoked-or-expired');assert.equal(revoked.invalid,true);
});
test('forbidden and network failures do not get confused with invalid credentials',async()=>{
 const forbidden=await validateTwitchToken({get:async()=>{const error=new Error('forbidden');error.response={status:403};throw error;}},'oauth:abc123','owner');
 assert.equal(forbidden.code,'forbidden');assert.equal(forbidden.invalid,true);
 const network=await validateTwitchToken({get:async()=>{throw new Error('offline');}},'oauth:abc123','owner');
 assert.equal(network.code,'network');assert.equal(network.invalid,false);
});
