'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { pkcePair, normalizeYouTubeMessage, SCOPE, createYouTubeAccounts } = require('../youtube-accounts');

test('creates a valid high-entropy PKCE S256 pair', () => {
  const pair = pkcePair();
  assert.match(pair.verifier, /^[A-Za-z0-9_-]{43,128}$/);
  assert.match(pair.challenge, /^[A-Za-z0-9_-]{43,}$/);
  assert.notEqual(pair.verifier, pair.challenge);
});

test('normalizes YouTube live chat messages and ignores incomplete events', () => {
  const entry = normalizeYouTubeMessage({
    id: 'message-1',
    snippet: { displayMessage: 'Hello chat' },
    authorDetails: { displayName: 'Creator', channelId: 'UC123' }
  });
  assert.deepEqual(entry, { username: 'Creator', text: 'Hello chat', channel: 'UC123', roles: { moderator: false, broadcaster: false, owner: false, subscriber: false } });
  const owner = normalizeYouTubeMessage({ id: 'message-2', snippet: { displayMessage: 'Hi' }, authorDetails: { displayName: 'Creator', channelId: 'UC123', isChatOwner: true } });
  assert.equal(owner.roles.broadcaster, true);
  const sponsor = normalizeYouTubeMessage({ id: 'message-3', snippet: { displayMessage: 'Thanks' }, authorDetails: { displayName: 'Fan', channelId: 'UC123', isChatSponsor: true } });
  assert.equal(sponsor.roles.subscriber, true);
  assert.equal(normalizeYouTubeMessage({ id: 'x', snippet: {}, authorDetails: {} }), null);
});

test('requests the YouTube live-chat scope for reading and writing', () => {
  assert.equal(SCOPE, 'https://www.googleapis.com/auth/youtube.force-ssl');
});

test('completes Google desktop OAuth using state, PKCE and encrypted token storage', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cgamer-youtube-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'youtube.json');
  const storage = {
    isEncryptionAvailable: () => true,
    encryptString: value => Buffer.from(value, 'utf8'),
    decryptString: value => Buffer.from(value).toString('utf8')
  };
  let authorizationUrl = '';
  const axios = {
    post: async (url, body) => {
      assert.equal(url, 'https://oauth2.googleapis.com/token');
      const form = new URLSearchParams(body);
      assert.ok(form.get('code_verifier'));
      assert.equal(form.get('grant_type'), 'authorization_code');
      return { data: { access_token: 'access-token-example', refresh_token: 'refresh-token-example', expires_in: 3600 } };
    },
    get: async (url, config) => {
      assert.equal(url, 'https://youtube.googleapis.com/youtube/v3/channels');
      assert.equal(config.headers.Authorization, 'Bearer access-token-example');
      return { data: { items: [{ id: 'UC-test-123', snippet: { title: 'Test Creator' } }] } };
    }
  };
  let latest;
  const accounts = createYouTubeAccounts({
    axios, safeStorage: storage, file,
    openExternal: async url => { authorizationUrl = url; },
    onChange: state => { latest = state; }
  });
  t.after(() => accounts.shutdown());
  const result = await accounts.beginAuth({ clientId: '123456789012-abcdefghijklmnopqrstuvwxyz.apps.googleusercontent.com' });
  assert.equal(result.ok, true, result.message);
  for (let i = 0; i < 50 && !authorizationUrl; i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.ok(authorizationUrl);
  const auth = new URL(authorizationUrl);
  assert.equal(auth.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(auth.searchParams.get('scope'), SCOPE);
  const redirect = new URL(auth.searchParams.get('redirect_uri'));
  await new Promise((resolve, reject) => {
    http.get(redirect.origin + '/?code=sample-code&state=' + encodeURIComponent(auth.searchParams.get('state')), response => {
      response.resume(); response.on('end', resolve);
    }).on('error', reject);
  });
  for (let i = 0; i < 50 && !latest?.hasToken; i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(accounts.snapshot().hasToken, true);
  assert.equal(accounts.snapshot().username, 'Test Creator');
  assert.equal(accounts.snapshot().channelId, 'UC-test-123');
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.notEqual(saved.accessEncrypted, 'access-token-example');
  assert.notEqual(saved.refreshEncrypted, 'refresh-token-example');
});
