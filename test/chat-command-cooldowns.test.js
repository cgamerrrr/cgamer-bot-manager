'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createCommandCooldowns } = require('../chat-command-cooldowns');

test('isolates the same user command across platforms and connections', () => {
  let now = 1000;
  const cooldowns = createCommandCooldowns({ cooldown: 1500, now: () => now });
  const twitch = { platform: 'twitch', connectionId: 'twitch:primary' };
  const kick = { platform: 'kick', connectionId: 'kick:primary' };
  assert.equal(cooldowns.isOnCooldown('Viewer', '!help', 1500, twitch), false);
  assert.equal(cooldowns.isOnCooldown('viewer', '!help', 1500, twitch), true);
  assert.equal(cooldowns.isOnCooldown('viewer', '!help', 1500, kick), false);
  assert.equal(cooldowns.isOnCooldown('viewer', '!help', 1500, { ...twitch, connectionId: 'twitch:second' }), false);
});

test('allows a command again after its cooldown expires', () => {
  let now = 1000;
  const cooldowns = createCommandCooldowns({ cooldown: 1500, now: () => now });
  const message = { platform: 'youtube', connectionId: 'youtube:channel-a' };
  assert.equal(cooldowns.isOnCooldown('viewer', '!profile', 1500, message), false);
  now = 2500;
  assert.equal(cooldowns.isOnCooldown('viewer', '!profile', 1500, message), false);
});

test('supports legacy callers and bounds retained cooldown entries', () => {
  let now = 1000;
  const cooldowns = createCommandCooldowns({ cooldown: 1000, maxEntries: 2, maxAge: 1000, now: () => now });
  assert.equal(cooldowns.isOnCooldown('one', '!a'), false);
  assert.equal(cooldowns.isOnCooldown('two', '!a'), false);
  now = 1020;
  assert.equal(cooldowns.isOnCooldown('three', '!a'), false);
  assert.equal(cooldowns.snapshot().size, 2);
  cooldowns.clear();
  assert.equal(cooldowns.snapshot().size, 0);
});
