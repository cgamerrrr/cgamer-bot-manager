'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseChannelUrl, createChannelRegistry } = require('../channel-registry');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cgamer-channels-'));
  const file = path.join(dir, 'channels.json');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { file, registry: createChannelRegistry({ file, now: () => '2026-12-25T00:00:00.000Z' }) };
}

test('recognizes channel links on all requested platforms', () => {
  assert.equal(parseChannelUrl('https://twitch.tv/creator').platform, 'twitch');
  assert.equal(parseChannelUrl('https://www.twitch.tv/creator').platform, 'twitch');
  assert.equal(parseChannelUrl('https://m.twitch.tv/creator').platform, 'twitch');
  assert.equal(parseChannelUrl('https://www.kick.com/creator').platform, 'kick');
  assert.equal(parseChannelUrl('https://kick.com/creator').platform, 'kick');
  assert.equal(parseChannelUrl('https://live.vkvideo.ru/creator').platform, 'vk');
  assert.equal(parseChannelUrl('https://goodgame.ru/channel/creator/').platform, 'goodgame');
  assert.equal(parseChannelUrl('https://goodgame.ru/cgamer__').platform, 'goodgame');
  assert.equal(parseChannelUrl('https://www.goodgame.ru/cgamer__').handle, 'cgamer__');
  assert.deepEqual(parseChannelUrl('https://goodgame.ru/user/378870'), { platform: 'goodgame', handle: 'user:378870', url: 'https://goodgame.ru/user/378870' });
  assert.equal(parseChannelUrl('https://goodgame.ru/chat/123'), null);
  assert.equal(parseChannelUrl('https://youtube.com/@creator').platform, 'youtube');
  assert.equal(parseChannelUrl('https://www.youtube.com/@creator').platform, 'youtube');
  assert.equal(parseChannelUrl('https://m.youtube.com/@creator').platform, 'youtube');
  assert.equal(parseChannelUrl('https://www.youtube.com/channel/UC123456').handle, 'channel/UC123456');
});

test('rejects unsafe, malformed and non-channel URLs', () => {
  for (const value of ['', 'javascript:alert(1)', 'http://twitch.tv/name', 'https://user:pass@kick.com/name', 'https://evil.example/name', 'https://youtube.com/watch?v=123', 'https://goodgame.ru/login']) {
    assert.equal(parseChannelUrl(value), null, value);
  }
});

test('adds channel links without pretending that OAuth is connected', t => {
  const { registry, file } = fixture(t);
  const result = registry.add({ url: 'https://youtube.com/@Creator' });
  assert.equal(result.ok, true);
  assert.equal(result.channel.authenticated, false);
  assert.equal(result.channel.status, 'linked');
  assert.match(result.message, /не авторизация аккаунта/);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).length, 1);
});

test('deduplicates channels case-insensitively and persists across restarts', t => {
  const { registry, file } = fixture(t);
  assert.equal(registry.add({ url: 'https://kick.com/Creator' }).ok, true);
  assert.equal(registry.add({ url: 'https://kick.com/creator/' }).duplicate, true);
  assert.equal(createChannelRegistry({ file }).list().length, 1);
});

test('removes only the selected channel and enforces a bounded list', t => {
  const { registry } = fixture(t);
  registry.add({ url: 'https://twitch.tv/one' });
  registry.add({ url: 'https://youtube.com/@two' });
  assert.equal(registry.remove('twitch:one').ok, true);
  assert.deepEqual(registry.list().map(x => x.id), ['youtube:two']);
  assert.equal(registry.remove('missing').ok, false);
});

test('moves channels up and down and persists the new order', t => {
  const { registry, file } = fixture(t);
  registry.add({ url: 'https://twitch.tv/one' });
  registry.add({ url: 'https://kick.com/two' });
  registry.add({ url: 'https://goodgame.ru/three' });
  assert.equal(registry.move('goodgame:three', 'up').ok, true);
  assert.deepEqual(registry.list().map(x => x.id), ['twitch:one', 'goodgame:three', 'kick:two']);
  assert.equal(registry.move('twitch:one', 'down').ok, true);
  assert.deepEqual(createChannelRegistry({ file }).list().map(x => x.id), ['goodgame:three', 'twitch:one', 'kick:two']);
  assert.equal(registry.move('missing', 'up').ok, false);
  assert.equal(registry.move('kick:two', 'sideways').ok, false);
});

test('capability metadata does not imply that linked channels are authenticated', t => {
  const { registry } = fixture(t);
  const youtube = registry.add({ url: 'https://youtube.com/@channel' }).channel;
  assert.equal(youtube.capabilities.chatRead, true);
  assert.equal(youtube.authenticated, false);
});

test('preserves a corrupt channel registry before accepting replacement data', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cgamer-channels-corrupt-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'channels.json');
  const original = '{broken channel data';
  fs.writeFileSync(file, original);
  const registry = createChannelRegistry({ file });
  assert.deepEqual(registry.list(), []);
  assert.equal(registry.add({ url: 'https://twitch.tv/recovered' }).ok, true);
  const backup = fs.readdirSync(dir).find(name => name.startsWith('channels.json.recovery-'));
  assert.ok(backup);
  assert.equal(fs.readFileSync(path.join(dir, backup), 'utf8'), original);
});
test('blocks channel registry writes if corrupt data cannot be backed up', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cgamer-channels-blocked-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'channels.json');
  const original = '{broken channel data';
  fs.writeFileSync(file, original);
  const copy = fs.copyFileSync;
  fs.copyFileSync = () => { throw Error('simulated backup failure'); };
  let registry;
  try { registry = createChannelRegistry({ file }); } finally { fs.copyFileSync = copy; }
  assert.equal(registry.add({ url: 'https://twitch.tv/blocked' }).ok, false);
  assert.equal(fs.readFileSync(file, 'utf8'), original);
});
test('preserves a structurally invalid channel registry before rewriting', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cgamer-channels-invalid-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'channels.json');
  const original = JSON.stringify([{ id: 'broken', platform: 'unknown', url: 'https://example.test' }]);
  fs.writeFileSync(file, original);
  const registry = createChannelRegistry({ file });
  assert.equal(registry.list().length, 0);
  assert.equal(registry.add({ url: 'https://twitch.tv/recovered' }).ok, true);
  const backup = fs.readdirSync(dir).find(name => name.startsWith('channels.json.recovery-'));
  assert.ok(backup);
  assert.equal(fs.readFileSync(path.join(dir, backup), 'utf8'), original);
});
