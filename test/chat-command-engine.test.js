'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeChatMessage, createChatCommandEngine } = require('../chat-command-engine');

const incoming = overrides => ({
  platform: 'kick',
  connectionId: 'kick:primary',
  username: 'Viewer',
  text: '!help',
  channel: 'streamer',
  roles: { moderator: true },
  ...overrides
});

test('normalizes platform identity and trusted role flags', () => {
  const message = normalizeChatMessage(incoming({ roles: { moderator: true, owner: 'yes' } }));
  assert.equal(message.username, 'viewer');
  assert.equal(message.platform, 'kick');
  assert.equal(message.connectionId, 'kick:primary');
  assert.deepEqual(message.roles, { moderator: true, broadcaster: false, owner: false, subscriber: false });
  assert.equal(Object.isFrozen(message), true);
});

test('rejects unknown platforms, unsafe connection ids and empty messages', () => {
  assert.equal(normalizeChatMessage(incoming({ platform: 'unknown' })), null);
  assert.equal(normalizeChatMessage(incoming({ connectionId: '../twitch' })), null);
  assert.equal(normalizeChatMessage(incoming({ text: '  ' })), null);
});

test('runs one shared moderation and command pipeline with source identity intact', async () => {
  const calls = [];
  const engine = createChatCommandEngine({
    moderate: message => { calls.push(['moderate', message.platform]); return true; },
    onChat: message => calls.push(['chat', message.connectionId]),
    policyFor: command => ({ enabled: command === '!help', key: 'help', cooldown: 0 }),
    permits: (key, message) => { calls.push(['permit', key, message.roles.moderator]); return true; },
    onCommand: async command => calls.push(['command', command.command, command.connectionId, command.args[0]])
  });
  const result = await engine.handle(incoming({ text: '!help now' }));
  assert.equal(result.status, 'command');
  assert.deepEqual(calls, [
    ['moderate', 'kick'],
    ['chat', 'kick:primary'],
    ['permit', 'help', true],
    ['command', '!help', 'kick:primary', 'now']
  ]);
});

test('does not execute commands in read-only platform chats', async () => {
  let executed = false;
  const engine = createChatCommandEngine({ onCommand: () => { executed = true; } });
  const result = await engine.handle(incoming({ canReply: false }));
  assert.equal(result.status, 'read-only');
  assert.equal(executed, false);
});

test('ordinary messages do not enter command dispatch', async () => {
  const calls = [];
  const engine = createChatCommandEngine({
    onOrdinaryMessage: message => calls.push(message.text),
    onCommand: () => calls.push('command')
  });
  const result = await engine.handle(incoming({ text: 'hello everyone' }));
  assert.equal(result.status, 'message');
  assert.deepEqual(calls, ['hello everyone']);
});

test('ignores users and stops messages rejected by moderation', async () => {
  const engine = createChatCommandEngine({
    ignoredUsers: ['nightbot'],
    moderate: () => false
  });
  assert.equal((await engine.handle(incoming({ username: 'Nightbot' }))).status, 'ignored');
  assert.equal((await engine.handle(incoming({ username: 'viewer' }))).status, 'moderated');
});
