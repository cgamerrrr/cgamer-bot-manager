'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeTwitchChatMessage } = require('../twitch-chat-adapter');

const base = {
  channel: '#streamer',
  expectedChannel: '#streamer',
  tags: { username: 'Viewer', mod: true, badges: { broadcaster: '1', founder: '1' } },
  message: '  hello chat  '
};

test('normalizes Twitch messages to the shared platform contract', () => {
  assert.deepEqual(normalizeTwitchChatMessage(base), {
    platform: 'twitch',
    connectionId: 'twitch:primary',
    username: 'viewer',
    text: 'hello chat',
    channel: 'streamer',
    roles: { moderator: true, broadcaster: true, subscriber: true }
  });
});

test('recognizes moderator, broadcaster and subscriber role signals', () => {
  const message = normalizeTwitchChatMessage({
    ...base,
    tags: { username: 'owner', badges: { moderator: '1' }, subscriber: false }
  });
  assert.deepEqual(message.roles, { moderator: true, broadcaster: false, subscriber: false });
  const subscriber = normalizeTwitchChatMessage({
    ...base,
    tags: { username: 'sub', subscriber: true, badges: {} }
  });
  assert.equal(subscriber.roles.subscriber, true);
});

test('ignores self messages, shutdown traffic and other channels', () => {
  assert.equal(normalizeTwitchChatMessage({ ...base, self: true }), null);
  assert.equal(normalizeTwitchChatMessage({ ...base, shuttingDown: true }), null);
  assert.equal(normalizeTwitchChatMessage({ ...base, channel: '#other' }), null);
});

test('rejects empty identities, empty text and overlong messages', () => {
  assert.equal(normalizeTwitchChatMessage({ ...base, tags: {} }), null);
  assert.equal(normalizeTwitchChatMessage({ ...base, message: '   ' }), null);
  assert.equal(normalizeTwitchChatMessage({ ...base, message: 'x'.repeat(501) }), null);
});
