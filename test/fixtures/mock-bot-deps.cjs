'use strict';
// Test-only transport: no external Twitch connection and no viewer data on network.
const Module = require('node:module');
const {EventEmitter}=require('node:events');
const load=Module._load;
class MockClient extends EventEmitter {
  constructor() {
    super();
    process.on('message',msg=>{
      if(msg?.type==='test-chat')this.emit('message','#cgamer__',msg.tags||{username:msg.username},msg.text,!!msg.self);
    });
  }
  async connect(){this.emit('connected','test',443);this.emit('join','#cgamer__','cgamer_bot',true);}
  async disconnect(){this.emit('disconnected','test');}
  async say(channel,text){process.send({type:'test-chat-output',channel,text});}
}
Module._load=function(request,...rest){
  if(request==='tmi.js')return {Client:MockClient};
  if(request==='axios')return {get:async(url,options)=>{
    if(url==='https://id.twitch.tv/oauth2/validate')return {data:{login:'cgamer_bot',scopes:['chat:read','chat:edit'],expires_in:3600}};
    if(!url.includes('api.mymemory.translated.net'))throw new Error('External network is disabled in this test');
    process.send({type:'test-provider-request',pair:options.params.langpair,text:options.params.q});
    const translated=options.params.langpair.endsWith('|en')?'This is the test translation':'Это тестовый перевод';
    return {data:{responseStatus:200,responseData:{translatedText:translated}}};
  }};
  return load.call(this,request,...rest);
};
