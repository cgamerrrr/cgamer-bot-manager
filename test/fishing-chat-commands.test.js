'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createFishingChatCommands } = require('../fishing-chat-commands');
const { createChatCommandDispatcher } = require('../chat-command-dispatcher');
const { resolveChatCommand } = require('../chat-command-registry');

function fixture() {
  const replies = [];
  const leaderboard = [
    { username: 'Viewer', platform: 'twitch', catches: 10, points: 22, rareCatches: 3, fish: { 'Щука': 2, 'Окунь': 4 }, achievements: ['Первый улов'] },
    { username: 'Viewer', platform: 'goodgame', catches: 4, points: 7, rareCatches: 1, fish: { 'Карась': 4 }, achievements: [] }
  ];
  const stats = {
    totalCatches: 14,
    leaderboard,
    players: leaderboard,
    recentCatches: [
      { username: 'Viewer', platform: 'goodgame', fishName: 'Карась', displayName: 'Карась', emoji: '🐠', rarity: 'Обычная' },
      { username: 'Viewer', platform: 'twitch', fishName: 'Щука', displayName: 'Щука', emoji: '🐡', rarity: 'Редкая' }
    ],
    fishDex: [
      { name: 'Окунь', emoji: '🐟', rarity: 'Обычная', points: 1, discovered: true },
      { name: 'Лунная рыба', emoji: '🌟', rarity: 'Легендарная', points: 15, discovered: false }
    ]
  };
  const commands = createFishingChatCommands({ getStats: () => stats, say: message => replies.push(message) });
  return { replies, commands };
}

test('fish stats are platform-aware and show personal progress', () => {
  const { replies, commands } = fixture();
  commands.fishStatsCommand('Viewer', 'twitch');
  assert.match(replies[0], /10 уловов/);
  assert.match(replies[0], /22 очков/);
  assert.match(replies[0], /Щука ×2/);
  commands.fishStatsCommand('Viewer', 'goodgame');
  assert.match(replies[1], /4 уловов/);
  assert.match(replies[1], /Карась ×4/);
});

test('fish stats handle a viewer without catches', () => {
  const { replies, commands } = fixture();
  commands.fishStatsCommand('NewViewer', 'twitch');
  assert.match(replies[0], /пока нет улова/);
  assert.match(replies[0], /!рыба/);
  assert.doesNotMatch(replies[0], /!рыбалка/);
});

test('fish dex hides undiscovered fish details and bounds chat output', () => {
  const { replies, commands } = fixture();
  commands.fishDexCommand();
  assert.match(replies[0], /🐟 Окунь/);
  assert.match(replies[0], /❔ Неизвестная рыба/);
  assert.doesNotMatch(replies[0], /Лунная рыба/);
  assert.ok(replies[0].length <= 450);
});

test('fish leaderboard reads fishing-store snapshot', () => {
  const { replies, commands } = fixture();
  commands.fishTopCommand();
  assert.match(replies[0], /Viewer \[twitch\] — 22 оч./);
  assert.match(replies[0], /Viewer \[goodgame\] — 7 оч./);
});

test('recent fishing catches show platform and newest entries within chat limit', () => {
  const { replies, commands } = fixture();
  commands.fishRecentCommand();
  assert.match(replies[0], /GoodGame: Viewer — 🐠 Карась/);
  assert.match(replies[0], /Twitch: Viewer — 🐡 Щука/);
  assert.ok(replies[0].length <= 450);
});

test('recent fishing command aliases dispatch to the recent catches handler', async () => {
  const calls = [];
  const dispatch = createChatCommandDispatcher({ handlers: { fishRecentCommand: () => calls.push('recent') } });
  assert.equal(resolveChatCommand('!последниеуловы'), 'fishrecent');
  assert.equal(resolveChatCommand('!fishrecent'), 'fishrecent');
  await dispatch({ username: 'Viewer', command: '!последниеуловы' });
  assert.deepEqual(calls, ['recent']);
});

test('dispatcher resolves Russian and English fish command aliases', async () => {
  const calls = [];
  const dispatch = createChatCommandDispatcher({ handlers: {
    fishStatsCommand: (...args) => calls.push(['stats', ...args]),
    fishDexCommand: () => calls.push(['dex'])
  }});
  assert.equal(resolveChatCommand('!рыбстат'), 'fishstats');
  assert.equal(resolveChatCommand('!fishdex'), 'fishdex');
  await dispatch({ username: 'Viewer', command: '!рыбстат', platform: 'goodgame' });
  await dispatch({ username: 'Viewer', command: '!fishdex' });
  assert.deepEqual(calls, [['stats', 'Viewer', 'goodgame'], ['dex']]);
});
