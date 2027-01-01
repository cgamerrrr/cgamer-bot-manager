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


test('ignores a YouTube live-chat poll that resolves after the chat was stopped', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cgamer-youtube-poll-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'youtube.json');
  const storage = {
    isEncryptionAvailable: () => true,
    encryptString: value => Buffer.from(value, 'utf8'),
    decryptString: value => Buffer.from(value).toString('utf8')
  };
  fs.writeFileSync(file, JSON.stringify({
    accessEncrypted: Buffer.from('access-token').toString('base64'),
    refreshEncrypted: Buffer.from('refresh-token').toString('base64'),
    clientId: '123456789012-abcdefghijklmnopqrstuvwxyz.apps.googleusercontent.com',
    username: 'Creator', channelId: 'UC-test', expiresAt: Date.now() + 3600000
  }));
  let finishPoll;
  const events = [];
  const axios = async config => {
    if (config.url.endsWith('/liveBroadcasts')) return { data: { items: [{ snippet: { liveChatId: 'live-chat-1' } }] } };
    if (config.url.endsWith('/liveChat/messages')) return await new Promise(resolve => { finishPoll = resolve; });
    throw new Error('unexpected request');
  };
  const accounts = createYouTubeAccounts({ axios, safeStorage: storage, file, onChat: event => events.push(event) });
  t.after(() => accounts.shutdown());
  assert.equal((await accounts.startChat()).ok, true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(typeof finishPoll, 'function');
  accounts.stopChat();
  finishPoll({ data: { items: [{ id: 'late-message', snippet: { displayMessage: 'stale' }, authorDetails: { displayName: 'Viewer' } }], pollingIntervalMillis: 1000 } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(events.length, 0);
  assert.equal(accounts.snapshot().chatStatus, 'stopped');
});

test('cancels a YouTube chat start when stop is requested during broadcast lookup', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cgamer-youtube-start-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'youtube.json');
  const storage = {
    isEncryptionAvailable: () => true,
    encryptString: value => Buffer.from(value, 'utf8'),
    decryptString: value => Buffer.from(value).toString('utf8')
  };
  fs.writeFileSync(file, JSON.stringify({
    accessEncrypted: Buffer.from('access-token').toString('base64'),
    refreshEncrypted: Buffer.from('refresh-token').toString('base64'),
    clientId: '123456789012-abcdefghijklmnopqrstuvwxyz.apps.googleusercontent.com',
    username: 'Creator', channelId: 'UC-test', expiresAt: Date.now() + 3600000
  }));
  let finishLookup;
  const axios = async config => {
    if (config.url.endsWith('/liveBroadcasts')) return await new Promise(resolve => { finishLookup = resolve; });
    throw new Error('unexpected request');
  };
  const accounts = createYouTubeAccounts({ axios, safeStorage: storage, file });
  t.after(() => accounts.shutdown());
  const starting = accounts.startChat();
  await new Promise(resolve => setImmediate(resolve));
  accounts.stopChat();
  finishLookup({ data: { items: [{ snippet: { liveChatId: 'stale-chat' } }] } });
  assert.equal((await starting).ok, false);
  assert.equal(accounts.snapshot().liveChatId, '');
  assert.equal(accounts.snapshot().chatStatus, 'stopped');
});


test('backs off after transient YouTube live-chat polling errors and resumes normal polling', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cgamer-youtube-backoff-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'youtube.json');
  const storage = {
    isEncryptionAvailable: () => true,
    encryptString: value => Buffer.from(value, 'utf8'),
    decryptString: value => Buffer.from(value).toString('utf8')
  };
  fs.writeFileSync(file, JSON.stringify({
    accessEncrypted: Buffer.from('access-token').toString('base64'),
    refreshEncrypted: Buffer.from('refresh-token').toString('base64'),
    clientId: '123456789012-abcdefghijklmnopqrstuvwxyz.apps.googleusercontent.com',
    username: 'Creator', channelId: 'UC-test', expiresAt: Date.now() + 3600000
  }));
  const timers = [];
  let polls = 0;
  const axios = async config => {
    if (config.url.endsWith('/liveBroadcasts')) return { data: { items: [{ snippet: { liveChatId: 'live-chat-1' } }] } };
    if (config.url.endsWith('/liveChat/messages')) {
      polls++;
      if (polls === 1) throw new Error('temporary network failure');
      return { data: { items: [], pollingIntervalMillis: 1200 } };
    }
    throw new Error('unexpected request');
  };
  const accounts = createYouTubeAccounts({
    axios, safeStorage: storage, file,
    setTimeoutFn: (fn, delay) => { timers.push({ fn, delay }); return { unref() {} }; },
    clearTimeoutFn: () => {}
  });
  t.after(() => accounts.shutdown());
  assert.equal((await accounts.startChat()).ok, true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(polls, 1);
  assert.equal(timers[0].delay, 5000);
  assert.equal(accounts.snapshot().chatStatus, 'error');
  timers[0].fn();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(polls, 2);
  assert.equal(timers[1].delay, 1200);
  assert.equal(accounts.snapshot().chatStatus, 'receiving');
});

test('backs up corrupted YouTube credentials before accepting replacement auth', t => {
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-youtube-corrupt-'));
 const file=path.join(dir,'youtube.json'),original='{"accessEncrypted":';
 fs.writeFileSync(file,original);
 const storage={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>Buffer.from(b).toString()};
 const accounts=createYouTubeAccounts({axios:{},safeStorage:storage,file});
 t.after(()=>{accounts.shutdown();fs.rmSync(dir,{recursive:true,force:true});});
 assert.equal(accounts.logout().ok,true);
 const backup=fs.readdirSync(dir).find(name=>name.startsWith('youtube.json.recovery-'));
 assert.ok(backup);
 assert.equal(fs.readFileSync(path.join(dir,backup),'utf8'),original);
});
test('blocks YouTube credential writes when corrupted data cannot be backed up', t => {
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-youtube-blocked-'));
 const file=path.join(dir,'youtube.json'),original='do-not-overwrite';
 fs.writeFileSync(file,original);
 const copy=fs.copyFileSync;fs.copyFileSync=()=>{throw Error('backup failure');};
 const storage={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>Buffer.from(b).toString()};
 let accounts;try{accounts=createYouTubeAccounts({axios:{},safeStorage:storage,file});}finally{fs.copyFileSync=copy;}
 t.after(()=>{accounts.shutdown();fs.rmSync(dir,{recursive:true,force:true});});
 assert.equal(accounts.logout().ok,false);
 assert.equal(fs.readFileSync(file,'utf8'),original);
});
