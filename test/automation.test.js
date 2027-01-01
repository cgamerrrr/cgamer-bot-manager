'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {normalizeAutomation,allowedRole,createAutomation}=require('../automation');
const {validateTwitchToken}=require('../token-check');
const {exportPreferences,importPreferences,validateProfiles,redact,atomicJson,readJson}=require('../data-safety');
const {createTranslator,LIMITS}=require('../translator');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');

test('follow thanks supports repeated follows, deduplicates deliveries and respects language',()=>{
 const replies=[],controller=createAutomation({channel:'room',send:text=>replies.push(text)});
 const follow=(at,channel='room')=>({type:'twitch.follow',payload:{channel,username:'viewer',followedAt:at}});
 controller.event(follow('2026-01-01T00:00:00Z'));
 controller.event(follow('2026-01-01T00:00:00Z'));
 controller.event(follow('2026-01-02T00:00:00Z'));
 controller.event(follow('2026-01-03T00:00:00Z','other'));
 assert.equal(replies.length,2);
 assert.match(replies[0],/Спасибо.*@viewer.*Thank you/);
 controller.configure({followThanksLanguage:'ru'});
 controller.event(follow('2026-01-04T00:00:00Z'));
 assert.doesNotMatch(replies.at(-1),/Thank you/);
 controller.configure({followThanksEnabled:false});
 controller.event(follow('2026-01-05T00:00:00Z'));
 assert.equal(replies.length,3);
});
test('custom command validation, reserved aliases and permission levels',()=>{
 const config=normalizeAutomation({customCommands:[{name:'!hello',reply:'Hello @{user}',role:'moderator'},{name:'!help',reply:'bad'},{name:'!hello',reply:'duplicate'},{name:'!bad',reply:'/ban somebody'}]});
 assert.equal(config.customCommands.length,1);
 assert.equal(allowedRole('moderator',{subscriber:true},'visitor','owner'),false);
 assert.equal(allowedRole('subscriber',{mod:true},'mod','owner'),true);
 assert.equal(allowedRole('owner',{},'owner','owner'),true);
});
test('blocked-word filter normalizes phrases and ignores matching chat messages',()=>{
 const config=normalizeAutomation({wordFilterEnabled:true,blockedWords:[' BadWord ','спам фраза','badword','',123]});
 assert.deepEqual(config.blockedWords,['badword','спам фраза','123']);
 let ignored=0;const controller=createAutomation({initial:config,record:key=>{if(key==='ignored')ignored++;}});
 assert.equal(controller.chat('viewer','Обычное сообщение',{}),true);
 assert.equal(controller.chat('viewer','Это BADWORD в сообщении',{}),false);
 assert.equal(controller.chat('viewer','Здесь спам   фраза внутри',{}),false);
 assert.equal(controller.chat('viewer','badwordish — другое слово',{}),true);
 assert.equal(ignored,2);
 const disabled=createAutomation({initial:{blockedWords:['badword'],wordFilterEnabled:false}});
 assert.equal(disabled.chat('viewer','badword',{}),true);
});
test('commands, global cooldown, role, welcome, spam and timers',()=>{
 let time=0;const sent=[],metrics={};
 const controller=createAutomation({now:()=>time,channel:'owner',send:s=>sent.push(s),record:(k)=>{metrics[k]=(metrics[k]||0)+1;},initial:{
  customCommands:[{name:'!hello',reply:'Hello @{user}',role:'moderator',cooldown:5000}],commandRoles:{'!помощь':'owner'},
  timers:[{enabled:true,text:'Periodic message',minutes:2,minMessages:2}],antiSpam:true,ignoreLinks:true,greetEnabled:true,greetText:'Welcome @{user}'
 }});
 controller.setOnline(true);
 assert.equal(controller.chat('one','hi there',{}),true);assert.deepEqual(sent,['Welcome @one']);
 assert.equal(controller.chat('one','hi there',{}),false);
 assert.equal(controller.chat('two','https://example.com',{}),false);
 assert.equal(controller.command('!hello','one',{}),true);assert.equal(sent.length,1);
 assert.equal(controller.command('!hello','one',{mod:true}),true);assert.equal(sent.at(-1),'Hello @one');
 controller.command('!hello','two',{mod:true});assert.equal(sent.length,2);
 assert.equal(controller.permits('!помощь',{},'one'),false);assert.equal(controller.permits('!помощь',{},'owner'),true);
 time=120000;controller.chat('one','another ordinary message',{});controller.tick();assert.equal(sent.at(-1),'Periodic message');assert.equal(metrics.timers,1);
 controller.setOnline(false);time+=120000;controller.tick();assert.equal(metrics.timers,1);
});
test('Twitch token validation checks login, scope, revocation, network and never returns secret',async()=>{
 const api=data=>({get:async(url,opts)=>{assert.equal(url,'https://id.twitch.tv/oauth2/validate');assert.equal(opts.headers.Authorization,'OAuth abc123');assert.equal(opts.maxRedirects,0);return {data};}});
 assert.equal((await validateTwitchToken(api({login:'bot',scopes:['chat:read','chat:edit'],expires_in:10}),'oauth:abc123','bot')).ok,true);
 assert.equal((await validateTwitchToken(api({login:'other',scopes:['chat:read','chat:edit']}),'oauth:abc123','bot')).invalid,true);
 assert.equal((await validateTwitchToken(api({login:'bot',scopes:['chat:read']}),'oauth:abc123','bot')).invalid,true);
 assert.equal((await validateTwitchToken({get:async()=>{throw {response:{status:401}};}},'oauth:abc123','bot')).invalid,true);
 assert.equal((await validateTwitchToken({get:async()=>{throw Error('network');}},'oauth:abc123','bot')).invalid,false);
});
test('settings export excludes secrets, import only accepts versioned preferences, profile validation and redaction',()=>{
 const data=exportPreferences({botUsername:'mybot',theme:'light',oauthEncrypted:'SECRET',providerKeys:{deepl:'KEY'},unknown:'hidden'});
 assert.equal(data.settings.botUsername,'mybot');assert.equal(data.settings.theme,'light');assert.ok(!JSON.stringify(data).includes('SECRET'));assert.ok(!Object.hasOwn(data.settings,'providerKeys'));
 assert.throws(()=>importPreferences({settings:{}}));assert.equal(importPreferences(data).botUsername,'mybot');
 assert.throws(()=>validateProfiles(JSON.parse('{"__proto__":{}}')));assert.throws(()=>validateProfiles({viewer:{coins:-1}}));assert.deepEqual(validateProfiles({viewer:{coins:5}}),{viewer:{coins:5}});
 assert.equal(redact('oauth:abc123 Bearer abc123 user-key',['user-key']),'[скрыто] [скрыто] [скрыто]');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-safe-'));try{const file=path.join(dir,'data.json');atomicJson(file,data);assert.deepEqual(readJson(file),data);}finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('manager-only and ignored translations; fallback counts both actual requests and respects budget',async()=>{
 let now=10000;let primary=0,fallback=0;const sent=[],metrics={};
 const tr=createTranslator({detectAll:()=>[{lang:'en',accuracy:1}],request:async()=>{primary++;throw Error('offline');},fallbackRequest:async()=>{fallback++;return 'Привет всем';},onMetric:(k,n)=>metrics[k]=(metrics[k]||0)+n,publish:async e=>sent.push(e),initial:{translationEnabled:true,translationTarget:'ru',translationToChat:false,translationMinLength:10,translationIgnoredUsers:['skip']},now:()=>now,wait:async ms=>{now+=ms;},limits:{...LIMITS,dailyChars:100},log:{warn(){}}});
 assert.equal(await tr.auto({username:'skip',text:'Hello everybody'}),false);
 assert.equal(await tr.auto({username:'ok',text:'Hello'}),false);
 assert.equal(await tr.auto({username:'ok',text:'Hello everybody'}),true);
 assert.equal(sent[0].managerOnly,true);assert.equal(primary,1);assert.equal(fallback,1);assert.equal(metrics.requests,2);assert.equal(metrics.characters,30);
 tr.stop();
});
test('fallback is blocked when it would exceed request character budget',async()=>{
 let calls=0;
 const tr=createTranslator({detectAll:()=>[],request:async()=>{throw Error('offline');},fallbackRequest:async()=>{calls++;return 'x';},publish:async()=>{},limits:{...LIMITS,dailyChars:7},log:{warn(){}}});
 assert.equal(await tr.translate('hello','en','ru'),null);assert.equal(calls,0);tr.stop();
});

test('event automation validates rules, renders Twitch placeholders and applies cooldowns',()=>{
 const sent=[];let now=100000;
 const automation=createAutomation({now:()=>now,channel:'streamer',send:message=>{sent.push(message);return true;},initial:{eventRules:[{type:'twitch.follow',reply:'Спасибо, {user}! Добро пожаловать в {channel}! ({event})',enabled:true,cooldown:30000},{type:'unknown',reply:'invalid',enabled:true}]}});
 assert.equal(automation.event({type:'twitch.follow',payload:{username:'viewer',channel:'streamer'}}),true);
 assert.deepEqual(sent,['Спасибо, viewer! Добро пожаловать в streamer! (twitch.follow)']);
 automation.event({type:'twitch.follow',payload:{username:'viewer2',channel:'streamer'}});assert.equal(sent.length,1);
 now+=30001;automation.event({type:'twitch.follow',payload:{username:'viewer3',channel:'streamer'}});assert.equal(sent.length,2);
});


test('automation isolates anti-spam, greetings and custom command cooldowns by platform connection',()=>{
 let now=100000;const sent=[];
 const automation=createAutomation({now:()=>now,channel:'owner',send:message=>sent.push(message),initial:{antiSpam:true,greetEnabled:true,greetText:'Welcome {user}',customCommands:[{name:'!hello',reply:'Hello {user}',cooldown:5000}]}});
 automation.setOnline(true);
 assert.equal(automation.chat('viewer','same message',{},'twitch:twitch:primary'),true);
 assert.equal(automation.chat('viewer','same message',{},'kick:creator'),true);
 assert.deepEqual(sent,['Welcome viewer','Welcome viewer']);
 assert.equal(automation.chat('viewer','same message',{},'twitch:twitch:primary'),false);
 assert.equal(automation.command('!hello','viewer',{},[],'twitch:twitch:primary'),true);
 assert.equal(automation.command('!hello','viewer',{},[],'kick:creator'),true);
 assert.deepEqual(sent.slice(-2),['Hello viewer','Hello viewer']);
 now+=5001;
 assert.equal(automation.command('!hello','viewer',{},[],'twitch:twitch:primary'),true);
});
