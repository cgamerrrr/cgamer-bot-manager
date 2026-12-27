'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createRandomEventCommands } = require('../chat-random-events');

function fixture(values) {
  const replies = [];
  let index = 0;
  const commands = createRandomEventCommands({
    say: message => replies.push(message),
    random: () => values[Math.min(index++, values.length - 1)]
  });
  return { replies, commands };
}

test('luck command returns a friendly randomized outcome', () => {
  const { replies, commands } = fixture([0.1, 0]);
  commands.luckCommand('viewer');
  assert.match(replies[0], /@viewer/);
  assert.match(replies[0], /удач|фортуна|Джекпот/i);
});

test('roulette command selects one of six safe outcomes', () => {
  const { replies, commands } = fixture([0.5]);
  commands.rouletteCommand('viewer');
  assert.match(replies[0], /@viewer/);
  assert.match(replies[0], /🎲|🎯|🍀|😎|😵|✨/);
});

test('fortune reports a percentage from 1 to 100', () => {
  const { replies, commands } = fixture([0.999]);
  commands.fortuneCommand('viewer');
  assert.match(replies[0], /100\/100/);
});

test('duel validates opponent, prevents self-duels, and announces a winner', () => {
  const { replies, commands } = fixture([0.5, 0.1, 0.2]);
  commands.duelCommand('viewer', '');
  commands.duelCommand('viewer', '@VIEWER');
  commands.duelCommand('viewer', '@rival');
  assert.match(replies[0], /!дуэль @ник/);
  assert.match(replies[1], /с самим собой/);
  assert.match(replies[2], /@viewer|@rival/);
});
