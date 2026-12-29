'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createTwitchChannelAdapter } = require('../channel-twitch-adapter');

class FakeClient extends EventEmitter {
  static instances = [];
  constructor(options) { super(); this.options = options; this.sent = []; this.disconnected = false; FakeClient.instances.push(this); }
  async connect() { return ['irc.chat.twitch.tv', 6697]; }
  async disconnect() { this.disconnected = true; }
  async say(channel, message) { this.sent.push({ channel, message }); }
}

test('creates an independent authenticated Twitch connection for one channel', async () => {
  FakeClient.instances = [];
  const messages = [];
  const connectionId = 'channel:twitch:creator';
  const created = createTwitchChannelAdapter({
    Client: FakeClient, channel: 'Creator', connectionId,
    username: 'bot_account', token: 'oauth:validtoken123',
    onMessage: entry => messages.push(entry)
  });
  assert.deepEqual(created.capabilities, { chatRead: true, chatWrite: true, events: false });
  assert.equal((await created.adapter.connect()).ok, true);
  const client = FakeClient.instances[0];
  assert.equal(client.options.identity.username, 'bot_account');
  assert.equal(client.options.identity.password, 'oauth:validtoken123');
  assert.deepEqual(client.options.channels, ['creator']);
  client.emit('message', '#creator', { username: 'viewer', badges: { vip: '1' } }, 'hello', false);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].connectionId, connectionId);
  assert.equal(messages[0].channel, 'creator');
  assert.equal((await created.adapter.send('hello back')).ok, true);
  assert.deepEqual(client.sent, [{ channel: 'creator', message: 'hello back' }]);
  assert.equal((await created.adapter.disconnect()).ok, true);
  assert.equal(client.disconnected, true);
});

test('isolates messages from another channel and self messages', async () => {
  FakeClient.instances = [];
  const messages = [];
  const created = createTwitchChannelAdapter({
    Client: FakeClient, channel: 'creator', connectionId: 'channel:twitch:creator',
    username: 'bot', token: 'oauth:validtoken123', onMessage: entry => messages.push(entry)
  });
  await created.adapter.connect();
  const client = FakeClient.instances[0];
  client.emit('message', '#other', { username: 'viewer' }, 'wrong room', false);
  client.emit('message', '#creator', { username: 'bot' }, 'self', true);
  assert.equal(messages.length, 0);
  await created.cleanup();
});

test('rejects invalid channel identity, token or runtime connection ID', () => {
  assert.throws(() => createTwitchChannelAdapter({
    Client: FakeClient, channel: 'creator', connectionId: 'twitch:creator',
    username: 'bot', token: 'oauth:validtoken123'
  }), TypeError);
  assert.throws(() => createTwitchChannelAdapter({
    Client: FakeClient, channel: 'creator', connectionId: 'channel:twitch:creator',
    username: 'bot', token: 'Bearer invalid'
  }), TypeError);
  assert.throws(() => createTwitchChannelAdapter({
    Client: FakeClient, channel: 'creator', connectionId: 'channel:twitch:creator',
    username: '', token: 'oauth:validtoken123'
  }), TypeError);
});
