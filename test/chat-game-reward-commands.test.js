'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGameRewardCommands } = require('../chat-game-reward-commands');

function fixture() {
  const profiles = {
    alice: { coins: 1000, rod: 'Обычная', lastFish: 0, lastDaily: null, fish: 0, rareFish: 0, legendaryFish: 0, totalCatches: 0 }
  };
  const replies = [];
  const overlayEvents = [];
  const rewards = [{ id: 2, name: 'VIP', price: 200 }];
  const redemptions = [];
  let saveResult = true;
  let failRecord = false;
  let currentTime = Date.parse('2026-12-26T12:00:00Z');
  const commands = createGameRewardCommands({
    getProfile: name => profiles[name] || (profiles[name] = { coins: 0, rod: 'Обычная', lastFish: 0, fish: 0, rareFish: 0, legendaryFish: 0, totalCatches: 0 }),
    addXP: (name, amount) => { const old = profiles[name].xp || 0; profiles[name].xp = old + amount; if (!saveResult) { profiles[name].xp = old; return false; } return true; },
    saveProfiles: () => saveResult,
    rewardStore: {
      listRewards: () => rewards,
      addReward: (name, price) => ({ id: 3, name, price }),
      removeReward: id => id === 2,
      recordRedemption: (username, id) => {
        if (failRecord) throw new Error('ledger unavailable');
        const entry = { id: redemptions.length + 1, rewardName: 'VIP', price: 200 };
        redemptions.push({ username, id, ...entry });
        return entry;
      },
      getRedemptions: () => redemptions
    },
    say: message => replies.push(message),
    channel: 'streamer',
    getFish: () => ({ name: 'Щука', rarity: 'редкая', coins: 35, xp: 15 }),
    publishFishingOverlay: (event, payload) => overlayEvents.push({ event, payload }),
    now: () => currentTime,
    logger: { error() {} }
  });
  return {
    commands, profiles, replies, redemptions, overlayEvents,
    setSaveResult: value => { saveResult = value; },
    failRecord: () => { failRecord = true; },
    advance: ms => { currentTime += ms; }
  };
}

test('fishing awards fish, coins and XP and enforces cooldown', () => {
  const f = fixture();
  f.commands.fishCommand('alice');
  assert.equal(f.profiles.alice.coins, 1035);
  assert.equal(f.profiles.alice.fish, 1);
  assert.equal(f.profiles.alice.rareFish, 1);
  assert.equal(f.profiles.alice.totalCatches, 1);
  assert.equal(f.profiles.alice.xp, 15);
  assert.equal(f.overlayEvents.length, 1);
  assert.equal(f.overlayEvents[0].event, 'catch');
  assert.deepEqual(f.overlayEvents[0].payload, {
    username: 'alice', fish: 'Щука', rarity: 'редкая', coins: 35, xp: 15
  });
  f.commands.fishCommand('alice');
  assert.match(f.replies.at(-1), /подожди 15 сек/);
  f.advance(15000);
  f.commands.fishCommand('alice');
  assert.equal(f.profiles.alice.fish, 2);
});

test('daily reward is issued once per Moscow calendar day', () => {
  const f = fixture();
  f.commands.dailyCommand('alice');
  const balance = f.profiles.alice.coins;
  f.commands.dailyCommand('alice');
  assert.equal(f.profiles.alice.coins, balance);
  assert.match(f.replies.at(-1), /уже получил ежедневную награду сегодня/);
});

test('reward management is restricted to channel owner and moderators', () => {
  const f = fixture();
  f.commands.addRewardCommand('alice', {}, ['100', 'VIP']);
  assert.match(f.replies[0], /только стример или модератор/);
  f.commands.addRewardCommand('streamer', { owner: true }, ['100', 'VIP']);
  assert.match(f.replies[1], /добавлена/);
  f.commands.removeRewardCommand('streamer', { mod: true }, '2');
  assert.match(f.replies[2], /удалена/);
});

test('reward redemption rolls back coins if persistence or journal fails', () => {
  const f = fixture();
  f.commands.redeemRewardCommand('alice', '2');
  assert.equal(f.profiles.alice.coins, 800);
  assert.equal(f.redemptions.length, 1);

  f.setSaveResult(false);
  f.commands.redeemRewardCommand('alice', '2');
  assert.equal(f.profiles.alice.coins, 800);

  f.setSaveResult(true);
  f.failRecord();
  f.commands.redeemRewardCommand('alice', '2');
  assert.equal(f.profiles.alice.coins, 800);
  assert.match(f.replies.at(-1), /журнал наград недоступен/);
});

test('buying a rod checks balance and updates the profile', () => {
  const f = fixture();
  f.commands.buyRodCommand('alice', 'улучшенная');
  assert.equal(f.profiles.alice.rod, 'Улучшенная');
  assert.equal(f.profiles.alice.coins, 500);
  f.commands.buyRodCommand('alice', 'улучшенная');
  assert.match(f.replies.at(-1), /уже есть удочка/);
});

test('fishing does not grant a catch when XP persistence fails', () => {
  const f = fixture();
  f.commands.fishCommand('alice');
  const before = { ...f.profiles.alice };
  // Force the XP persistence operation to fail on the next catch.
  f.setSaveResult(false);
  f.advance(15000);
  f.commands.fishCommand('alice');
  assert.equal(f.profiles.alice.coins, before.coins);
  assert.equal(f.profiles.alice.fish, before.fish);
  assert.equal(f.profiles.alice.totalCatches, before.totalCatches);
  assert.equal(f.profiles.alice.lastFish, before.lastFish);
  assert.match(f.replies.at(-1), /не удалось сохранить улов/);
});
