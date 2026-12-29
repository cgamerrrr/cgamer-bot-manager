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
    twitchEmotes: [],
    twitchBadges: [
      { name: 'broadcaster', version: '1' },
      { name: 'founder', version: '1' }
    ],
    roles: { moderator: true, broadcaster: true, subscriber: true, vip: false }
  });
});

test('recognizes moderator, broadcaster, subscriber and VIP role signals', () => {
  const message = normalizeTwitchChatMessage({
    ...base,
    tags: { username: 'owner', badges: { moderator: '1' }, subscriber: false }
  });
  assert.deepEqual(message.roles, { moderator: true, broadcaster: false, subscriber: false, vip: false });
  const subscriber = normalizeTwitchChatMessage({
    ...base,
    tags: { username: 'sub', subscriber: true, badges: {} }
  });
  assert.equal(subscriber.roles.subscriber, true);
  const vip = normalizeTwitchChatMessage({
    ...base,
    tags: { username: 'vip_viewer', badges: { vip: '1' } }
  });
  assert.equal(vip.roles.vip, true);
  assert.deepEqual(vip.twitchBadges, [{ name: 'vip', version: '1' }]);
});

test('preserves valid native Twitch emote ranges and trims leading whitespace offsets', () => {
  const message = normalizeTwitchChatMessage({
    ...base,
    message: '  Kappa hello PogChamp',
    tags: {
      username: 'viewer',
      badges: {},
      emotes: { '25': ['2-6'], '1902': ['14-21'], invalid: ['0-2'] }
    }
  });
  assert.deepEqual(message.twitchEmotes, [
    { id: '25', start: 0, end: 4 },
    { id: '1902', start: 12, end: 19 }
  ]);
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
