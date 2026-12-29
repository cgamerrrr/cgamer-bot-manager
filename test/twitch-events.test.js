'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { normalizeTwitchEvent, attachTwitchEvents } = require('../twitch-events');

test('normalizes subscription payload and strips channel prefix', () => {
  assert.deepEqual(normalizeTwitchEvent('twitch.subscription', {
    channel: '#MyChannel', username: 'Viewer', tier: '1000', months: '3', message: ' Hello\nworld '
  }), {
    type: 'twitch.subscription',
    payload: { platform: 'twitch', channel: 'mychannel', username: 'viewer', tier: '1000', months: 3, message: 'Hello world' }
  });
});

test('rejects unknown events and bounds unsafe numeric values', () => {
  assert.equal(normalizeTwitchEvent('twitch.unknown', { username: 'viewer' }), null);
  assert.deepEqual(normalizeTwitchEvent('twitch.follow', { channel: '#Room', username: 'NewViewer', followedAt: '2026-12-25T12:00:00Z' }), { type: 'twitch.follow', payload: { platform: 'twitch', channel: 'room', username: 'newviewer', followedAt: '2026-12-25T12:00:00Z' } });
  const event = normalizeTwitchEvent('twitch.cheer', { username: 'viewer', bits: -5, message: 'x'.repeat(300) });
  assert.equal(event.payload.bits, 0);
  assert.equal(event.payload.message.length, 200);
});

test('bridges Twitch subscription, cheer and raid events and can detach', () => {
  const client = new EventEmitter();
  const received = [];
  const detach = attachTwitchEvents(client, event => received.push(event));
  client.emit('subscription', '#room', 'newviewer', { plan: '1000' }, 'welcome', { 'msg-param-cumulative-months': '2' });
  client.emit('cheer', '#room', { username: 'bitsviewer', bits: '250' }, 'great stream');
  client.emit('raided', '#room', 'raider', 42);
  client.emit('anonsubgift', '#room', 1, 'giftedviewer', { plan: '1000' });
  assert.deepEqual(received.map(event => event.type), ['twitch.subscription', 'twitch.cheer', 'twitch.raid', 'twitch.subscription.gift']);
  assert.equal(received[0].payload.months, 2);
  assert.equal(received[1].payload.bits, 250);
  assert.equal(received[2].payload.viewers, 42);
  assert.equal(received[3].payload.username, 'anonymous');
  detach();
  client.emit('raided', '#room', 'later', 10);
  assert.equal(received.length, 4);
});

test('normalizes Twitch channel point redemption events without unsafe values',()=>{
 const event=normalizeTwitchEvent('twitch.channel-points-redemption',{channel:'MyChannel',username:'Viewer',redemptionId:'redeem-1',rewardId:'reward-1',rewardTitle:'Рыбалка',rewardCost:'250',userInput:'  test\ninput ',redeemedAt:'2026-12-28T12:00:00Z'});
 assert.deepEqual(event,{type:'twitch.channel-points-redemption',payload:{platform:'twitch',channel:'mychannel',username:'viewer',redemptionId:'redeem-1',rewardId:'reward-1',rewardTitle:'Рыбалка',rewardCost:250,userInput:'test input',redeemedAt:'2026-12-28T12:00:00Z'}});
});
