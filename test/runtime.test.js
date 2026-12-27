'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {normalizeRuntime,commandPolicy,createReconnectController}=require('../runtime-config');
const {normalizeProvider,createProviderRequester,endpoint}=require('../translation-providers');
test('command aliases share disable and cooldown; settings normalize logins',()=>{
 const settings=normalizeRuntime({botUsername:' Bot_1 ',twitchChannel:'test',disabledCommands:['!fish','!invalid'],commandCooldowns:{'!weather':500000,'!daily':0}});
 assert.equal(settings.botUsername,'bot_1');assert.equal(commandPolicy('!рыба',settings).enabled,false);
 assert.equal(commandPolicy('!погода',settings).cooldown,60000);assert.equal(commandPolicy('!daily',settings).cooldown,500);
 assert.equal(commandPolicy('!unknown',settings),null);
 assert.equal(commandPolicy('!pay',settings).key,'!перевести');
 assert.equal(commandPolicy('!history',settings).key,'!история');
 assert.equal(commandPolicy('!rewards',settings).key,'!награды');
 assert.equal(commandPolicy('!redeem',settings).key,'!заказать');
 assert.equal(commandPolicy('!addreward',settings).key,'!добавитьнаграду');
 assert.equal(commandPolicy('!повезёт',settings).key,'!повезет');
 assert.equal(commandPolicy('!рулетка',settings).enabled,true);
 assert.equal(commandPolicy('!дуэль',settings).cooldown,1500);
});
test('command modules can be disabled independently of individual commands',()=>{
 const settings=normalizeRuntime({disabledCommandModules:['economy','games','invalid']});
 assert.deepEqual(settings.disabledCommandModules,['economy','games']);
 assert.equal(commandPolicy('!fish',settings).enabled,false);
 assert.equal(commandPolicy('!рулетка',settings).enabled,false);
 assert.equal(commandPolicy('!погода',settings).enabled,true);
 assert.equal(commandPolicy('!top',settings).module,'rankings');
});
test('reconnect retries failed startup, doubles delay, resets online and cancels on auth failure',async()=>{
 let next;const events=[];let tries=0;let ctrl;
 ctrl=createReconnectController({connect:async()=>{tries++;if(tries<3)throw Error('offline');ctrl.connected();},emit:(state,detail)=>events.push([state,detail]),schedule:(fn,delay)=>{next={fn,delay};return next;},cancel:()=>{next=null;}});
 await ctrl.start();assert.equal(next.delay,1000);
 let call=next.fn;next=null;call();await new Promise(setImmediate);assert.equal(next.delay,2000);
 call=next.fn;next=null;call();await new Promise(setImmediate);assert.equal(events.at(-1)[0],'connected');
 ctrl.disconnected();assert.equal(next.delay,1000);ctrl.disconnected();assert.equal(next.delay,1000);
 ctrl.authFailed();assert.equal(next,null);ctrl.disconnected();assert.equal(next,null);ctrl.stop();
});
test('disabled reconnect does not schedule; stopping cancels queued retry',async()=>{
 let scheduled=0;let cancelled=0;const disabled=createReconnectController({enabled:false,connect:async()=>{throw Error();},schedule:()=>++scheduled});await disabled.start();assert.equal(scheduled,0);
 const ctrl=createReconnectController({connect:async()=>{throw Error();},schedule:()=>++scheduled,cancel:()=>cancelled++});await ctrl.start();ctrl.stop();assert.equal(cancelled,1);
});
test('provider endpoint validation and LibreTranslate request',async()=>{
 assert.equal(endpoint('http://remote.example/translate'),null);assert.equal(endpoint('https://user:pass@remote.example'),null);
 assert.equal(endpoint('http://localhost:5000/'),'http://localhost:5000/translate');assert.equal(normalizeProvider({translationProvider:'bogus'}).translationProvider,'mymemory');
 const req=createProviderRequester({post:async(url,body,opts)=>{assert.equal(url,'https://lt.example/translate');assert.deepEqual(body,{q:'hello',source:'en',target:'zh',format:'text',api_key:'test'});assert.equal(opts.maxRedirects,0);return {data:{translatedText:'你好'}};}},{translationProvider:'libretranslate',libreEndpoint:'https://lt.example'},'test');
 assert.equal(await req('hello','en','zh-CN'),'你好');
});
test('DeepL request maps languages and selects free endpoint without key in URL',async()=>{
 const req=createProviderRequester({post:async(url,body,opts)=>{assert.equal(url,'https://api-free.deepl.com/v2/translate');assert.deepEqual(body,{text:['Привет'],source_lang:'RU',target_lang:'EN-US'});assert.equal(opts.headers.Authorization,'DeepL-Auth-Key test:fx');return {data:{translations:[{text:'Hello'}]}};}},{translationProvider:'deepl'},'test:fx');
 assert.equal(await req('Привет','ru','en'),'Hello');
});
