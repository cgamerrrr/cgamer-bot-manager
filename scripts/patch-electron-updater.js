'use strict';

const fs = require('node:fs');
const path = require('node:path');

const EXPECTED_UPDATER_VERSION = '6.8.11';
const OLD_RULE = 'const shouldFetchVersion = !currentChannel || ["alpha", "beta"].includes(currentChannel);';
const NEW_RULE = 'const shouldFetchVersion = !currentChannel || currentChannel === "alpha";';

function patchElectronUpdater({ rootDir = path.resolve(__dirname, '..'), expectedVersion = EXPECTED_UPDATER_VERSION } = {}) {
  const packagePath = path.join(rootDir, 'node_modules', 'electron-updater', 'package.json');
  const providerPath = path.join(rootDir, 'node_modules', 'electron-updater', 'out', 'providers', 'GitHubProvider.js');

  if (!fs.existsSync(packagePath) || !fs.existsSync(providerPath)) {
    throw new Error('electron-updater is not installed or its GitHub provider file is missing.');
  }

  const installed = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
  if (installed.version !== expectedVersion) {
    throw new Error(`Unsupported electron-updater version ${installed.version}; expected ${expectedVersion}. Review the update-channel patch before upgrading this dependency.`);
  }

  const source = fs.readFileSync(providerPath, 'utf8');
  if (source.includes(NEW_RULE)) return { changed: false, version: installed.version };
  const occurrences = source.split(OLD_RULE).length - 1;
  if (occurrences !== 1) {
    throw new Error('Could not safely locate the expected GitHub beta-channel selection rule in electron-updater.');
  }

  fs.writeFileSync(providerPath, source.replace(OLD_RULE, NEW_RULE), 'utf8');
  return { changed: true, version: installed.version };
}

if (require.main === module) {
  const result = patchElectronUpdater();
  process.stdout.write(result.changed
    ? `Patched electron-updater ${result.version}: beta builds now skip stable releases.\\n`
    : `electron-updater ${result.version} beta-channel patch is already applied.\\n`);
}

module.exports = { patchElectronUpdater, EXPECTED_UPDATER_VERSION, OLD_RULE, NEW_RULE };
