'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createViewerHistory } = require('../viewer-history');
const { createViewerStatCommand, createTwitchFollowLookup, formatDuration } = require('../chat-viewer-stat');
const { createChatWatchTracker } = require('../chat-watch-tracker');
const { createRandomEventCommands } = require('../chat-random-events');
const { resolveChatCommand } = require('../chat-command-registry');
const { commandPolicy, normalizeRuntime } = require('../runtime-config');

test('history is per channel, keeps earliest message and survives restart', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'viewer-history-'));
  try {
    const file = path.join(dir, 'history.json'), history = createViewerHistory(file);
    history.recordMessage('channel', 'Viewer', '2025-01-02T10:00:00Z');
    history.recordMessage('channel', 'viewer', '2025-01-01T10:00:00Z');
    history.recordFollow('channel', 'viewer', '2024-01-01T10:00:00Z');
    history.recordMessage('other', 'viewer', '2025-02-01T10:00:00Z');
    history.flush();
    const saved = createViewerHistory(file);
    assert.equal(saved.get('channel', 'viewer').firstMessageAt, '2025-01-01T10:00:00.000Z');
    assert.equal(saved.get('channel', 'viewer').messages, 2);
    assert.equal(saved.get('channel', 'viewer').followedAt, '2024-01-01T10:00:00.000Z');
    assert.equal(saved.get('other', 'viewer').messages, 1);
    assert.equal(saved.get('missing', 'viewer'), null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('commands have aliases, policies and varied replies', () => {
  for (const [alias, key] of [['!скуф','skuf'],['!кусь','bite'],['!стат','viewerstat'],['!stats','viewerstat']]) {
    assert.equal(resolveChatCommand(alias), key);
    assert.equal(commandPolicy(alias, normalizeRuntime()).enabled, true);
  }
  const replies = [];
  let roll = 0;
  const commands = createRandomEventCommands({ say: x => replies.push(x), random: () => (roll++ % 5) / 5 });
  for (let i = 0; i < 5; i++) commands.skufCommand('viewer');
  for (let i = 0; i < 5; i++) commands.biteCommand('viewer', '@friend');
  assert.equal(new Set(replies).size, 10);
  for (const reply of replies.slice(5)) {
    assert.match(reply, /@viewer/);
    assert.match(reply, /@friend/);
  }
  commands.biteCommand('viewer');
  assert.match(replies.at(-1), /!кусь @ник/);
});

test('biting the configured bot chooses bot-specific replies regardless of case', () => {
  const replies = [];
  let roll = 0;
  const commands = createRandomEventCommands({
    say: x => replies.push(x), botUsername: 'Moobot', random: () => (roll++ % 6) / 6
  });
  for (let i = 0; i < 6; i++) commands.biteCommand('viewer', '@moobot');
  assert.equal(new Set(replies).size, 6);
  for (const reply of replies) {
    assert.match(reply, /@viewer/);
    assert.match(reply, /@Moobot/);
  }
  commands.biteCommand('viewer', '@friend');
  assert.match(replies.at(-1), /@friend/);
});

test('skuf reports a random percentage for the caller or a mentioned viewer', () => {
  const replies = [];
  const low = createRandomEventCommands({ say: x => replies.push(x), random: () => 0 });
  const high = createRandomEventCommands({ say: x => replies.push(x), random: () => 0.999999 });
  low.skufCommand('viewer');
  high.skufCommand('viewer', '@friend');
  low.skufCommand('viewer', '@bad-name');
  assert.match(replies[0], /@viewer.*0%/);
  assert.match(replies[1], /@friend.*100%/);
  assert.match(replies[2], /!скуф @ник/);
});

test('stat reports known dates and handles unavailable follow information', async () => {
  const replies = [];
  const command = createViewerStatCommand({
    say: x => replies.push(x),
    getHistory: async () => ({ firstMessageAt: '2025-01-01T10:00:00Z' }),
    getFollow: async () => { throw Error('offline'); }
  });
  await command('viewer', 'twitch', 'channel');
  assert.match(replies[0], /01\.01\.2025/);
  assert.match(replies[0], /назад\)/);
  assert.match(replies[0], /дата неизвестна/);
});

test('follow lookup filters by user and caches results', async () => {
  let requests = 0;
  const axios = { get: async url => {
    requests++;
    return { data: { data: url.endsWith('/users')
      ? [{ login: 'channel', id: '1' }, { login: 'viewer', id: '2' }]
      : [{ user_id: '2', followed_at: '2024-01-01T00:00:00Z' }] } };
  } };
  const lookup = createTwitchFollowLookup({ axios, clientId: 'test', token: 'oauth:abc' });
  assert.equal(await lookup('channel', 'viewer'), '2024-01-01T00:00:00Z');
  await lookup('channel', 'viewer');
  assert.equal(requests, 2);
});

test('live chat presence accumulates only between nearby samples and survives restart', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watch-history-'));
  try {
    const file = path.join(dir, 'history.json'), history = createViewerHistory(file);
    const start = Date.now() - 600000;
    history.recordPresence('channel', ['viewer', 'viewer'], start);
    history.recordPresence('channel', ['viewer'], start + 120000);
    history.recordPresence('channel', ['viewer'], start + 480000);
    assert.equal(history.get('channel', 'viewer').watchSeconds, 120);
    history.flush();
    const restored = createViewerHistory(file);
    restored.recordPresence('channel', ['viewer'], start + 590000);
    assert.equal(restored.get('channel', 'viewer').watchSeconds, 120);
    restored.flush();
    assert.equal(formatDuration(3660), '1 ч. 1 мин.');
    assert.equal(formatDuration(90000, true), '1 дн. 1 ч. 0 мин.');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('tracker samples paginated chat only while the stream is live', async () => {
  const samples = [];
  let live = false;
  const axios = { get: async (url, options) => {
    if (url.endsWith('/streams')) return { data: { data: live ? [{}] : [] } };
    return { data: options.params.after
      ? { data: [{ user_login: 'second' }], pagination: {} }
      : { data: [{ user_login: 'first' }], pagination: { cursor: 'next' } } };
  } };
  const tracker = createChatWatchTracker({ axios, clientId: 'test', token: 'oauth:test', broadcasterId: '123',
    onSample: names => samples.push(names) });
  await tracker.sample();
  assert.equal(samples.length, 0);
  live = true;
  await tracker.sample();
  assert.deepEqual(samples, [['first', 'second']]);
  tracker.stop();
  await tracker.sample();
  assert.equal(samples.length, 1);
});
