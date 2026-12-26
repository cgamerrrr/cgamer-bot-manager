'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createEconomyCommands } = require('../chat-economy-commands');

function fixture() {
  const profiles = {
    alice: { level: 2, xp: 10, coins: 500, fish: 3, rareFish: 1, legendaryFish: 0, totalCatches: 4, rod: 'Обычная' },
    bob: { level: 1, xp: 0, coins: 20, fish: 0, rareFish: 0, legendaryFish: 0, totalCatches: 0, rod: 'Обычная' }
  };
  const replies = [];
  const transfers = [];
  let saveResult = true;
  let failRecord = false;
  const commands = createEconomyCommands({
    getProfile: name => profiles[name] || (profiles[name] = { coins: 0 }),
    saveProfiles: () => saveResult,
    economyLedger: {
      recordTransfer: (...args) => {
        if (failRecord) throw new Error('ledger unavailable');
        transfers.push(args);
        return { id: transfers.length };
      },
      getHistory: () => []
    },
    say: message => replies.push(message),
    logger: { error() {} }
  });
  return { commands, profiles, replies, transfers, setSaveResult: value => { saveResult = value; }, failRecord: () => { failRecord = true; } };
}

test('profile and balance commands preserve their chat output', () => {
  const f = fixture();
  f.commands.profileCommand('alice');
  f.commands.balanceCommand('alice');
  assert.match(f.replies[0], /уровень 2/);
  assert.match(f.replies[1], /баланс: 500 монет/);
});

test('transfer validates amount and records a successful transfer', () => {
  const f = fixture();
  f.commands.transferCommand('alice', 'bob', '100');
  assert.equal(f.profiles.alice.coins, 400);
  assert.equal(f.profiles.bob.coins, 120);
  assert.deepEqual(f.transfers, [['alice', 'bob', 100, 'legacy']]);
  assert.match(f.replies[0], /Перевод №1/);
  f.commands.transferCommand('alice', 'bob', '1x');
  assert.match(f.replies[1], /пример: !перевести/);
});

test('transfer rolls back balances when persistence or ledger fails', () => {
  const f = fixture();
  f.setSaveResult(false);
  f.commands.transferCommand('alice', 'bob', '100');
  assert.equal(f.profiles.alice.coins, 500);
  assert.equal(f.profiles.bob.coins, 20);

  f.setSaveResult(true);
  f.failRecord();
  f.commands.transferCommand('alice', 'bob', '100');
  assert.equal(f.profiles.alice.coins, 500);
  assert.equal(f.profiles.bob.coins, 20);
  assert.match(f.replies.at(-1), /журнал операций недоступен/);
});

test('history command reports an empty ledger', () => {
  const f = fixture();
  f.commands.economyHistoryCommand('alice');
  assert.match(f.replies[0], /история переводов пока пуста/);
});


test('transfer records and history queries stay inside the active platform connection', () => {
  let scope = 'twitch:twitch:primary';
  const recorded = [];
  const queried = [];
  const profiles = {
    alice: { coins: 500 },
    bob: { coins: 0 }
  };
  const commands = createEconomyCommands({
    getProfile: name => profiles[name] || (profiles[name] = { coins: 0 }),
    saveProfiles: () => true,
    getScope: () => scope,
    economyLedger: {
      recordTransfer: (...args) => { recorded.push(args); return { id: recorded.length }; },
      getHistory: (...args) => { queried.push(args); return []; }
    },
    say: () => {}
  });

  commands.transferCommand('alice', 'bob', '25');
  commands.economyHistoryCommand('alice');
  scope = 'kick:kick:primary';
  commands.transferCommand('alice', 'bob', '30');
  commands.economyHistoryCommand('alice');

  assert.deepEqual(recorded, [
    ['alice', 'bob', 25, 'twitch:twitch:primary'],
    ['alice', 'bob', 30, 'kick:kick:primary']
  ]);
  assert.deepEqual(queried, [
    ['alice', 5, 'twitch:twitch:primary'],
    ['alice', 5, 'kick:kick:primary']
  ]);
});
