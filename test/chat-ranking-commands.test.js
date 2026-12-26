'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createChatRankingCommands } = require('../chat-ranking-commands');

function setup(profiles) {
  const replies = [];
  const commands = createChatRankingCommands({
    profiles,
    normalizeProfile: profile => profile,
    say: message => replies.push(message)
  });
  return { commands, replies };
}

test('coin ranking sorts descending and limits output to five players', () => {
  const profiles = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [
    'viewer' + i,
    { coins: (i + 1) * 100, level: 1, xp: 0, totalCatches: 0 }
  ]));
  const f = setup(profiles);
  f.commands.topCommand();
  assert.match(f.replies[0], /viewer6 — 700 монет/);
  assert.doesNotMatch(f.replies[0], /viewer0/);
});

test('level ranking uses level, XP and coins as tie breakers', () => {
  const f = setup({
    alpha: { level: 5, xp: 20, coins: 100, totalCatches: 0 },
    beta: { level: 5, xp: 20, coins: 200, totalCatches: 0 },
    gamma: { level: 6, xp: 0, coins: 10, totalCatches: 0 }
  });
  f.commands.levelTopCommand();
  assert.ok(f.replies[0].indexOf('gamma') < f.replies[0].indexOf('beta'));
  assert.ok(f.replies[0].indexOf('beta') < f.replies[0].indexOf('alpha'));
});

test('fish ranking sorts by total catches and handles empty profiles', () => {
  const f = setup({
    alpha: { coins: 0, level: 1, xp: 0, totalCatches: 3 },
    beta: { coins: 0, level: 1, xp: 0, totalCatches: 9 }
  });
  f.commands.fishTopCommand();
  assert.ok(f.replies[0].indexOf('beta') < f.replies[0].indexOf('alpha'));
  const empty = setup({});
  empty.commands.fishTopCommand();
  assert.equal(empty.replies[0], 'Пока нет рыбаков в рейтинге.');
});


test('rankings read the latest profile object after profile storage is reloaded', () => {
  let profiles = {};
  const replies = [];
  const commands = createChatRankingCommands({
    getProfiles: () => profiles,
    normalizeProfile: profile => profile,
    say: message => replies.push(message)
  });
  profiles = { xpviewer: { level: 1, xp: 5, coins: 0, totalCatches: 0 } };
  commands.levelTopCommand();
  assert.match(replies[0], /xpviewer — 1 ур\\. \\(5\\/100 XP\\)/);
});
