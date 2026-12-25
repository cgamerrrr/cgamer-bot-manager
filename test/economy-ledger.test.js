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

test('does not silently replace a corrupt journal', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cgamer-ledger-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'transactions.json');
  fs.writeFileSync(file, '{broken', 'utf8');
  const ledger = createEconomyLedger(file);
  assert.throws(() => ledger.recordTransfer('viewer', 'other', 5));
  assert.equal(fs.readFileSync(file, 'utf8'), '{broken');
});
