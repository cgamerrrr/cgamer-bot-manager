'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createGoodGameChat}=require('../goodgame-chat');

function harness(options={}){
 const sent=[],handlers={},timers=[];
 class MockSocket{
  constructor(url){this.url=url;this.readyState=0;this.listeners={};handlers.socket=this;}
  addEventListener(name,fn){this.listeners[name]=fn;}
  send(raw){sent.push(JSON.parse(raw));}
  close(){this.readyState=3;this.closed=true;this.listeners.close?.();}
  emit(name,data){this.listeners[name]?.(data);}
 }
 const manager=createGoodGameChat({
  WebSocketImpl:MockSocket,
  setTimeoutFn:(fn,delay)=>{timers.push({fn,delay});return timers.length;},
  clearTimeoutFn:()=>{},
  setIntervalFn:()=>1,
  clearIntervalFn:()=>{},
  ...options
 });
 return {manager,sent,handlers,timers};
}

test('GoodGame authenticated chat waits for success_auth before joining and can send messages',()=>{
 const {manager,sent,handlers}=harness();
 const result=manager.start({channelId:'42',auth:{userId:'12345',token:'goodgame-token-value'}});
 assert.equal(result.ok,true);
 const ws=handlers.socket;ws.readyState=1;ws.emit('open');
 assert.ok(sent.some(frame=>frame.type==='auth'&&frame.data.user_id==='12345'&&frame.data.token==='goodgame-token-value'));
 assert.equal(sent.some(frame=>frame.type==='join'),false);
 ws.emit('message',{data:JSON.stringify({type:'success_auth',data:{user_id:'12345',user_name:'viewer'}})});
 assert.ok(sent.some(frame=>frame.type==='join'&&frame.data.channel_id==='42'));
 assert.equal(manager.snapshot().authenticated,true);
 ws.emit('message',{data:JSON.stringify({type:'success_join',data:{channel_id:'42'}})});
 assert.equal(manager.snapshot().status,'receiving');
 const sentResult=manager.send('Hello GoodGame');
 assert.equal(sentResult.ok,true);
 assert.ok(sent.some(frame=>frame.type==='send_message'&&frame.data.channel_id==='42'&&frame.data.text==='Hello GoodGame'));
 manager.stop();
 assert.equal(manager.snapshot().authenticated,false);
});

test('GoodGame refuses channel join confirmation before OAuth authentication',()=>{
 const {manager,sent,handlers}=harness();
 assert.equal(manager.start({channelId:'42',auth:{userId:'12345',token:'goodgame-token-value'}}).ok,true);
 const ws=handlers.socket;ws.readyState=1;ws.emit('open');
 ws.emit('message',{data:JSON.stringify({type:'success_join',data:{channel_id:'42'}})});
 assert.equal(manager.snapshot().status,'authenticating');
 assert.equal(manager.snapshot().authenticated,false);
 assert.equal(sent.some(frame=>frame.type==='join'),false);
 assert.equal(manager.send('must not send').ok,false);
 assert.equal(sent.some(frame=>frame.type==='send_message'),false);
 manager.stop();
});

test('GoodGame authenticated chat rejects mismatched authenticated identity',()=>{
 const {manager,sent,handlers,timers}=harness();
 assert.equal(manager.start({channelId:'42',auth:{userId:'12345',token:'goodgame-token-value'}}).ok,true);
 const ws=handlers.socket;ws.readyState=1;ws.emit('open');
 ws.emit('message',{data:JSON.stringify({type:'success_auth',data:{user_id:'99999',user_name:'other'}})});
 assert.equal(sent.some(frame=>frame.type==='join'),false);
 assert.equal(manager.snapshot().status,'error');
 assert.match(manager.snapshot().lastError,/другой аккаунт/i);
 assert.equal(timers.filter(timer=>timer.delay!==15000).length,0);
 assert.equal(manager.snapshot().authenticated,false);
 manager.stop();
});

test('GoodGame rejected OAuth credentials stop instead of reconnecting forever',()=>{
 const {manager,handlers,timers}=harness();
 assert.equal(manager.start({channelId:'42',auth:{userId:'12345',token:'goodgame-token-value'}}).ok,true);
 const ws=handlers.socket;ws.readyState=1;ws.emit('open');
 ws.emit('message',{data:JSON.stringify({type:'error',data:{message:'invalid token'}})});
 assert.equal(manager.snapshot().status,'error');
 assert.match(manager.snapshot().lastError,/отклонил авторизацию/i);
 assert.equal(ws.closed,true);
 assert.equal(timers.filter(timer=>timer.delay!==15000).length,0);
 assert.equal(manager.send('should not send').ok,false);
 manager.stop();
});

test('GoodGame authenticated chat times out if OAuth authentication is not confirmed',()=>{
 const {manager,handlers,timers}=harness();
 assert.equal(manager.start({channelId:'42',auth:{userId:'12345',token:'goodgame-token-value'}}).ok,true);
 const ws=handlers.socket;ws.readyState=1;ws.emit('open');
 const authTimeout=timers.filter(timer=>timer.delay===15000).at(-1);
 assert.ok(authTimeout);
 authTimeout.fn();
 assert.equal(ws.closed,true);
 assert.equal(manager.snapshot().status,'error');
 assert.match(manager.snapshot().lastError,/не подтвердил OAuth/i);
 assert.equal(timers.filter(timer=>timer.delay!==15000).length,0);
 manager.stop();
});

test('GoodGame clears authenticated state on unexpected socket close before reconnect',()=>{
 const {manager,handlers}=harness();
 assert.equal(manager.start({channelId:'42',auth:{userId:'12345',token:'goodgame-token-value'}}).ok,true);
 const ws=handlers.socket;ws.readyState=1;ws.emit('open');
 ws.emit('message',{data:JSON.stringify({type:'success_auth',data:{user_id:'12345'}})});
 ws.emit('message',{data:JSON.stringify({type:'success_join',data:{channel_id:'42'}})});
 assert.equal(manager.snapshot().authenticated,true);
 ws.emit('close');
 assert.equal(manager.snapshot().authenticated,false);
 assert.equal(manager.snapshot().status,'reconnecting');
 manager.stop();
});

test('GoodGame rejects incomplete authenticated credentials and keeps guest send read-only',()=>{
 const {manager,sent,handlers}=harness();
 assert.equal(manager.start({channelId:'42',auth:{userId:'12345',token:''}}).ok,false);
 assert.equal(manager.start({channelId:'42'}).ok,true);
 const ws=handlers.socket;ws.readyState=1;ws.emit('open');
 ws.emit('message',{data:JSON.stringify({type:'success_join',data:{channel_id:'42'}})});
 assert.equal(manager.snapshot().status,'receiving');
 assert.equal(manager.send('hello').ok,false);
 assert.equal(sent.some(frame=>frame.type==='send_message'),false);
 manager.stop();
});

test('GoodGame authenticated channel instances keep credentials and disconnects independent',()=>{
 const first=harness(),second=harness();
 assert.equal(first.manager.start({channelId:'42',auth:{userId:'111',token:'first-account-token'}}).ok,true);
 assert.equal(second.manager.start({channelId:'84',auth:{userId:'222',token:'second-account-token'}}).ok,true);
 const firstSocket=first.handlers.socket,secondSocket=second.handlers.socket;
 firstSocket.readyState=1;firstSocket.emit('open');
 secondSocket.readyState=1;secondSocket.emit('open');
 assert.ok(first.sent.some(frame=>frame.type==='auth'&&frame.data.user_id==='111'));
 assert.ok(second.sent.some(frame=>frame.type==='auth'&&frame.data.user_id==='222'));
 firstSocket.emit('message',{data:JSON.stringify({type:'success_auth',data:{user_id:'111'}})});
 secondSocket.emit('message',{data:JSON.stringify({type:'success_auth',data:{user_id:'222'}})});
 firstSocket.emit('message',{data:JSON.stringify({type:'success_join',data:{channel_id:'42'}})});
 secondSocket.emit('message',{data:JSON.stringify({type:'success_join',data:{channel_id:'84'}})});
 first.manager.stop();
 assert.equal(first.manager.snapshot().status,'stopped');
 assert.equal(second.manager.snapshot().status,'receiving');
 assert.equal(second.manager.send('still connected').ok,true);
 assert.ok(second.sent.some(frame=>frame.type==='send_message'&&frame.data.text==='still connected'));
 second.manager.stop();
});

test('GoodGame ignores a late duplicate success_auth after authentication has advanced',()=>{
 const {manager,sent,handlers}=harness();
 assert.equal(manager.start({channelId:'42',auth:{userId:'12345',token:'goodgame-token-value'}}).ok,true);
 const ws=handlers.socket;ws.readyState=1;ws.emit('open');
 ws.emit('message',{data:JSON.stringify({type:'success_auth',data:{user_id:'12345'}})});
 assert.equal(manager.snapshot().status,'joining');
 assert.equal(manager.snapshot().authenticated,true);
 const joinCount=sent.filter(frame=>frame.type==='join').length;
 ws.emit('message',{data:JSON.stringify({type:'success_auth',data:{user_id:'99999'}})});
 assert.equal(manager.snapshot().status,'joining');
 assert.equal(manager.snapshot().authenticated,true);
 assert.equal(sent.filter(frame=>frame.type==='join').length,joinCount);
 manager.stop();
});

test('GoodGame ignores success_join for a different channel while joining',()=>{
 const {manager,sent,handlers}=harness();
 assert.equal(manager.start({channelId:'42',auth:{userId:'12345',token:'goodgame-token-value'}}).ok,true);
 const ws=handlers.socket;ws.readyState=1;ws.emit('open');
 ws.emit('message',{data:JSON.stringify({type:'success_auth',data:{user_id:'12345'}})});
 assert.equal(manager.snapshot().status,'joining');
 ws.emit('message',{data:JSON.stringify({type:'success_join',data:{channel_id:'84'}})});
 assert.equal(manager.snapshot().status,'joining');
 assert.equal(manager.snapshot().authenticated,true);
 ws.emit('message',{data:JSON.stringify({type:'success_join',data:{channel_id:'42'}})});
 assert.equal(manager.snapshot().status,'receiving');
 manager.stop();
});
