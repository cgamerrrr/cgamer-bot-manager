'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {createPlatformAccounts,verifyKick,parseKick,normalChat,videoIdFromOnlineChannels,findVideoIdInOnlineChannels}=require('../platform-accounts');
const {safePreferences}=require('../manager-resilience');
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-platform-'));
 const file=path.join(dir,'accounts.json'),events=[],calls=[];
 const {publicKey,privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
 const storage={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s).map(b=>b^123),decryptString:b=>Buffer.from(b).map(x=>x^123).toString()};
 const api={get:async(url,options)=>{calls.push({url,options});if(url.endsWith('/users'))return {data:{data:[{user_id:123,name:'my_kick'}]}};
  if(url.endsWith('/token'))return {data:{data:{type:'user',expired_at:Math.floor(Date.now()/1000)+1000}}};
  if(url.includes('/catalog/online_channels'))return {data:{data:{channels:[{channel:{nick:'my-vk'},stream:{video_id:'123456789'}}]}}};
  if(url.endsWith('/public-key'))return {data:{data:{public_key:publicKey.export({type:'spki',format:'pem'})}}};throw Error('unexpected');},
  post:async(url,input,options)=>{calls.push({url,input,options});return {data:{data:url.endsWith('/subscriptions')?[{subscription_id:'abc'}]:{is_sent:true}}};}};
 const options={axios:api,safeStorage:storage,file,onChat:e=>events.push(e),port:0};
 const manager=createPlatformAccounts(options);t.after(()=>{manager.shutdown();fs.rmSync(dir,{recursive:true,force:true});});
 return {manager,options,file,events,calls,publicKey,privateKey};
}
function signed(privateKey,body,key='evt-1',stamp=new Date().toISOString()){
 const raw=Buffer.from(JSON.stringify(body));const signature=crypto.sign('RSA-SHA256',Buffer.concat([Buffer.from(key+'.'+stamp+'.'),raw]),privateKey).toString('base64');
 return {body:raw,headers:{'Kick-Event-Message-Id':key,'Kick-Event-Message-Timestamp':stamp,'Kick-Event-Signature':signature,'Kick-Event-Type':'chat.message.sent','Kick-Event-Version':'1'}};
}
const payload={broadcaster:{user_id:123,channel_slug:'my_kick'},sender:{user_id:8,username:'viewer'},content:'Hello'};
test('account verification, encryption, independent logout and backup isolation',async t=>{
 const {manager,file,calls,options}=fixture(t);
 assert.equal((await manager.connect('kick',{token:'kick-secret-test'})).ok,true);
 assert.equal((await manager.connect('vk',{token:'vk-secret-test',channel:'my-vk'})).ok,true);
 assert.equal(manager.snapshot().vk.videoId,'123456789');
 assert.doesNotMatch(fs.readFileSync(file,'utf8'),/kick-secret-test|vk-secret-test/);
 assert.doesNotMatch(JSON.stringify(manager.snapshot()),/encrypted|secret-test/);
 assert.doesNotMatch(JSON.stringify(safePreferences({platformAccounts:JSON.parse(fs.readFileSync(file))})),/encrypted|secret-test|platformAccounts/);
 assert.equal(calls[0].options.maxRedirects,0);
 const loaded=createPlatformAccounts(options);t.after(()=>loaded.shutdown());
 assert.equal(loaded.snapshot().kick.targetId,123);
 assert.equal(manager.logout('kick').ok,true);
 assert.equal(manager.snapshot().kick.hasToken,false);assert.equal(manager.snapshot().vk.hasToken,true);
 assert.equal(JSON.parse(fs.readFileSync(file)).kick,undefined);
});
test('VK Play Live channel owner and bot tokens are stored and removed independently',async t=>{
 const {manager,file}=fixture(t);
 assert.equal((await manager.connect('vk',{token:'vk-owner-secret',channel:'owner-channel'})).ok,true);
 assert.equal((await manager.connect('vk-bot',{token:'vk-bot-secret',channel:'owner-channel'})).ok,true);
 assert.equal(manager.snapshot().vk.hasToken,true);
 assert.equal(manager.snapshot().vk.botAccount.hasToken,true);
 const stored=JSON.parse(fs.readFileSync(file,'utf8'));
 assert.ok(stored.vk.encrypted);assert.ok(stored.vkBot.encrypted);
 assert.doesNotMatch(fs.readFileSync(file,'utf8'),/vk-owner-secret|vk-bot-secret/);
 assert.equal(manager.logout('vk-bot').ok,true);
 assert.equal(manager.snapshot().vk.hasToken,true);
 assert.equal(manager.snapshot().vk.botAccount.hasToken,false);
 assert.equal(manager.logout('vk').ok,true);
 assert.equal(manager.snapshot().vk.hasToken,false);
});

test('Kick verifies real RSA signature, rejects modification and stale events',t=>{
 const {publicKey,privateKey}=fixture(t);
 const signedEvent=signed(privateKey,payload);
 const headers=Object.fromEntries(Object.entries(signedEvent.headers).map(([k,v])=>[k.toLowerCase(),v]));
 assert.equal(verifyKick(headers,signedEvent.body,publicKey),true);
 assert.equal(verifyKick(headers,Buffer.from('{}'),publicKey),false);
 assert.equal(verifyKick(headers,signedEvent.body,publicKey,Date.now()+360000),false);
 assert.equal(parseKick(payload,456),null);assert.equal(parseKick(payload,123).username,'viewer');
 const moderator=parseKick({...payload,sender:{...payload.sender,is_moderator:true}},123);
 assert.equal(moderator.roles.moderator,true);assert.equal(moderator.roles.broadcaster,false);assert.equal(moderator.roles.subscriber,false);
 assert.equal(normalChat('unknown',payload),null);
});
test('Kick local HTTP listener delivers authenticated own-channel chat once, sends and subscribes',async t=>{
 const {manager,events,calls,privateKey}=fixture(t);
 assert.equal((await manager.start()).ok,false);
 await manager.connect('kick',{token:'kick-secret-test'});
 assert.equal((await manager.start()).ok,true);
 const endpoint='http://127.0.0.1:'+manager.snapshot().kick.listenerPort+'/kick/events';
 const post=async event=>fetch(endpoint,{method:'POST',...event});
 assert.equal((await post(signed(privateKey,payload))).status,204);
 assert.equal((await post(signed(privateKey,payload))).status,204);
 // The signature uses the timestamp, but the deduplication key stays the same.
 assert.equal(events.length,1);assert.equal(events[0].text,'Hello');
 assert.equal(manager.snapshot().kick.listenerStatus,'receiving');
 const forged=signed(privateKey,payload,'evt-forged');forged.body=Buffer.from('{}');
 assert.equal((await post(forged)).status,401);
 assert.equal((await post(signed(privateKey,{...payload,broadcaster:{user_id:999}},'evt-other'))).status,204);
 assert.equal(events.length,1);
 assert.equal((await manager.subscribe()).ok,true);
 assert.equal((await manager.send('hi from bot')).ok,true);
 assert.equal((await manager.send('again')).ok,false);
 assert.ok(calls.some(c=>c.input?.broadcaster_user_id===123&&c.input?.type==='user'));
 assert.equal(manager.logout('kick').ok,true);
 assert.equal(manager.snapshot().kick.listenerStatus,'stopped');
 assert.equal((await manager.send('after logout')).ok,false);
});
test('Kick listener start cancelled by stop does not leave a live server',async t=>{
 const {manager}=fixture(t);
 await manager.connect('kick',{token:'kick-secret-test'});
 const starting=manager.start();
 const stopped=manager.stop();
 assert.equal(stopped.ok,true);
 const result=await starting;
 assert.equal(result.ok,false);
 assert.equal(manager.snapshot().kick.listenerStatus,'stopped');
 assert.equal(manager.snapshot().kick.listenerPort,null);
 const restarted=await manager.start();
 assert.equal(restarted.ok,true);
 assert.equal(manager.snapshot().kick.listenerStatus,'waiting');
 manager.stop();
});

test('invalid token is not stored and network errors do not reveal credentials',async t=>{
 const {options,file}=fixture(t);
 const manager=createPlatformAccounts({...options,axios:{get:async()=>{throw Error('secret token in network error')}}});
 t.after(()=>manager.shutdown());
 const result=await manager.connect('kick',{token:'secret-token-test'});
 assert.equal(result.ok,false);assert.doesNotMatch(result.message,/secret/);assert.equal(fs.existsSync(file),false);
 assert.equal((await manager.connect('vk',{token:'bad token',channel:'a'})).ok,false);
});

test('VK online channel catalog resolves video_id only for the matching channel',()=>{
 const response={data:{channels:[
  {channel:{nick:'other'},stream:{video_id:'111'}},
  {channel:{nick:'my-channel'},stream:{video_id:'222'},streams:[{video_id:'333'}]}
 ]}};
 assert.equal(videoIdFromOnlineChannels(response,'MY-CHANNEL'),'222');
 assert.equal(videoIdFromOnlineChannels(response,'missing'),'');
 assert.equal(videoIdFromOnlineChannels({data:{channels:[{channel:{nick:'my-channel'},stream:{video_id:'not-an-id'}}]}},'my-channel'),'');
});

test('VK online channel lookup paginates the official catalog with a bounded scan',async()=>{
 const offsets=[];
 const first=Array.from({length:200},(_,i)=>({channel:{nick:'channel-'+i},stream:{video_id:String(i+1)}}));
 const second=[{channel:{nick:'target-channel'},stream:{video_id:'987654321'}}];
 const axios={get:async url=>{const offset=Number(new URL(url).searchParams.get('offset'));offsets.push(offset);return {data:{data:{channels:offset===0?first:second}}};}};
 assert.equal(await findVideoIdInOnlineChannels(axios,'test-token','TARGET-CHANNEL'),'987654321');
 assert.deepEqual(offsets,[0,200]);
});
test('VK online channel lookup respects the official is_last pagination marker',async()=>{
 const offsets=[];
 const fullPage=Array.from({length:200},(_,i)=>({channel:{nick:'channel-'+i},stream:{video_id:String(i+1)}}));
 const axios={get:async url=>{offsets.push(Number(new URL(url).searchParams.get('offset')));return {data:{data:{channels:fullPage,extra:{is_last:true,offset:0}}}};}};
 assert.equal(await findVideoIdInOnlineChannels(axios,'test-token','missing'),'');
 assert.deepEqual(offsets,[0]);
});
test('VK online channel lookup never scans beyond ten full catalog pages',async()=>{
 const offsets=[];
 const fullPage=Array.from({length:200},(_,i)=>({channel:{nick:'channel-'+i},stream:{video_id:String(i+1)}}));
 const axios={get:async url=>{offsets.push(Number(new URL(url).searchParams.get('offset')));return {data:{data:{channels:fullPage,extra:{is_last:false}}}};}};
 assert.equal(await findVideoIdInOnlineChannels(axios,'test-token','missing'),'');
 assert.deepEqual(offsets,[0,200,400,600,800,1000,1200,1400,1600,1800]);
});
test('VK online channel lookup propagates catalog request errors to its caller',async()=>{
 const failure=new Error('catalog unavailable');
 const axios={get:async()=>{throw failure;}};
 await assert.rejects(findVideoIdInOnlineChannels(axios,'test-token','my-channel'),error=>error===failure);
});

test('VK online channel lookup stops on a short page when no channel matches',async()=>{
 const offsets=[];
 const axios={get:async url=>{offsets.push(Number(new URL(url).searchParams.get('offset')));return {data:{data:{channels:[{channel:{nick:'other'},stream:{video_id:'123'}}]}}};}};
 assert.equal(await findVideoIdInOnlineChannels(axios,'test-token','missing'),'');
 assert.deepEqual(offsets,[0]);
});


test('Kick send failures stay safe and the sender recovers after the cooldown',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-kick-send-'));
 const file=path.join(dir,'accounts.json');
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 let clock=10000,attempts=0;
 const storage={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>Buffer.from(b).toString()};
 const axios={
  get:async url=>{if(url.endsWith('/users'))return {data:{data:[{user_id:123,name:'my_kick'}]}};throw Error('unexpected');},
  post:async url=>{if(url.endsWith('/chat')){attempts++;if(attempts===1)throw Error('private token must not leak');return {data:{data:{is_sent:true}}};}throw Error('unexpected');}
 };
 const manager=createPlatformAccounts({axios,safeStorage:storage,file,now:()=>clock});
 t.after(()=>manager.shutdown());
 assert.equal((await manager.connect('kick',{token:'kick-secret-test'})).ok,true);
 const failed=await manager.send('hello');
 assert.equal(failed.ok,false);
 assert.equal(failed.message,'Не удалось отправить: проверь разрешение chat:write и токен.');
 assert.doesNotMatch(failed.message,/private token|kick-secret/);
 assert.equal((await manager.send('too soon')).ok,false);
 assert.equal(attempts,1);
 clock+=2000;
 assert.equal((await manager.send('retry')).ok,true);
 assert.equal(attempts,2);
});

test('backs up corrupted platform credentials before allowing replacement', t => {
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-platform-corrupt-'));
 const file=path.join(dir,'accounts.json'),original='{"kick":broken';
 fs.writeFileSync(file,original);
 const storage={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>Buffer.from(b).toString()};
 const manager=createPlatformAccounts({axios:{get:async()=>{throw Error('unused');}},safeStorage:storage,file});
 t.after(()=>{manager.shutdown();fs.rmSync(dir,{recursive:true,force:true});});
 assert.equal(manager.logout('vk').ok,true);
 const backup=fs.readdirSync(dir).find(name=>name.startsWith('accounts.json.recovery-'));
 assert.ok(backup);
 assert.equal(fs.readFileSync(path.join(dir,backup),'utf8'),original);
});
test('blocks platform credential writes when corrupted data cannot be backed up', t => {
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-platform-blocked-'));
 const file=path.join(dir,'accounts.json'),original='do-not-overwrite';
 fs.writeFileSync(file,original);
 const copy=fs.copyFileSync;fs.copyFileSync=()=>{throw Error('backup failure');};
 const storage={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>Buffer.from(b).toString()};
 let manager;try{manager=createPlatformAccounts({axios:{get:async()=>{throw Error('unused');}},safeStorage:storage,file});}finally{fs.copyFileSync=copy;}
 t.after(()=>{manager.shutdown();fs.rmSync(dir,{recursive:true,force:true});});
 assert.equal(manager.logout('vk').ok,false);
 assert.equal(fs.readFileSync(file,'utf8'),original);
});
