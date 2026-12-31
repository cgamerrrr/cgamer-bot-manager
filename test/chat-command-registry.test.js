'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveChatCommand, listChatCommands } = require('../chat-command-registry');

test('resolves all command aliases to stable handler keys', () => {
  const definitions = listChatCommands();
  for (const { key, aliases } of definitions) for (const alias of aliases) assert.equal(resolveChatCommand(alias), key);
  assert.equal(resolveChatCommand('!unknown'), null);
  assert.equal(resolveChatCommand(' !HELP '), 'help');
});
test('command registry and alias lists are immutable and unique', () => {
  const definitions = listChatCommands();
  const aliases = definitions.flatMap(item => item.aliases);
  assert.equal(definitions.length, 31);
  assert.equal(resolveChatCommand('!турнир'), 'fishtournament');
  assert.equal(new Set(aliases).size, aliases.length);
  assert.equal(Object.isFrozen(definitions), true);
  assert.equal(Object.isFrozen(definitions[0].aliases), true);
});

test('!рыба is reserved for the live fishing overlay, not the legacy coin-fishing command', () => {
  assert.equal(resolveChatCommand('!рыба'), null);
  assert.equal(resolveChatCommand('!рыбалка'), null);
  assert.equal(resolveChatCommand('!рыбалка_монеты'), 'fish');
});
