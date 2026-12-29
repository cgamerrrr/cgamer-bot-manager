'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { mapNotification, createEventSubClient, SUBSCRIPTIONS } = require('../eventsub-client');

test('maps EventSub subscription, gift, cheer and raid notifications', () => {
  assert.deepEqual(mapNotification('channel.subscribe', {
    broadcaster_user_login: 'MyChannel', user_login: 'Viewer', tier: '1000'
  }), { type: 'twitch.subscription', payload: { channel: 'mychannel', username: 'viewer', tier: '1000', months: 0, message: '' } });
  assert.equal(mapNotification('channel.subscription.message', {
    broadcaster_user_login: 'room', user_login: 'viewer', tier: '2000', cumulative_months: 14, message: { text: 'hello' }
  }).payload.months, 14);
  assert.equal(mapNotification('channel.subscription.gift', {
    broadcaster_user_login: 'room', user_login: 'gifter', total: 5, tier: '1000'
  }).payload.count, 5);
  assert.equal(mapNotification('channel.cheer', {
    broadcaster_user_login: 'room', user_login: 'bits', bits: 250, message: 'gg'
  }).payload.bits, 250);
  assert.equal(mapNotification('channel.raid', {
    to_broadcaster_user_login: 'room', from_broadcaster_user_login: 'raider', viewers: 42
  }).payload.viewers, 42);
  assert.deepEqual(mapNotification('channel.follow', { broadcaster_user_login: 'room', user_login: 'newviewer', followed_at: '2026-12-25T12:00:00Z' }), { type: 'twitch.follow', payload: { channel: 'room', username: 'newviewer', followedAt: '2026-12-25T12:00:00Z' } });
  assert.equal(mapNotification('channel.subscribe', { broadcaster_user_login: 'My\nChannel', user_login: 'View\ter', tier: '1000' }).payload.channel, 'my channel');
  assert.equal(mapNotification('channel.subscribe', { broadcaster_user_login: 'room', user_login: 'View\ter', tier: '1000' }).payload.username, 'view er');
  assert.equal(mapNotification('channel.subscribe', { broadcaster_user_login: 'MyChannel', user_login: 'Viewer', tier: '1000' }).payload.username, 'viewer');
});

test('opens EventSub websocket, subscribes required event types and deduplicates messages', async () => {
  class FakeSocket {
    static instances = [];
    constructor(url) { this.url = url; this.listeners = {}; FakeSocket.instances.push(this); queueMicrotask(() => this.emit('open', {})); }
    addEventListener(name, callback) { (this.listeners[name] ||= []).push(callback); }
    emit(name, event) { for (const callback of this.listeners[name] || []) callback(event); }
    close() { this.emit('close', {}); }
  }
  const requests = [], received = [];
  const client = createEventSubClient({
    axios: { post: async (url, body, config) => { requests.push({ url, body, config }); return { status: 202 }; } },
    token: 'oauth:abc123', clientId: 'client-id', broadcasterId: '123',
    WebSocketImpl: FakeSocket, reconnectDelay: 1,
    onEvent: event => received.push(event)
  });
  client.start();
  await new Promise(resolve => setImmediate(resolve));
  const socket = FakeSocket.instances[0];
  socket.emit('message', { data: JSON.stringify({ metadata: { message_type: 'session_welcome' }, payload: { session: { id: 'session-1', keepalive_timeout_seconds: 30 } } }) });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests.length, SUBSCRIPTIONS.length);
  assert.ok(requests.every(request => request.body.transport.session_id === 'session-1'));
  assert.ok(requests.every(request => request.config.headers.Authorization === 'Bearer abc123'), 'EventSub requests must use the dedicated EventSub access token');
  const raidRequest = requests.find(request => request.body.type === 'channel.raid');
  assert.deepEqual(raidRequest.body.condition, { to_broadcaster_user_id: '123' });
  const followRequest = requests.find(request => request.body.type === 'channel.follow');
  assert.equal(followRequest.body.version, '2');
  assert.deepEqual(followRequest.body.condition, { broadcaster_user_id: '123', moderator_user_id: '123' });
  const notification = { metadata: { message_type: 'notification', message_id: 'event-1', subscription_type: 'channel.cheer' }, payload: { event: { broadcaster_user_login: 'room', user_login: 'viewer', bits: 100 } } };
  socket.emit('message', { data: JSON.stringify(notification) });
  socket.emit('message', { data: JSON.stringify(notification) });
  // WebSocket frame decoding is asynchronous (Blob/Buffer-compatible).
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(received.length, 1);
  assert.equal(received[0].payload.bits, 100);
  client.stop();
});

test('does not let an expired old-session keepalive close the migrated socket', async () => {
  class FakeSocket {
    static instances = [];
    constructor(url) { this.url = url; this.listeners = {}; this.closed = false; FakeSocket.instances.push(this); queueMicrotask(() => this.emit('open', {})); }
    addEventListener(name, callback) { (this.listeners[name] ||= []).push(callback); }
    emit(name, event) { for (const callback of this.listeners[name] || []) callback(event); }
    close() { this.closed = true; this.emit('close', {}); }
  }
  const timers = [];
  const errors = [];
  const client = createEventSubClient({
    axios: { post: async () => ({ status: 202 }) },
    token: 'oauth:abc123', clientId: 'client-id', broadcasterId: '123',
    WebSocketImpl: FakeSocket,
    setTimeoutFn: (callback, delay) => { const timer = { callback, delay, cleared: false, unref() {} }; timers.push(timer); return timer; },
    clearTimeoutFn: timer => { if (timer) timer.cleared = true; },
    onError: error => errors.push(error.message)
  });
  client.start();
  await new Promise(resolve => setImmediate(resolve));
  const oldSocket = FakeSocket.instances[0];
  oldSocket.emit('message', { data: JSON.stringify({ metadata: { message_type: 'session_welcome' }, payload: { session: { id: 'old-session', keepalive_timeout_seconds: 10 } } }) });
  await new Promise(resolve => setImmediate(resolve));
  const oldKeepalive = timers.find(timer => !timer.cleared && timer.delay === 15000);
  assert.ok(oldKeepalive, 'old session keepalive timer should be armed');
  oldSocket.emit('message', { data: JSON.stringify({ metadata: { message_type: 'session_reconnect' }, payload: { session: { reconnect_url: 'wss://eventsub.wss.twitch.tv/ws?keepalive-test' } } }) });
  await new Promise(resolve => setImmediate(resolve));
  const newSocket = FakeSocket.instances[1];
  assert.ok(newSocket, 'migration should create a new socket');
  oldKeepalive.callback();
  assert.equal(oldSocket.closed, false, 'stale old-session timer must not close the old socket during migration');
  assert.equal(newSocket.closed, false, 'new migration socket must remain open');
  newSocket.emit('message', { data: JSON.stringify({ metadata: { message_type: 'session_welcome' }, payload: { session: { id: 'new-session', keepalive_timeout_seconds: 10 } } }) });
  await new Promise(resolve => setImmediate(resolve));
  client.stop();
  assert.deepEqual(errors, [], 'stale old-session timeout must not be reported as a current connection failure');
});



test('includes Twitch API validation details in subscription errors', async () => {
  class FakeSocket {
    static instance;
    constructor() { this.listeners = {}; FakeSocket.instance = this; queueMicrotask(() => this.emit('open', {})); }
    addEventListener(name, callback) { (this.listeners[name] ||= []).push(callback); }
    emit(name, event) { for (const callback of this.listeners[name] || []) callback(event); }
    close() { this.emit('close', {}); }
  }
  const errors = [];
  const client = createEventSubClient({
    axios: { post: async () => {
      const error = new Error('Request failed');
      error.response = { status: 400, data: { message: 'The user does not have the required scope' } };
      throw error;
    } },
    token: 'oauth:abc123', clientId: 'client-id', broadcasterId: '123',
    WebSocketImpl: FakeSocket,
    onError: error => errors.push(error.message)
  });
  client.start();
  await new Promise(resolve => setImmediate(resolve));
  FakeSocket.instance.emit('message', { data: JSON.stringify({
    metadata: { message_type: 'session_welcome' },
    payload: { session: { id: 'session-error', keepalive_timeout_seconds: 30 } }
  }) });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(errors.length, SUBSCRIPTIONS.length);
  assert.ok(errors.every(message => /\(400, \d+ms\): The user does not have the required scope/.test(message)));
  client.stop();
});


test('decodes Blob EventSub frames and refreshes keepalive deadline', async () => {
  class FakeSocket {
    static instance;
    constructor() { this.listeners = {}; FakeSocket.instance = this; queueMicrotask(() => this.emit('open', {})); }
    addEventListener(name, callback) { (this.listeners[name] ||= []).push(callback); }
    emit(name, event) { for (const callback of this.listeners[name] || []) callback(event); }
    close() { this.emit('close', {}); }
  }
  const timers = [];
  const errors = [];
  const client = createEventSubClient({
    axios: { post: async () => ({ status: 202 }) },
    token: 'oauth:abc123', clientId: 'client-id', broadcasterId: '123',
    WebSocketImpl: FakeSocket,
    setTimeoutFn: (callback, delay) => { const timer = { callback, delay, cleared: false, unref() {} }; timers.push(timer); return timer; },
    clearTimeoutFn: timer => { if (timer) timer.cleared = true; },
    onError: error => errors.push(error.message)
  });
  client.start();
  await new Promise(resolve => setImmediate(resolve));
  const socket = FakeSocket.instance;
  await socket.emit('message', { data: new Blob([JSON.stringify({
    metadata: { message_type: 'session_welcome' },
    payload: { session: { id: 'blob-session', keepalive_timeout_seconds: 30 } }
  })]) });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(timers.filter(timer => timer.delay === 35000 && !timer.cleared).length, 1);
  await socket.emit('message', { data: new Blob([JSON.stringify({
    metadata: { message_type: 'session_keepalive' }, payload: {}
  })]) });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(timers.filter(timer => timer.delay === 35000 && !timer.cleared).length, 1);
  assert.deepEqual(errors, []);
  client.stop();
});

test('starts every EventSub subscription concurrently inside Twitch welcome window', async () => {
  class FakeSocket {
    static instance;
    constructor() { this.listeners = {}; FakeSocket.instance = this; queueMicrotask(() => this.emit('open', {})); }
    addEventListener(name, callback) { (this.listeners[name] ||= []).push(callback); }
    emit(name, event) { for (const callback of this.listeners[name] || []) callback(event); }
    close() { this.emit('close', {}); }
  }
  const requests = [];
  const pending = [];
  const client = createEventSubClient({
    axios: { post: (url, body) => {
      requests.push(body);
      return new Promise(resolve => pending.push(resolve));
    } },
    token: 'oauth:abc123', clientId: 'client-id', broadcasterId: '123',
    WebSocketImpl: FakeSocket
  });
  client.start();
  await new Promise(resolve => setImmediate(resolve));
  FakeSocket.instance.emit('message', { data: JSON.stringify({ metadata: { message_type: 'session_welcome' }, payload: { session: { id: 'session-concurrent', keepalive_timeout_seconds: 30 } } }) });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests.length, SUBSCRIPTIONS.length, 'all subscriptions must be in flight without waiting for earlier HTTP responses');
  for (const resolve of pending) resolve({ status: 202 });
  await new Promise(resolve => setImmediate(resolve));
  client.stop();
});


test('reports the HTTP status when Twitch rejects the WebSocket upgrade', async () => {
  class FakeSocket {
    static instance;
    constructor(url, options) { this.url = url; this.options = options; this.listeners = {}; this.nodeListeners = {}; FakeSocket.instance = this; }
    addEventListener(name, callback) { (this.listeners[name] ||= []).push(callback); }
    on(name, callback) { (this.nodeListeners[name] ||= []).push(callback); }
    emit(name, event) { for (const callback of this.listeners[name] || []) callback(event); }
    emitNode(name, ...args) { for (const callback of this.nodeListeners[name] || []) callback(...args); }
    close() {}
  }
  const errors = [];
  const client = createEventSubClient({
    axios: { post: async () => ({ status: 202 }) },
    token: 'oauth:abc123', clientId: 'client-id', broadcasterId: '123',
    WebSocketImpl: FakeSocket, onError: error => errors.push(error.message)
  });
  client.start();
  assert.equal(FakeSocket.instance.options.handshakeTimeout, 15000);
  FakeSocket.instance.emitNode('unexpected-response', {}, { statusCode: 403, statusMessage: 'Forbidden', resume() {} });
  assert.match(errors[0], /HTTP 403 Forbidden/);
  client.stop();
});

test('maps channel point redemption events for the fishing overlay',()=>{
 const event=mapNotification('channel.channel_points_custom_reward_redemption.add',{
  broadcaster_user_login:'MyChannel',user_login:'Viewer',id:'redeem-1',reward:{id:'reward-1',title:'Рыбалка',cost:250},user_input:'удачи',redeemed_at:'2026-12-28T12:00:00Z'
 });
 assert.deepEqual(event,{type:'twitch.channel-points-redemption',payload:{channel:'mychannel',username:'viewer',redemptionId:'redeem-1',rewardId:'reward-1',rewardTitle:'Рыбалка',rewardCost:250,userInput:'удачи',redeemedAt:'2026-12-28T12:00:00Z'}});
 assert.ok(SUBSCRIPTIONS.some(item=>item.type==='channel.channel_points_custom_reward_redemption.add'&&item.scope==='channel:read:redemptions'));
});
