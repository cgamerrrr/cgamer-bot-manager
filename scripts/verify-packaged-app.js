'use strict';

// Inspect the actual app.asar produced by electron-builder, not only build.files.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const asarPath = path.join(root, 'dist', 'win-unpacked', 'resources', 'app.asar');
assert.ok(fs.existsSync(asarPath), `Packaged app.asar was not created: ${asarPath}`);

const archive = fs.readFileSync(asarPath);
assert.ok(archive.length >= 8, 'app.asar header is truncated');
const pickleSize = archive.readUInt32LE(0);
const headerStringSize = archive.readUInt32LE(4);
assert.ok(pickleSize >= 8 && headerStringSize > 0 && 8 + headerStringSize <= archive.length, 'app.asar header length is invalid');
const header = JSON.parse(archive.subarray(8, 8 + headerStringSize).toString('utf8'));

function hasFile(relativePath) {
  const parts = relativePath.split('/');
  let node = header;
  for (const part of parts) {
    node = node && node.files && node.files[part];
    if (!node) return false;
  }
  return Boolean(node && (node.size !== undefined || node.files));
}

const mainPath = path.join(root, 'main.js');
const source = fs.readFileSync(mainPath, 'utf8');
const dependencies = [...source.matchAll(/require\(['"]\.\/([^'"]+)['"]\)/g)]
  .map(match => match[1].endsWith('.js') ? match[1] : match[1] + '.js');

for (const dependency of new Set(dependencies)) {
  assert.ok(hasFile(dependency), `Missing packaged main-process dependency in app.asar: ${dependency}`);
}
assert.ok(hasFile('fishing-queue-store.js'), 'Fishing queue store is missing from app.asar');
console.log(`Verified ${new Set(dependencies).size} main-process dependencies in app.asar.`);
