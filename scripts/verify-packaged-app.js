'use strict';

// Inspect the actual app.asar produced by electron-builder, not only build.files.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const asar = require('@electron/asar');

function localResource(value) {
  const clean = String(value || '').trim().replace(/\\/g, '/').split(/[?#]/, 1)[0];
  if (!clean || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(clean)) return '';
  try { return decodeURIComponent(clean); } catch { return clean; }
}

function htmlResources(source) {
  const found = [];
  const pattern = /<(?:script|link|img|source|audio|video|track)[^>]+?(?:src|href)=["']([^"']+)["'][^>]*>/gi;
  for (const match of source.matchAll(pattern)) {
    const resource = localResource(match[1]);
    if (resource) found.push(resource);
  }
  return found;
}

function cssResources(source) {
  const found = [];
  for (const match of source.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) {
    const resource = localResource(match[1]);
    if (resource) found.push(resource);
  }
  for (const match of source.matchAll(/@import\s+(?:url\()? \s*["']([^"']+)["']/gi)) {
    const resource = localResource(match[1]);
    if (resource) found.push(resource);
  }
  return found;
}

async function main() {
  const root = path.resolve(__dirname, '..');
  const asarPath = path.join(root, 'dist', 'win-unpacked', 'resources', 'app.asar');
  assert.ok(fs.existsSync(asarPath), 'Packaged app.asar was not created: ' + asarPath);

  // Use electron-builder's ASAR implementation to inspect the real archive.
  const entries = new Set((await asar.listPackage(asarPath)).map(entry => String(entry).replace(/\\/g, '/').replace(/^\/+/, '')));
  const checked = new Set();
  const checkResource = (resource, from, kind) => {
    const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(from), resource));
    assert.ok(!resolved.startsWith('../') && resolved !== '..', 'Unsafe relative resource path in ' + from + ': ' + resource);
    assert.ok(entries.has(resolved), 'Missing packaged ' + kind + ' in app.asar: ' + resolved + ' (referenced by ' + from + ')');
    return resolved;
  };

  const mainSource = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  const mainDependencies = [...mainSource.matchAll(/require\(['"]\.\/([^'"]+)['"]\)/g)]
    .map(match => match[1].endsWith('.js') ? match[1] : match[1] + '.js');
  for (const dependency of new Set(mainDependencies)) {
    assert.ok(entries.has(dependency), 'Missing packaged main-process dependency in app.asar: ' + dependency);
    checked.add(dependency);
  }

  const preload = 'preload.js';
  assert.ok(entries.has(preload), 'Preload script is missing from app.asar');
  checked.add(preload);
  const preloadSource = fs.readFileSync(path.join(root, preload), 'utf8');
  for (const match of preloadSource.matchAll(/require\(['"]\.\/([^'"]+)['"]\)/g)) {
    const dependency = match[1].endsWith('.js') ? match[1] : match[1] + '.js';
    assert.ok(entries.has(dependency), 'Missing packaged preload dependency in app.asar: ' + dependency);
    checked.add(dependency);
  }

  const documents = ['renderer/index.html', 'fishing-game/overlay.html'];
  const cssQueue = [];
  for (const document of documents) {
    assert.ok(entries.has(document), 'Packaged application document is missing: ' + document);
    checked.add(document);
    const source = fs.readFileSync(path.join(root, document), 'utf8');
    for (const resource of htmlResources(source)) {
      const resolved = checkResource(resource, document, 'HTML resource');
      checked.add(resolved);
      if (resolved.endsWith('.css')) cssQueue.push(resolved);
    }
  }

  while (cssQueue.length) {
    const stylesheet = cssQueue.shift();
    if (checked.has('css:' + stylesheet)) continue;
    checked.add('css:' + stylesheet);
    const source = fs.readFileSync(path.join(root, ...stylesheet.split('/')), 'utf8');
    for (const resource of cssResources(source)) {
      const resolved = checkResource(resource, stylesheet, 'CSS resource');
      checked.add(resolved);
      if (resolved.endsWith('.css')) cssQueue.push(resolved);
    }
  }

  assert.ok(entries.has('fishing-queue-store.js'), 'Fishing queue store is missing from app.asar');
  console.log('Verified ' + checked.size + ' packaged files, including main/preload dependencies and local HTML/CSS resources.');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
