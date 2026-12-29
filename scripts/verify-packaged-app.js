'use strict';

// Inspect the actual app.asar produced by electron-builder, not only build.files.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const asar = require('@electron/asar');

async function main() {
  const root = path.resolve(__dirname, '..');
  const asarPath = path.join(root, 'dist', 'win-unpacked', 'resources', 'app.asar');
  assert.ok(fs.existsSync(asarPath), `Packaged app.asar was not created: ${asarPath}`);

  // Use the same ASAR implementation family as electron-builder. This avoids
  // duplicating Electron's Pickle/header format and validates the real archive.
  const entries = new Set((await asar.listPackage(asarPath)).map(entry => String(entry).replace(/\\\\/g, '/').replace(/^\\/+/, '')));
  const mainPath = path.join(root, 'main.js');
  const source = fs.readFileSync(mainPath, 'utf8');
  const dependencies = [...source.matchAll(/require\(['"]\.\/([^'"]+)['"]\)/g)]
    .map(match => match[1].endsWith('.js') ? match[1] : match[1] + '.js');

  for (const dependency of new Set(dependencies)) {
    assert.ok(entries.has(dependency), `Missing packaged main-process dependency in app.asar: ${dependency}`);
  }
  assert.ok(entries.has('fishing-queue-store.js'), 'Fishing queue store is missing from app.asar');
  console.log(`Verified ${new Set(dependencies).size} main-process dependencies in app.asar.`);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
