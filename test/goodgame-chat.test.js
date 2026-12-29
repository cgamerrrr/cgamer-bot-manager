'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {normalizeGoodGameMessage,normalizeChannelId,createGoodGameChat,ENDPOINT}=require('../goodgame-chat');
test('GoodGame accepts numeric chat IDs only',()=>{
 assert.equal(normalizeChannelId('5'),'5');
 assert.equal(normalizeChannelId('123456789012'),'123456789012');
 for(const value of ['0','-1','abc','5/../6','1234567890123',''])assert.equal(normalizeChannelId(value),'');
});
test('GoodGame message normalizer validates channel and bounds user content',()=>{
 assert.equal(normalizeGoodGameMessage({channel_id:'6',user_name:'viewer',text:'hello'},'5'),null);
 assert.equal(normalizeGoodGameMessage({channel_id:'5',user_name:' ',text:'hello'},'5'),null);
 const entry=normalizeGoodGameMessage({channel_id:'5',user_name:' viewer\nname ',text:'hello\u0000 world',timestamp:1700000000},'5');
 assert.equal(entry.platform,'goodgame');
 assert.equal(entry.username,'viewer name');
 assert.equal(entry.text,'hello  world');
 assert.equal(entry.channel,'5');
 assert.equal(entry.time,new Date(1700000000*1000).toISOString());
 assert.equal(normalizeGoodGameMessage({channel_id:'5',user_name:'x',text:'x'.repeat(700)},'5').text.length,500);
});
test('GoodGame message normalizer safely falls back for out-of-range timestamps',()=>{
 const entry=normalizeGoodGameMessage({channel_id:'5',user_name:'viewer',text:'hello',timestamp:1e100},'5');
 assert.equal(entry.username,'viewer');
 assert.equal(Number.isFinite(Date.parse(entry.time)),true);
});

test('GoodGame guest chat joins the selected room and forwards only new matching messages',()=>{
 const sent=[],events=[],handlers={};
 class MockSocket{
  constructor(url){this.url=url;this.readyState=0;this.listeners={};handlers.socket=this;}
  addEventListener(name,fn){this.listeners[name]=fn;}
  send(raw){sent.push(JSON.parse(raw));}
  close(){this.readyState=3;this.listeners.close?.();}
  emit(name,data){this.listeners[name]?.(data);}
 }
 const manager=createGoodGameChat({WebSocketImpl:MockSocket,onChat:e=>events.push(e)});
 assert.equal(manager.start({channelId:'42'}).ok,true);
 const ws=handlers.socket;assert.equal(ws.url,ENDPOINT);
 ws.readyState=1;ws.emit('open');
 assert.ok(sent.some(x=>x.type==='auth'&&x.data.user_id===0));
 assert.ok(sent.some(x=>x.type==='join'&&x.data.channel_id==='42'));
 ws.emit('message',{data:JSON.stringify({type:'success_join',data:{channel_id:'42'}})});
 assert.equal(manager.snapshot().status,'receiving');
 ws.emit('message',{data:JSON.stringify({type:'message',data:{channel_id:'42',user_name:'viewer',text:'hello',timestamp:1700000000}})});
 ws.emit('message',{data:JSON.stringify({type:'message',data:{channel_id:'99',user_name:'other',text:'ignore'}})});
 assert.equal(events.length,1);assert.equal(events[0].text,'hello');
 manager.stop();assert.equal(manager.snapshot().status,'stopped');
});


test('GoodGame reconnects after socket error without waiting for a close event',()=>{
 const handlers={};let retry=null;let created=0;
 class MockSocket{
  constructor(){this.readyState=0;this.listeners={};created++;handlers.socket=this;}
  addEventListener(name,fn){this.listeners[name]=fn;}
  send(){}
  close(){this.closed=true;}
  emit(name,data){this.listeners[name]?.(data);}
 }
 const manager=createGoodGameChat({
  WebSocketImpl:MockSocket,
  setTimeoutFn:fn=>{retry=fn;return 1;},
  clearTimeoutFn:()=>{}
 });
 assert.equal(manager.start({channelId:'42'}).ok,true);
 const first=handlers.socket;
 first.emit('error');
 assert.equal(first.closed,true);
 assert.equal(manager.snapshot().status,'reconnecting');
 assert.equal(manager.snapshot().lastError,'Ошибка соединения с сервером GoodGame.');
 assert.equal(created,1);
 retry();
 assert.equal(created,2);
 assert.equal(manager.snapshot().status,'connecting');
 manager.stop();
});


test('GoodGame backs off across repeated room join timeouts',()=>{
 const handlers={};const timers=[];let created=0;
 class MockSocket{
  constructor(){this.readyState=0;this.listeners={};created++;handlers.socket=this;}
  addEventListener(name,fn){this.listeners[name]=fn;}
  send(){}
  close(){this.closed=true;}
  emit(name,data){this.listeners[name]?.(data);}
 }
 const manager=createGoodGameChat({
  WebSocketImpl:MockSocket,
  setTimeoutFn:(fn,delay)=>{timers.push({fn,delay});return timers.length;},
  clearTimeoutFn:()=>{},
  setIntervalFn:()=>1,
  clearIntervalFn:()=>{}
 });
 assert.equal(manager.start({channelId:'42'}).ok,true);
 let socket=handlers.socket;
 socket.readyState=1;socket.emit('open');
 assert.equal(manager.snapshot().status,'joining');
 // Timer 0 is the connection timeout (cleared by open); timer 1 is the room-join timeout.
 assert.equal(timers[1].delay,15000);
 timers[1].fn();
 assert.equal(socket.closed,true);
 assert.equal(manager.snapshot().status,'reconnecting');
 assert.equal(manager.snapshot().lastError,'Сервер GoodGame не подтвердил вход в чат.');
 assert.equal(timers[2].delay,1000);
 timers[2].fn();
 assert.equal(created,2);
 socket=handlers.socket;
 socket.readyState=1;socket.emit('open');
 assert.equal(timers[4].delay,15000);
 timers[4].fn();
 assert.equal(socket.closed,true);
 assert.equal(manager.snapshot().status,'reconnecting');
 assert.equal(timers[5].delay,2000);
 manager.stop();
});


test('GoodGame reconnects when sending the initial auth frame throws',()=>{
 const handlers={};let retry=null;
 class MockSocket{
  constructor(){this.readyState=1;this.listeners={};handlers.socket=this;}
  addEventListener(name,fn){this.listeners[name]=fn;}
  send(){throw new Error('socket send failed');}
  close(){this.closed=true;}
  emit(name,data){this.listeners[name]?.(data);}
 }
 const manager=createGoodGameChat({
  WebSocketImpl:MockSocket,
  setTimeoutFn:fn=>{retry=fn;return 1;},
  clearTimeoutFn:()=>{}
 });
 assert.equal(manager.start({channelId:'42'}).ok,true);
 const ws=handlers.socket;
 ws.emit('open');
 assert.equal(ws.closed,true);
 assert.equal(manager.snapshot().status,'reconnecting');
 assert.equal(manager.snapshot().lastError,'Не удалось отправить данные в чат GoodGame.');
 assert.equal(retry instanceof Function,true);
 manager.stop();
});


test('GoodGame reconnects when a WebSocket never opens',()=>{
 const handlers={};const timers=[];let created=0;
 class MockSocket{
  constructor(){this.readyState=0;this.listeners={};created++;handlers.socket=this;}
  addEventListener(name,fn){this.listeners[name]=fn;}
  send(){}
  close(){this.closed=true;}
 }
 const manager=createGoodGameChat({
  WebSocketImpl:MockSocket,
  setTimeoutFn:(fn,delay)=>{timers.push({fn,delay});return timers.length;},
  clearTimeoutFn:()=>{}
 });
 assert.equal(manager.start({channelId:'42'}).ok,true);
 assert.equal(manager.snapshot().status,'connecting');
 assert.equal(timers[0].delay,15000);
 timers[0].fn();
 assert.equal(handlers.socket.closed,true);
 assert.equal(manager.snapshot().status,'reconnecting');
 assert.equal(manager.snapshot().lastError,'Время ожидания соединения GoodGame истекло.');
 assert.equal(timers[1].delay,1000);
 timers[1].fn();
 assert.equal(created,2);
 assert.equal(manager.snapshot().status,'connecting');
 manager.stop();
});


test('GoodGame resolves a channel handle automatically before joining as a guest',async()=>{
 const handlers={},sent=[];
 class MockSocket{
  constructor(url){this.url=url;this.readyState=0;this.listeners={};handlers.socket=this;}
  addEventListener(name,fn){this.listeners[name]=fn;}
  send(raw){sent.push(JSON.parse(raw));}
  close(){this.readyState=3;this.listeners.close?.();}
  emit(name,data){this.listeners[name]?.(data);}
 }
 const manager=createGoodGameChat({
  WebSocketImpl:MockSocket,
  resolveChannelId:async handle=>{assert.equal(handle,'ExampleChannel');return '456';},
  setTimeoutFn:()=>1,clearTimeoutFn:()=>{},setIntervalFn:()=>1,clearIntervalFn:()=>{}
 });
 const result=await manager.start({handle:'ExampleChannel'});
 assert.equal(result.ok,true);
 assert.equal(manager.snapshot().channelId,'456');
 assert.equal(manager.snapshot().status,'connecting');
 const socket=handlers.socket;socket.readyState=1;socket.emit('open');
 assert.ok(sent.some(frame=>frame.type==='join'&&frame.data.channel_id==='456'));
 manager.stop();
});

test('GoodGame reports an unresolved public channel without opening a socket',async()=>{
 let sockets=0;
 class MockSocket{constructor(){sockets++;}}
 const manager=createGoodGameChat({WebSocketImpl:MockSocket,resolveChannelId:async()=>''});
 const result=await manager.start({handle:'MissingChannel'});
 assert.equal(result.ok,false);
 assert.match(result.message,/не вернул ID чата/i);
 assert.equal(sockets,0);
 assert.equal(manager.snapshot().status,'error');
 manager.shutdown();
});
