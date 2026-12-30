'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createChannelCredentials } = require('../channel-credentials');

function fixture(t, available = true) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cgamer-channel-credentials-'));
  const file = path.join(dir, 'channel-credentials.json');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const safeStorage = {
    isEncryptionAvailable: () => available,
    encryptString: value => Buffer.from('encrypted:' + value),
    decryptString: value => {
      const decoded = value.toString();
      if (!decoded.startsWith('encrypted:')) throw Error('invalid ciphertext');
      return decoded.slice('encrypted:'.length);
    }
  };
  const secrets = [];
  return { file, safeStorage, secrets, create: () => createChannelCredentials({ file, safeStorage, onSecret: value => secrets.push(value) }) };
}

test('stores separate encrypted credentials for multiple channel connections', t => {
  const f = fixture(t), vault = f.create();
  assert.equal(vault.save('twitch:creator-a', { platform: 'twitch', username: 'bot_a', channel: 'creator-a', token: 'oauth:tokenA123' }).ok, true);
  assert.equal(vault.save('twitch:creator-b', { platform: 'twitch', username: 'bot_b', channel: 'creator-b', token: 'oauth:tokenB456' }).ok, true);
  assert.equal(vault.getToken('twitch:creator-a'), 'oauth:tokenA123');
  assert.equal(vault.getToken('twitch:creator-b'), 'oauth:tokenB456');
  assert.equal(vault.get('twitch:creator-a').channel, 'creator-a');
  assert.equal(vault.get('twitch:creator-b').channel, 'creator-b');
  const raw = fs.readFileSync(f.file, 'utf8');
  assert.doesNotMatch(raw, /oauth:tokenA123|oauth:tokenB456/);
  const persisted = JSON.parse(raw);
  assert.equal(Buffer.from(persisted.accounts['twitch:creator-a'].encryptedToken, 'base64').toString(), 'encrypted:oauth:tokenA123');
  assert.equal(Buffer.from(persisted.accounts['twitch:creator-b'].encryptedToken, 'base64').toString(), 'encrypted:oauth:tokenB456');
});

test('reloads encrypted credentials without exposing secrets in public account data', t => {
  const f = fixture(t), first = f.create();
  first.save('youtube:creator', { platform: 'youtube', username: 'Google account', channel: 'creator', token: 'google-secret-123' });
  const second = f.create();
  assert.equal(second.getToken('youtube:creator'), 'google-secret-123');
  assert.equal(f.secrets.includes('google-secret-123'), true);
  assert.doesNotMatch(JSON.stringify(second.list()), /google-secret-123|encryptedToken/);
  assert.equal(second.get('youtube:creator').hasToken, true);
});

test('removing one channel credential does not affect other accounts', t => {
  const f = fixture(t), vault = f.create();
  vault.save('kick:one', { platform: 'kick', token: 'kick-secret-123' });
  vault.save('vk:two', { platform: 'vk', token: 'vk-secret-123' });
  assert.equal(vault.remove('kick:one').ok, true);
  assert.equal(vault.getToken('kick:one'), '');
  assert.equal(vault.getToken('vk:two'), 'vk-secret-123');
});

test('refuses plaintext persistence when OS encryption is unavailable', t => {
  const f = fixture(t, false), vault = f.create();
  const result = vault.save('twitch:one', { platform: 'twitch', token: 'oauth:secret123' });
  assert.equal(result.ok, false);
  assert.equal(fs.existsSync(f.file), false);
  assert.equal(vault.getToken('twitch:one'), '');
});

test('preserves encrypted credentials when OS encryption is temporarily unavailable', t => {
  const f = fixture(t, false);
  const original = JSON.stringify({
    version: 1,
    accounts: {
      'twitch:one': {
        platform: 'twitch',
        encryptedToken: Buffer.from('opaque-value').toString('base64')
      }
    }
  });
  fs.writeFileSync(f.file, original);
  const vault = f.create();
  assert.equal(vault.list().length, 1);
  assert.equal(vault.remove('twitch:one').ok, false);
  assert.equal(fs.readFileSync(f.file, 'utf8'), original);
});

test('rejects malformed IDs, platforms, tokens and secret-like public metadata', t => {
  const f = fixture(t), vault = f.create();
  assert.equal(vault.save('../unsafe', { platform: 'twitch', token: 'oauth:secret123' }).ok, false);
  assert.equal(vault.save('twitch:one', { platform: 'unknown', token: 'oauth:secret123' }).ok, false);
  assert.equal(vault.save('twitch:one', { platform: 'twitch', token: 'short' }).ok, false);
  assert.equal(vault.save('twitch:one', { platform: 'twitch', token: 'oauth:secret123', username: 'bot', channel: 'one' }).ok, true);
  assert.doesNotMatch(JSON.stringify(vault.list()), /secret123/);
});

test('refuses new writes after shutdown and clears in-memory credentials', t => {
  const f = fixture(t), vault = f.create();
  vault.save('twitch:one', { platform: 'twitch', token: 'oauth:secret123' });
  vault.shutdown();
  assert.equal(vault.getToken('twitch:one'), '');
  assert.equal(vault.list().length, 0);
  assert.equal(vault.save('twitch:two', { platform: 'twitch', token: 'oauth:another123' }).ok, false);
});

test('preserves a corrupted credential file before accepting new credentials', t => {
  const f = fixture(t);
  const original = 'corrupted-encrypted-credentials';
  fs.writeFileSync(f.file, original);
  const vault = f.create();
  assert.equal(vault.list().length, 0);
  assert.equal(vault.save('twitch:recovered', {
    platform: 'twitch',
    username: 'bot',
    channel: 'recovered',
    token: 'oauth:recovered123'
  }).ok, true);
  const recovery = fs.readdirSync(path.dirname(f.file))
    .find(name => name.startsWith('channel-credentials.json.recovery-'));
  assert.ok(recovery);
  assert.equal(fs.readFileSync(path.join(path.dirname(f.file), recovery), 'utf8'), original);
  assert.equal(vault.getToken('twitch:recovered'), 'oauth:recovered123');
  assert.equal(JSON.parse(fs.readFileSync(f.file, 'utf8')).accounts['twitch:recovered'].platform, 'twitch');
});

test('rejects malformed credential input without throwing', t => {
  const f = fixture(t), vault = f.create();
  assert.equal(vault.save('twitch:one', null).ok, false);
});

test('preserves the full credential file when an individual record is malformed', t => {
  const f = fixture(t);
  const original = JSON.stringify({
    version: 1,
    accounts: {
      'twitch:broken': { platform: 'twitch', encryptedToken: 42 },
      'kick:valid': { platform: 'kick', encryptedToken: Buffer.from('encrypted:kick-secret-123').toString('base64') }
    }
  });
  fs.writeFileSync(f.file, original);
  const vault = f.create();
  assert.equal(vault.list().length, 0);
  assert.equal(vault.save('twitch:recovered', {
    platform: 'twitch',
    token: 'oauth:recovered123'
  }).ok, true);
  const recovery = fs.readdirSync(path.dirname(f.file))
    .find(name => name.startsWith('channel-credentials.json.recovery-'));
  assert.ok(recovery);
  assert.equal(fs.readFileSync(path.join(path.dirname(f.file), recovery), 'utf8'), original);
});

test('blocks credential writes when a corrupted file cannot be backed up', t => {
  const f = fixture(t);
  const original = 'do-not-overwrite-this-corrupted-file';
  fs.writeFileSync(f.file, original);
  const copyFileSync = fs.copyFileSync;
  fs.copyFileSync = () => { throw new Error('simulated backup failure'); };
  let vault;
  try {
    vault = f.create();
  } finally {
    fs.copyFileSync = copyFileSync;
  }
  assert.equal(vault.list().length, 0);
  assert.equal(vault.save('twitch:blocked', {
    platform: 'twitch',
    token: 'oauth:blocked123'
  }).ok, false);
  assert.equal(fs.readFileSync(f.file, 'utf8'), original);
});

test('preserves credential files that exceed the supported account limit', t => {
  const f = fixture(t);
  const accounts = {};
  for (let i = 0; i < 101; i++) {
    accounts['twitch:account-' + i] = {
      platform: 'twitch',
      encryptedToken: Buffer.from('encrypted:oauth:token' + i + '123').toString('base64')
    };
  }
  const original = JSON.stringify({ version: 1, accounts });
  fs.writeFileSync(f.file, original);
  const vault = f.create();
  assert.equal(vault.list().length, 0);
  assert.equal(vault.save('twitch:recovered', {
    platform: 'twitch',
    token: 'oauth:recovered123'
  }).ok, true);
  const recovery = fs.readdirSync(path.dirname(f.file))
    .find(name => name.startsWith('channel-credentials.json.recovery-'));
  assert.ok(recovery);
  assert.equal(fs.readFileSync(path.join(path.dirname(f.file), recovery), 'utf8'), original);
});

test('preserves credential files when an encrypted token cannot be decrypted', t => {
  const f = fixture(t);
  const original = JSON.stringify({
    version: 1,
    accounts: {
      'twitch:broken': {
        platform: 'twitch',
        encryptedToken: Buffer.from('not-valid-ciphertext').toString('base64')
      },
      'kick:valid': {
        platform: 'kick',
        encryptedToken: Buffer.from('encrypted:kick-secret-123').toString('base64')
      }
    }
  });
  fs.writeFileSync(f.file, original);
  const vault = f.create();
  assert.equal(vault.list().length, 0);
  assert.equal(vault.save('twitch:recovered', {
    platform: 'twitch',
    token: 'oauth:recovered123'
  }).ok, true);
  const recovery = fs.readdirSync(path.dirname(f.file))
    .find(name => name.startsWith('channel-credentials.json.recovery-'));
  assert.ok(recovery);
  assert.equal(fs.readFileSync(path.join(path.dirname(f.file), recovery), 'utf8'), original);
});

test('preserves credentials when safeStorage availability check throws', t => {
  const f = fixture(t);
  const original = JSON.stringify({
    version: 1,
    accounts: {
      'twitch:one': {
        platform: 'twitch',
        encryptedToken: Buffer.from('opaque-encrypted-token').toString('base64')
      }
    }
  });
  fs.writeFileSync(f.file, original);
  f.safeStorage.isEncryptionAvailable = () => { throw new Error('safeStorage temporarily unavailable'); };
  const vault = f.create();
  assert.equal(vault.list().length, 1);
  assert.equal(vault.getToken('twitch:one'), '');
  assert.equal(vault.remove('twitch:one').ok, false);
  assert.equal(vault.save('twitch:two', {
    platform: 'twitch',
    token: 'oauth:another123'
  }).ok, false);
  assert.equal(fs.readFileSync(f.file, 'utf8'), original);
  assert.equal(fs.readdirSync(path.dirname(f.file)).some(name =>
    name.startsWith('channel-credentials.json.recovery-')), false);
});

test('does not treat credentials as corrupted when safeStorage availability changes during load', t => {
  const f = fixture(t);
  const initial = f.create();
  assert.equal(initial.save('twitch:one', {
    platform: 'twitch',
    token: 'oauth:stable123'
  }).ok, true);
  initial.shutdown();

  let checks = 0;
  f.safeStorage.isEncryptionAvailable = () => ++checks > 1;
  const vault = f.create();
  assert.equal(vault.list().length, 1);
  assert.equal(vault.getToken('twitch:one'), 'oauth:stable123');
  assert.equal(fs.readdirSync(path.dirname(f.file)).some(name =>
    name.startsWith('channel-credentials.json.recovery-')), false);
});

test('preserves existing credentials when encryption of an update fails', t => {
  const f = fixture(t);
  const vault = f.create();
  assert.equal(vault.save('twitch:one', {
    platform: 'twitch',
    token: 'oauth:original123'
  }).ok, true);
  const original = fs.readFileSync(f.file, 'utf8');
  f.safeStorage.encryptString = () => { throw new Error('encryption failed'); };
  const result = vault.save('twitch:one', {
    platform: 'twitch',
    token: 'oauth:replacement123'
  });
  assert.equal(result.ok, false);
  assert.equal(vault.getToken('twitch:one'), 'oauth:original123');
  assert.equal(fs.readFileSync(f.file, 'utf8'), original);
});
