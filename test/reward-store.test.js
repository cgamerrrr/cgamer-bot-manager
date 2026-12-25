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
  assert.equal(fs.readFileSync(file, 'utf8'), '{broken');
});
