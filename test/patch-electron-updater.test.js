'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { patchElectronUpdater, OLD_RULE, NEW_RULE } = require('../scripts/patch-electron-updater');

function fixture(version = '6.8.11', providerSource = OLD_RULE) {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cgamer-updater-patch-'));
  const packageDir = path.join(rootDir, 'node_modules', 'electron-updater');
  const providerDir = path.join(packageDir, 'out', 'providers');
  fs.mkdirSync(providerDir, { recursive: true });
  fs.writeFileSync(path.join(packageDir, 'package.json'), JSON.stringify({ version }), 'utf8');
  const providerPath = path.join(providerDir, 'GitHubProvider.js');
  fs.writeFileSync(providerPath, providerSource, 'utf8');
  return { rootDir, providerPath };
}

test('beta channel patch skips stable releases and is idempotent', () => {
  const f = fixture();
  try {
    assert.deepEqual(patchElectronUpdater({ rootDir: f.rootDir }), { changed: true, version: '6.8.11' });
    assert.equal(fs.readFileSync(f.providerPath, 'utf8'), NEW_RULE);
    assert.deepEqual(patchElectronUpdater({ rootDir: f.rootDir }), { changed: false, version: '6.8.11' });
  } finally {
    fs.rmSync(f.rootDir, { recursive: true, force: true });
  }
});

test('beta channel patch refuses an unexpected updater version', () => {
  const f = fixture('6.9.0');
  try {
    assert.throws(() => patchElectronUpdater({ rootDir: f.rootDir }), /Unsupported electron-updater version 6.9.0/);
  } finally {
    fs.rmSync(f.rootDir, { recursive: true, force: true });
  }
});

test('beta channel patch refuses an unknown provider implementation', () => {
  const f = fixture('6.8.11', 'unexpected implementation');
  try {
    assert.throws(() => patchElectronUpdater({ rootDir: f.rootDir }), /Could not safely locate/);
  } finally {
    fs.rmSync(f.rootDir, { recursive: true, force: true });
  }
});
