'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {fork}=require('node:child_process');
const path=require('node:path');
const fs=require('node:fs');
const os=require('node:os');
const {once}=require('node:events');


test('Twitch messages and replies traverse the shared platform runtime IPC bridge', {timeout:15000}, async(t)=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-twitch-bridge-'));
 const child=fork(path.resolve(__dirname,'../bot.js'),[],{
  execArgv:['-r',path.resolve(__dirname,'fixtures/mock-bot-deps.cjs')],
  env:{...process.env,TWITCH_OAUTH:'oauth:test',TWITCH_CHANNEL:'cgamer__',DATA_FILE:path.join(dir,'fish_data.json'),PORT:'0',HOST:'127.0.0.1',CGAMER_AUTO_TRANSLATE:'false',CGAMER_TRANSLATION_TARGET:'ru',CGAMER_PLATFORM_RUNTIME_BRIDGE:'true'},
  stdio:['ignore','pipe','pipe','ipc']
 });
 const messages=[];let logs='',relaySequence=0;const pendingRelay=new Map();
 child.on('message',msg=>{
  messages.push(msg);
  if(msg?.type==='twitch-chat-incoming'&&msg.entry){
   child.send({type:'platform-chat-message',entry:{...msg.entry,connectionId:'twitch:primary',canReply:true}},()=>{});
  }
  if(msg?.type==='platform-chat-send'){
   const relayId=String(++relaySequence);pendingRelay.set(relayId,String(msg.requestId));
   child.send({type:'twitch-platform-send',requestId:relayId,text:msg.text},()=>{});
  }
  if(msg?.type==='twitch-platform-send-result'){
   const requestId=pendingRelay.get(String(msg.requestId));pendingRelay.delete(String(msg.requestId));
   if(requestId)child.send({type:'platform-chat-send-result',requestId,ok:msg.ok===true},()=>{});
  }
 });
 child.stdout.on('data',d=>{logs+=d;});child.stderr.on('data',d=>{logs+=d;});
 const until=async predicate=>{for(let i=0;i<300;i++){const value=predicate();if(value)return value;await new Promise(r=>setTimeout(r,40));}throw Error('Timed out. Child output: '+logs);};
 const send=msg=>new Promise((resolve,reject)=>child.send(msg,err=>err?reject(err):resolve()));
 t.after(async()=>{
  if(child.exitCode===null&&child.signalCode===null){const exiting=once(child,'exit');child.kill('SIGTERM');await exiting;}
  fs.rmSync(dir,{recursive:true,force:true});
 });
 await until(()=>logs.includes('Подключено к Twitch'));
 await until(()=>messages.some(x=>x.type==='room-status'&&x.joined===true));
 await send({type:'test-chat',username:'bridgeviewer',text:'!help'});
 await until(()=>messages.some(x=>x.type==='twitch-chat-incoming'&&x.entry?.text==='!help'));
 await until(()=>messages.some(x=>x.type==='platform-chat-send'));
 const output=await until(()=>messages.find(x=>x.type==='test-chat-output'&&x.text.includes('Команды')));
 assert.ok(output.text.length>0);
 assert.ok(messages.some(x=>x.type==='twitch-platform-send-result'&&x.ok===true));
 assert.equal(messages.filter(x=>x.type==='chat'&&x.entry?.text==='!help').length,0,'runtime bridge must not emit the legacy duplicate chat event');
});

test('real bot message handler and child IPC: settings live, chat and manager output, self/commands ignored', {timeout:15000}, async(t)=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-test-'));
  const child=fork(path.resolve(__dirname,'../bot.js'),[],{
    execArgv:['-r',path.resolve(__dirname,'fixtures/mock-bot-deps.cjs')],
    env:{...process.env,TWITCH_OAUTH:'oauth:test',DATA_FILE:path.join(dir,'fish_data.json'),PORT:'0',HOST:'127.0.0.1',CGAMER_AUTO_TRANSLATE:'false',CGAMER_TRANSLATION_TARGET:'ru'},
    stdio:['ignore','pipe','pipe','ipc']
  });
  const messages=[]; let logs='';
  child.on('message',msg=>messages.push(msg));
  child.stdout.on('data',d=>{logs+=d;});
  child.stderr.on('data',d=>{logs+=d;});
  const until=async predicate=>{
    for(let i=0;i<120;i++){const result=predicate();if(result)return result;await new Promise(r=>setTimeout(r,40));}
    throw Error('Timed out. Child output: '+logs);
  };
  const send=msg=>new Promise((resolve,reject)=>child.send(msg,err=>err?reject(err):resolve()));
  t.after(async()=>{
    if(child.exitCode===null && child.signalCode===null){
      const exiting=once(child,'exit');child.kill('SIGTERM');await exiting;
    }
    fs.rmSync(dir,{recursive:true,force:true});
  });
  await until(()=>logs.includes('Подключено к Twitch'));
  await send({type:'test-chat',username:'viewer',text:'Hello, how are you today?'});
  await new Promise(r=>setTimeout(r,120));
  assert.equal(messages.filter(x=>x.type==='translation'||x.type==='test-provider-request').length,0,'off by default');
  assert.ok(messages.some(x=>x.type==='connection'&&x.state==='connected'));
  await until(()=>messages.some(x=>x.type==='room-status'&&x.joined===true));
  await send({type:'translation-settings',settings:{translationEnabled:true,translationTarget:'ru'}});
  await until(()=>logs.includes('Автоперевод: включён (ru)'));
  await send({type:'test-chat',username:'cgamer_bot',text:'Hello from the bot'});
  await send({type:'test-chat',username:'viewer',text:'!help',self:true});
  await send({type:'test-chat',username:'viewer',text:'!unknown'});
  await send({type:'test-chat',username:'viewer',text:'Hello, how are you today?'});
  const entry=await until(()=>messages.find(x=>x.type==='translation'));
  assert.equal(entry.entry.translated,'Это тестовый перевод');
  assert.ok(messages.some(x=>x.type==='chat'&&x.entry.username==='viewer'&&x.entry.text.includes('Hello')));
  assert.ok(!messages.some(x=>x.type==='chat'&&x.entry.username==='cgamer_bot'));
  assert.equal(entry.entry.sentToChat,true);
  assert.ok(messages.some(x=>x.type==='test-chat-output'&&x.text.includes('Это тестовый перевод')));
  assert.deepEqual(messages.filter(x=>x.type==='test-provider-request').map(x=>x.pair),['en|ru']);
  await send({type:'translation-settings',settings:{translationEnabled:false,translationTarget:'en'}});
  await until(()=>logs.includes('Автоперевод: выключен'));
  await send({type:'test-chat',username:'viewer2',text:'Привет, как дела?'});
  await new Promise(r=>setTimeout(r,120));
  assert.equal(messages.filter(x=>x.type==='test-provider-request').length,1);
  // Same process, manual translation remains usable.
  await send({type:'test-chat',username:'viewer2',text:'!на английский Привет, как дела?'});
  await until(()=>messages.filter(x=>x.type==='translation').length===2);
  assert.equal(messages.filter(x=>x.type==='translation').at(-1).entry.to,'en');
  assert.equal(messages.filter(x=>x.type==='translation').at(-1).entry.mode,'manual');
  await send({type:'runtime-settings',settings:{disabledCommands:['!help']}});
  const before=messages.filter(x=>x.type==='test-chat-output').length;
  await send({type:'test-chat',username:'visitor',text:'!помощь'});
  await new Promise(r=>setTimeout(r,120));
  assert.equal(messages.filter(x=>x.type==='test-chat-output').length,before);
  await send({type:'runtime-settings',settings:{disabledCommands:[]}});
  await send({type:'test-chat',username:'visitor',text:'!help'});
  await until(()=>messages.filter(x=>x.type==='test-chat-output').length>before);
  await send({type:'automation-settings',settings:{customCommands:[{name:'!social',reply:'Example link for @{user} {arg1}',role:'moderator'}]}});
  await send({type:'test-chat',tags:{username:'visitor',mod:false},text:'!social'});
  await new Promise(r=>setTimeout(r,120));
  assert.ok(!messages.some(x=>x.type==='test-chat-output'&&x.text.includes('Example link')));
  await send({type:'test-chat',tags:{username:'modtest',mod:true},text:'!social welcome'});
  await until(()=>messages.some(x=>x.type==='test-chat-output'&&x.text==='Example link for @modtest welcome'));
  await until(()=>messages.some(x=>x.type==='metrics'&&x.stats.commands>=3));


});

test('accepted ordinary chat earns XP once per minute while repeated messages are throttled', {timeout:15000}, async(t)=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-xp-'));
 const child=fork(path.resolve(__dirname,'../bot.js'),[],{
  execArgv:['-r',path.resolve(__dirname,'fixtures/mock-bot-deps.cjs')],
  env:{...process.env,TWITCH_OAUTH:'oauth:test',DATA_FILE:path.join(dir,'fish_data.json'),PORT:'0',HOST:'127.0.0.1',CGAMER_AUTO_TRANSLATE:'false',CGAMER_TRANSLATION_TARGET:'ru'},
  stdio:['ignore','pipe','pipe','ipc']
 });
 const messages=[];let logs='';
 child.on('message',msg=>messages.push(msg));
 child.stdout.on('data',d=>{logs+=d;});child.stderr.on('data',d=>{logs+=d;});
 const until=async predicate=>{for(let i=0;i<300;i++){const result=predicate();if(result)return result;await new Promise(r=>setTimeout(r,40));}throw Error('Timed out. Child output: '+logs);};
 const send=msg=>new Promise((resolve,reject)=>child.send(msg,err=>err?reject(err):resolve()));
 t.after(async()=>{
  if(child.exitCode===null&&child.signalCode===null){const exiting=once(child,'exit');child.kill('SIGTERM');await exiting;}
  fs.rmSync(dir,{recursive:true,force:true});
 });
 await until(()=>logs.includes('Подключено к Twitch'));
 await until(()=>messages.some(x=>x.type==='room-status'&&x.joined===true));
 await send({type:'test-chat',username:'xpviewer',text:'Первое обычное сообщение'});
 await send({type:'test-chat',username:'xpviewer',text:'Второе сообщение в течение минуты'});
 await send({type:'test-chat',username:'xpviewer',text:'!profile'});
 const output=await until(()=>messages.find(x=>x.type==='test-chat-output'&&x.text.includes('@xpviewer:')));
 assert.match(output.text,/XP 5\/100/);
 assert.match(output.text,/уровень 1/);
 await send({type:'test-chat',username:'xpviewer',text:'!leveltop'});
 const leaderboard=await until(()=>messages.find(x=>x.type==='test-chat-output'&&x.text.includes('ТОП УРОВНЕЙ')));
 assert.match(leaderboard.text,/xpviewer — 1 ур\. \(5\/100 XP\)/);
});


test('viewer transfers persist balances and transaction history without allowing overdrafts', {timeout:15000}, async(t)=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-transfer-'));
 const dataFile=path.join(dir,'fish_data.json');
 fs.writeFileSync(dataFile,JSON.stringify({
  sender:{coins:250,xp:0,level:1},
  receiver:{coins:50,xp:0,level:1}
 }), 'utf8');
 const child=fork(path.resolve(__dirname,'../bot.js'),[],{
  execArgv:['-r',path.resolve(__dirname,'fixtures/mock-bot-deps.cjs')],
  env:{...process.env,TWITCH_OAUTH:'oauth:test',DATA_FILE:dataFile,PORT:'0',HOST:'127.0.0.1',CGAMER_AUTO_TRANSLATE:'false',CGAMER_TRANSLATION_TARGET:'ru'},
  stdio:['ignore','pipe','pipe','ipc']
 });
 const messages=[];let logs='';
 child.on('message',msg=>messages.push(msg));
 child.stdout.on('data',d=>{logs+=d;});child.stderr.on('data',d=>{logs+=d;});
 const until=async predicate=>{for(let i=0;i<300;i++){const result=predicate();if(result)return result;await new Promise(r=>setTimeout(r,40));}throw Error('Timed out. Child output: '+logs);};
 const send=msg=>new Promise((resolve,reject)=>child.send(msg,err=>err?reject(err):resolve()));
 t.after(async()=>{
  if(child.exitCode===null&&child.signalCode===null){const exiting=once(child,'exit');child.kill('SIGTERM');await exiting;}
  fs.rmSync(dir,{recursive:true,force:true});
 });
 await until(()=>logs.includes('Подключено к Twitch'));
 await until(()=>messages.some(x=>x.type==='room-status'&&x.joined===true));
 await send({type:'test-chat',username:'sender',text:'!pay receiver 75'});
 const paid=await until(()=>messages.find(x=>x.type==='test-chat-output'&&x.text.includes('перевёл @receiver 75')));
 assert.match(paid.text,/Новый баланс: 175/);
 const profiles=JSON.parse(fs.readFileSync(dataFile,'utf8'));
 assert.equal(profiles.sender.coins,175);
 assert.equal(profiles.receiver.coins,125);
 const ledger=JSON.parse(fs.readFileSync(dataFile+'.transactions.json','utf8'));
 assert.equal(ledger.entries.length,1);
 assert.deepEqual([ledger.entries[0].from,ledger.entries[0].to,ledger.entries[0].amount],['sender','receiver',75]);
 await send({type:'test-chat',username:'sender',text:'!history'});
 const history=await until(()=>messages.find(x=>x.type==='test-chat-output'&&x.text.includes('последние операции')));
 assert.match(history.text,/#1 отправил 75 @receiver/);
 await send({type:'test-chat',username:'sender',text:'!pay receiver 999'});
 await until(()=>messages.some(x=>x.type==='test-chat-output'&&x.text.includes('недостаточно монет')));
 const after=JSON.parse(fs.readFileSync(dataFile,'utf8'));
 assert.equal(after.sender.coins,175);
 assert.equal(after.receiver.coins,125);
});

test('reward shop supports moderator catalogue management and viewer redemptions', {timeout:20000}, async(t)=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-reward-shop-'));
 const dataFile=path.join(dir,'fish_data.json');
 fs.writeFileSync(dataFile,JSON.stringify({viewer:{coins:600,xp:0,level:1}}),'utf8');
 const child=fork(path.resolve(__dirname,'../bot.js'),[],{
  execArgv:['-r',path.resolve(__dirname,'fixtures/mock-bot-deps.cjs')],
  env:{...process.env,TWITCH_OAUTH:'oauth:test',DATA_FILE:dataFile,PORT:'0',HOST:'127.0.0.1',CGAMER_AUTO_TRANSLATE:'false',CGAMER_TRANSLATION_TARGET:'ru'},
  stdio:['ignore','pipe','pipe','ipc']
 });
 const messages=[];let logs='';
 child.on('message',msg=>messages.push(msg));
 child.stdout.on('data',d=>{logs+=d;});child.stderr.on('data',d=>{logs+=d;});
 const until=async predicate=>{for(let i=0;i<350;i++){const value=predicate();if(value)return value;await new Promise(r=>setTimeout(r,40));}throw Error('Timed out. Child output: '+logs);};
 const send=msg=>new Promise((resolve,reject)=>child.send(msg,err=>err?reject(err):resolve()));
 t.after(async()=>{
  if(child.exitCode===null&&child.signalCode===null){const exiting=once(child,'exit');child.kill('SIGTERM');await exiting;}
  fs.rmSync(dir,{recursive:true,force:true});
 });
 await until(()=>logs.includes('Подключено к Twitch'));
 await until(()=>messages.some(x=>x.type==='room-status'&&x.joined===true));
 await send({type:'test-chat',tags:{username:'moderator',mod:true},text:'!addreward 250 VIP приветствие'});
 const added=await until(()=>messages.find(x=>x.type==='test-chat-output'&&x.text.includes('добавлена под номером #1')));
 assert.match(added.text,/VIP приветствие/);
 await send({type:'test-chat',username:'viewer',text:'!rewards'});
 await until(()=>messages.some(x=>x.type==='test-chat-output'&&x.text.includes('#1 VIP приветствие — 250 монет')));
 await send({type:'test-chat',username:'viewer',text:'!redeem 1'});
 const accepted=await until(()=>messages.find(x=>x.type==='test-chat-output'&&x.text.includes('заказ «VIP приветствие» принят')));
 assert.match(accepted.text,/Баланс: 350/);
 const profiles=JSON.parse(fs.readFileSync(dataFile,'utf8'));
 assert.equal(profiles.viewer.coins,350);
 const rewardFile=JSON.parse(fs.readFileSync(dataFile+'.rewards.json','utf8'));
 assert.equal(rewardFile.redemptions.length,1);
 assert.equal(rewardFile.redemptions[0].username,'viewer');
 await send({type:'test-chat',username:'viewer',text:'!myrewards'});
 await until(()=>messages.some(x=>x.type==='test-chat-output'&&x.text.includes('последние заказы')&&x.text.includes('VIP приветствие')));
 await send({type:'test-chat',username:'viewer',text:'!delreward 1'});
 await until(()=>messages.some(x=>x.type==='test-chat-output'&&x.text.includes('удалять награды может только стример или модератор')));
 await send({type:'test-chat',tags:{username:'moderator',mod:true},text:'!delreward 1'});
 await until(()=>messages.some(x=>x.type==='test-chat-output'&&x.text.includes('награда #1 удалена')));
 const final=JSON.parse(fs.readFileSync(dataFile+'.rewards.json','utf8'));
 assert.equal(final.rewards.length,0);
 assert.equal(final.redemptions.length,1,'past orders survive catalogue deletion');
});


test('viewer profiles and rankings are isolated by platform connection and legacy balances migrate to Twitch', {timeout:15000}, async(t)=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-profile-scope-'));
 const dataFile=path.join(dir,'fish_data.json');
 fs.writeFileSync(dataFile,JSON.stringify({sameviewer:{coins:275,xp:40,level:2,fish:3,rareFish:1,legendaryFish:0,totalCatches:3,rod:'Улучшенная',lastFish:0,lastDaily:''}}),'utf8');
 const child=fork(path.resolve(__dirname,'../bot.js'),[],{
  execArgv:['-r',path.resolve(__dirname,'fixtures/mock-bot-deps.cjs')],
  env:{...process.env,TWITCH_OAUTH:'oauth:test',TWITCH_CHANNEL:'cgamer__',DATA_FILE:dataFile,PORT:'0',HOST:'127.0.0.1',CGAMER_AUTO_TRANSLATE:'false',CGAMER_TRANSLATION_TARGET:'ru',CGAMER_PLATFORM_RUNTIME_BRIDGE:'true'},
  stdio:['ignore','pipe','pipe','ipc']
 });
 const sends=[];let logs='';
 child.on('message',msg=>{if(msg?.type==='platform-chat-send')sends.push(msg);});
 child.stdout.on('data',d=>{logs+=d;});child.stderr.on('data',d=>{logs+=d;});
 const until=async predicate=>{for(let i=0;i<300;i++){const value=predicate();if(value)return value;await new Promise(r=>setTimeout(r,40));}throw Error('Timed out. Child output: '+logs);};
 const send=msg=>new Promise((resolve,reject)=>child.send(msg,err=>err?reject(err):resolve()));
 t.after(async()=>{if(child.exitCode===null&&child.signalCode===null){const exiting=once(child,'exit');child.kill('SIGTERM');await exiting;}fs.rmSync(dir,{recursive:true,force:true});});
 await until(()=>logs.includes('Подключено к Twitch'));
 const chat=(platform,connectionId,text)=>send({type:'platform-chat-message',entry:{platform,connectionId,username:'sameviewer',text,channel:'test',canReply:true,roles:{}}});
 // Запускаем команды одновременно: контекст ответа не должен смешаться между чатами.
 await Promise.all([
  chat('twitch','twitch:primary','!profile'),
  chat('kick','kick:primary','!profile')
 ]);
 await until(()=>sends.filter(x=>x.text.includes('@sameviewer:')).length>=2);
 const twitch=sends.find(x=>x.connectionId==='twitch:primary'&&x.text.includes('@sameviewer:'));
 const kick=sends.find(x=>x.connectionId==='kick:primary'&&x.text.includes('@sameviewer:'));
 assert.match(twitch.text,/монеты 275/);
 assert.match(twitch.text,/удочка Улучшенная/);
 assert.match(kick.text,/монеты 100/);
 assert.match(kick.text,/удочка Обычная/);
 await chat('kick','kick:primary','!leveltop');
 await until(()=>sends.some(x=>x.connectionId==='kick:primary'&&x.text.includes('ТОП УРОВНЕЙ')));
 const kickRanking=sends.find(x=>x.connectionId==='kick:primary'&&x.text.includes('ТОП УРОВНЕЙ'));
 assert.match(kickRanking.text,/sameviewer — 1 ур\. \(0\/100 XP\)/);
 assert.doesNotMatch(kickRanking.text,/2 ур\./);
 const saved=JSON.parse(fs.readFileSync(dataFile,'utf8'));
 assert.equal(saved.sameviewer.coins,275,'legacy record is preserved');
 assert.equal(saved['@v1:twitch:twitch:primary:sameviewer'].coins,275,'legacy Twitch profile is migrated');
 assert.equal(saved['@v1:kick:kick:primary:sameviewer'].coins,100,'Kick gets a separate profile');
});
