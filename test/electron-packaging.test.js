'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const pkg = require(path.join(root, 'package.json'));

test('Electron main-process local dependencies are included in the packaged app', () => {
  const source = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  const required = [...source.matchAll(/require\(['"]\.\/([^'"]+)['"]\)/g)]
    .map(match => match[1].endsWith('.js') ? match[1] : match[1] + '.js');
  const packaged = new Set(pkg.build.files.filter(entry => !entry.includes('*')));

  for (const file of new Set(required)) {
    assert.ok(fs.existsSync(path.join(root, file)), `Main-process dependency is missing from source: ${file}`);
    assert.ok(packaged.has(file), `Main-process dependency is not included in electron-builder files: ${file}`);
  }
});
