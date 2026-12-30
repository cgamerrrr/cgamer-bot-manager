'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createEconomyLedger } = require('../economy-ledger');

test('records transfers and returns newest history for sender and recipient', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cgamer-ledger-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'transactions.json');
  const ledger = createEconomyLedger(file, { now: () => new Date('2026-12-25T12:00:00.000Z') });
  const first = ledger.recordTransfer('viewer_a', '@viewer_b', 25);
  ledger.recordTransfer('viewer_b', 'viewer_c', 10);
  assert.equal(first.id, 1);
  assert.deepEqual(ledger.getHistory('viewer_a').map(x => [x.from, x.to, x.amount]), [['viewer_a', 'viewer_b', 25]]);
  assert.deepEqual(ledger.getHistory('viewer_b').map(x => x.id), [2, 1]);
});

test('rejects invalid transfers and bounds the retained journal', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cgamer-ledger-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const ledger = createEconomyLedger(path.join(dir, 'transactions.json'), { maxEntries: 2 });
  assert.throws(() => ledger.recordTransfer('viewer', 'viewer', 10), /самому себе/);
  assert.throws(() => ledger.recordTransfer('viewer', 'other', 0), /положительным/);
  ledger.recordTransfer('viewer', 'other', 1);
  ledger.recordTransfer('other', 'viewer', 2);
  ledger.recordTransfer('viewer', 'other', 3);
  assert.deepEqual(ledger.getHistory('viewer', 10).map(x => x.amount), [3, 2]);
});

test('keeps transfer history isolated by platform connection while retaining legacy Twitch history', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cgamer-ledger-scope-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const ledger = createEconomyLedger(path.join(dir, 'transactions.json'));
  ledger.recordTransfer('alice', 'bob', 10, 'twitch:twitch:primary');
  ledger.recordTransfer('alice', 'bob', 20, 'kick:kick:primary');
  ledger.recordTransfer('alice', 'bob', 30);
  assert.deepEqual(ledger.getHistory('alice', 10, 'twitch:twitch:primary').map(x => x.amount), [30, 10]);
  assert.deepEqual(ledger.getHistory('alice', 10, 'kick:kick:primary').map(x => x.amount), [20]);
  assert.deepEqual(ledger.getHistory('alice', 10, 'youtube:youtube:primary').map(x => x.amount), []);
});

test('does not silently replace a corrupt journal', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cgamer-ledger-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'transactions.json');
  fs.writeFileSync(file, '{broken', 'utf8');
  const ledger = createEconomyLedger(file);
  assert.throws(() => ledger.recordTransfer('viewer', 'other', 5));
  assert.throws(() => ledger.getHistory('viewer'), SyntaxError);
  assert.equal(fs.readFileSync(file, 'utf8'), '{broken');
  const backup = fs.readdirSync(dir).find(name => name.startsWith('transactions.json.recovery-'));
  assert.ok(backup);
  assert.equal(fs.readFileSync(path.join(dir, backup), 'utf8'), '{broken');
});

test('blocks economy-ledger writes when recovery backup fails', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cgamer-ledger-backup-failure-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'transactions.json');
  const original = '{broken';
  fs.writeFileSync(file, original, 'utf8');
  const ledger = createEconomyLedger(file);
  const copy = fs.copyFileSync;
  fs.copyFileSync = () => { throw new Error('simulated backup failure'); };
  try { assert.throws(() => ledger.getHistory('viewer')); } finally { fs.copyFileSync = copy; }
  assert.equal(fs.readFileSync(file, 'utf8'), original);
  assert.deepEqual(fs.readdirSync(dir), ['transactions.json']);
});

test('preserves the complete economy journal when one entry is structurally invalid', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cgamer-ledger-invalid-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'transactions.json');
  const original = JSON.stringify({
    version: 1,
    nextId: 3,
    entries: [
      { id: 1, type: 'transfer', from: 'alice', to: 'bob', amount: 10, scope: 'legacy', createdAt: '2026-12-25T12:00:00.000Z' },
      { id: 2, type: 'transfer', from: 'alice', to: 'bob', amount: -5, scope: 'legacy', createdAt: '2026-12-25T12:01:00.000Z' }
    ]
  });
  fs.writeFileSync(file, original, 'utf8');
  const ledger = createEconomyLedger(file);
  assert.throws(() => ledger.getHistory('alice'), /Некорректная запись/);
  assert.equal(fs.readFileSync(file, 'utf8'), original);
  const backup = fs.readdirSync(dir).find(name => name.startsWith('transactions.json.recovery-'));
  assert.ok(backup);
  assert.equal(fs.readFileSync(path.join(dir, backup), 'utf8'), original);
});

test('preserves the economy journal when transaction IDs are duplicated', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cgamer-ledger-duplicate-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'transactions.json');
  const original = JSON.stringify({ version: 1, nextId: 3, entries: [
    { id: 1, type: 'transfer', from: 'alice', to: 'bob', amount: 10, createdAt: '2026-12-25T12:00:00.000Z' },
    { id: 1, type: 'transfer', from: 'bob', to: 'carol', amount: 5, createdAt: '2026-12-25T12:01:00.000Z' }
  ] });
  fs.writeFileSync(file, original, 'utf8');
  const ledger = createEconomyLedger(file);
  assert.throws(() => ledger.getHistory('alice'), /Некорректная запись/);
  assert.equal(fs.readFileSync(file, 'utf8'), original);
  const backup = fs.readdirSync(dir).find(name => name.startsWith('transactions.json.recovery-'));
  assert.ok(backup);
  assert.equal(fs.readFileSync(path.join(dir, backup), 'utf8'), original);
});
