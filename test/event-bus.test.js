'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createEventBus,EVENT_TYPE}=require('../event-bus');

test('event bus publishes ordered immutable events and replays after a cursor',()=>{
  let tick=0;
  const bus=createEventBus({maxHistory:4,now:()=>new Date(Date.UTC(2026,0,1,0,0,tick++))});
  const first=bus.publish('connection.changed',{state:'connected'});
  const second=bus.publish('metrics.updated',{messages:12});
  assert.deepEqual([first.id,second.id],[1,2]);
  assert.equal(first.time,'2026-01-01T00:00:00.000Z');
  const replay=[];
  const unsubscribe=bus.subscribe(event=>replay.push(event),{replayAfter:1});
  assert.deepEqual(replay.map(event=>event.type),['metrics.updated']);
  bus.publish('chat.message',{username:'viewer',text:'hello'});
  assert.equal(replay.at(-1).id,3);
  unsubscribe();
  bus.publish('chat.message',{username:'other',text:'later'});
  assert.equal(replay.length,2);
});

test('history is bounded, cursor-safe, and supports an empty result',()=>{
  const bus=createEventBus({maxHistory:2});
  bus.publish('one');bus.publish('two');bus.publish('three');
  assert.equal(bus.size,2);
  assert.deepEqual(bus.getHistory().map(event=>event.id),[2,3]);
  assert.deepEqual(bus.getHistory({afterId:3}),[]);
  assert.deepEqual(bus.getHistory({limit:0}),[]);
  assert.deepEqual(bus.getHistory({afterId:-10}).map(event=>event.id),[2,3]);
});

test('payload is copied and validated; invalid event types are rejected',()=>{
  const bus=createEventBus();
  const payload={nested:{value:1}};
  const event=bus.publish('settings.saved',payload);
  payload.nested.value=2;
  assert.equal(event.payload.nested.value,1);
  assert.equal(Object.isFrozen(event),true);
  assert.equal(Object.isFrozen(event.payload),true);
  assert.equal(Object.isFrozen(event.payload.nested),true);
  assert.throws(()=>bus.publish('Invalid Type'),TypeError);
  assert.throws(()=>bus.publish('bad',[]),TypeError);
  assert.throws(()=>bus.subscribe('not a function'),TypeError);
  assert.equal(EVENT_TYPE.test('chat.message'),true);
  assert.equal(EVENT_TYPE.test('bad event'),false);
});

test('a throwing listener does not block other subscribers or future events',()=>{
  const bus=createEventBus();
  const received=[];
  bus.subscribe(()=>{throw Error('consumer failed');});
  bus.subscribe(event=>received.push(event.id));
  bus.publish('first');
  bus.publish('second');
  assert.deepEqual(received,[1,2]);
});


test('restores validated history and continues IDs without replaying old events',()=>{
  const bus=createEventBus({maxHistory:3});
  const count=bus.restore([
    {id:4,type:'chat.message',time:'2026-01-01T00:00:00.000Z',payload:{text:'hello'}},
    {id:2,type:'bad type',time:'2026-01-01T00:00:00.000Z',payload:{}},
    {id:5,type:'metrics.updated',time:'not-a-date',payload:{}},
    {id:6,type:'connection.changed',time:'2026-01-02T00:00:00.000Z',payload:{state:'online'}},
    {id:7,type:'chat.message',time:'2026-01-03T00:00:00.000Z',payload:{text:'latest'}}
  ]);
  assert.equal(count,3);
  assert.deepEqual(bus.getHistory().map(event=>event.id),[4,6,7]);
  assert.equal(bus.publish('chat.message',{text:'new'}).id,8);
  assert.throws(()=>bus.restore({}),TypeError);
});
