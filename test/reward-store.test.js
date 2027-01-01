'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRewardStore } = require('../reward-store');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cgamer-rewards-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, 'rewards.json');
}

test('reward store creates, lists, redeems and preserves historical reward snapshots', t => {
  const file = fixture(t);
  let tick = 0;
  const store = createRewardStore(file, { now: () => new Date(Date.UTC(2026, 0, 1, 0, tick++)) });
  const reward = store.addReward('Привет от стримера', 250);
  assert.deepEqual(store.listRewards(), [reward]);
  const redemption = store.recordRedemption('Viewer', reward.id);
  assert.equal(redemption.username, 'viewer');
  assert.equal(redemption.rewardName, 'Привет от стримера');
  assert.equal(redemption.price, 250);
  assert.equal(store.getRedemptions('viewer')[0].id, redemption.id);
  assert.equal(store.removeReward(reward.id), true);
  assert.deepEqual(store.listRewards(), []);
  assert.equal(store.getRedemptions('viewer')[0].rewardName, 'Привет от стримера');
});

test('reward redemption history is isolated by platform connection and keeps legacy Twitch entries visible', t => {
  const store = createRewardStore(fixture(t));
  const reward = store.addReward('Бонус', 20);
  store.recordRedemption('viewer', reward.id);
  store.recordRedemption('viewer', reward.id, 'kick:kick:primary');
  store.recordRedemption('viewer', reward.id, 'youtube:youtube:primary');
  assert.equal(store.getRedemptions('viewer', 5, 'twitch:twitch:primary').length, 1);
  assert.equal(store.getRedemptions('viewer', 5, 'kick:kick:primary').length, 1);
  assert.equal(store.getRedemptions('viewer', 5, 'goodgame:goodgame:primary').length, 0);
});

test('reward store validates input and enforces catalogue size', t => {
  const store = createRewardStore(fixture(t));
  assert.throws(() => store.addReward('x', 10), /Название/);
  assert.throws(() => store.addReward('Награда', 0), /Цена/);
  assert.throws(() => store.addReward('Награда', 1000001), /Цена/);
  for (let i = 0; i < 100; i++) store.addReward('Награда ' + i, i + 1);
  assert.throws(() => store.addReward('Ещё одна', 1), /максимум 100/);
});

test('redemption rejects unknown reward and invalid usernames', t => {
  const store = createRewardStore(fixture(t));
  assert.throws(() => store.recordRedemption('viewer', 1), /не найдена/);
  const reward = store.addReward('Бонус', 20);
  assert.throws(() => store.recordRedemption('bad user', reward.id), /логин/);
  assert.throws(() => store.recordRedemption('viewer', 0), /номер/);
});

test('corrupt reward store is preserved and never silently replaced', t => {
  const file = fixture(t);
  fs.writeFileSync(file, '{broken', 'utf8');
  const store = createRewardStore(file);
  assert.throws(() => store.listRewards(), SyntaxError);
  assert.throws(() => store.addReward('Награда', 5), SyntaxError);
  assert.equal(fs.readFileSync(file, 'utf8'), '{broken');
  const backup = fs.readdirSync(path.dirname(file)).find(name => name.startsWith('rewards.json.recovery-'));
  assert.ok(backup);
  assert.equal(fs.readFileSync(path.join(path.dirname(file), backup), 'utf8'), '{broken');
});

test('blocks reward-store writes when recovery backup fails', t => {
  const file = fixture(t);
  const original = '{broken';
  fs.writeFileSync(file, original, 'utf8');
  const store = createRewardStore(file);
  const copy = fs.copyFileSync;
  fs.copyFileSync = () => { throw new Error('simulated backup failure'); };
  try { assert.throws(() => store.listRewards()); } finally { fs.copyFileSync = copy; }
  assert.equal(fs.readFileSync(file, 'utf8'), original);
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['rewards.json']);
});

test('preserves the complete reward store when one catalogue entry is invalid', t => {
  const file = fixture(t);
  const original = JSON.stringify({
    version: 1,
    nextRewardId: 3,
    nextRedemptionId: 1,
    rewards: [
      { id: 1, name: 'Valid reward', price: 10, createdAt: '2026-12-25T12:00:00.000Z' },
      { id: 2, name: 'Invalid reward', price: -5, createdAt: '2026-12-25T12:01:00.000Z' }
    ],
    redemptions: []
  });
  fs.writeFileSync(file, original, 'utf8');
  const store = createRewardStore(file);
  assert.throws(() => store.listRewards(), /Некорректная запись/);
  assert.equal(fs.readFileSync(file, 'utf8'), original);
  const backup = fs.readdirSync(path.dirname(file)).find(name => name.startsWith('rewards.json.recovery-'));
  assert.ok(backup);
  assert.equal(fs.readFileSync(path.join(path.dirname(file), backup), 'utf8'), original);
});

test('preserves reward data when catalogue or redemption IDs are duplicated', t => {
  for (const state of [
    { version: 1, nextRewardId: 3, nextRedemptionId: 1, rewards: [
      { id: 1, name: 'First reward', price: 10 }, { id: 1, name: 'Second reward', price: 20 }
    ], redemptions: [] },
    { version: 1, nextRewardId: 2, nextRedemptionId: 3, rewards: [
      { id: 1, name: 'Reward', price: 10 }
    ], redemptions: [
      { id: 1, username: 'alice', rewardId: 1, rewardName: 'Reward', price: 10, createdAt: '2026-12-25T12:00:00.000Z' },
      { id: 1, username: 'bob', rewardId: 1, rewardName: 'Reward', price: 10, createdAt: '2026-12-25T12:01:00.000Z' }
    ] }
  ]) {
    const file = fixture(t);
    const original = JSON.stringify(state);
    fs.writeFileSync(file, original, 'utf8');
    const store = createRewardStore(file);
    assert.throws(() => store.listRewards(), /Некорректная запись/);
    assert.equal(fs.readFileSync(file, 'utf8'), original);
    const backup = fs.readdirSync(path.dirname(file)).find(name => name.startsWith('rewards.json.recovery-'));
    assert.ok(backup);
    assert.equal(fs.readFileSync(path.join(path.dirname(file), backup), 'utf8'), original);
  }
});
