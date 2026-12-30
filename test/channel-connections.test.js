'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createChannelConnections, runtimeId } = require('../channel-connections');
const { createPlatformRuntime } = require('../platform-runtime');

function fixture(channels = []) {
  const records = channels.map((channel, index) => ({
    id: channel.id || 'goodgame:creator-' + index,
    platform: channel.platform || 'goodgame',
    platformName: 'GoodGame',
    handle: channel.handle || 'creator-' + index,
    url: channel.url || 'https://goodgame.ru/channel/creator-' + index,
    createdAt: '2026-12-27T00:00:00.000Z',
    capabilities: { chatRead: true, chatWrite: false, events: false }
  }));
  const registry = {
    list: () => records.map(record => ({ ...record })),
    remove: id => {
      const index = records.findIndex(record => record.id === id);
      if (index < 0) return { ok: false, message: 'missing' };
      records.splice(index, 1);
      return { ok: true };
    }
  };
  const runtime = createPlatformRuntime();
  const calls = new Map();
  const manager = createChannelConnections({
    registry, runtime,
    adapterFactories: {
      goodgame: (channel, connectionId) => {
        const log = [];
        calls.set(channel.id, log);
        return {
          adapter: {
            connect: async config => { log.push(['connect', config]); return { ok: true, channel: channel.handle }; },
            disconnect: async () => { log.push(['disconnect']); },
            send: async text => { log.push(['send', text]); return { ok: true }; }
          },
          capabilities: { chatRead: true, chatWrite: false },
          channel: channel.handle,
          getStatus: () => ({ status: 'receiving' }),
          cleanup: () => log.push(['cleanup'])
        };
      }
    }
  });
  return { manager, runtime, registry, records, calls };
}

test('creates a distinct runtime connection for every linked channel', async () => {
  const { manager, runtime, calls } = fixture([{id:'goodgame:alpha'}, {id:'goodgame:beta'}]);
  assert.equal((await manager.connect('goodgame:alpha', {channelId:'101'})).ok, true);
  assert.equal((await manager.connect('goodgame:beta', {channelId:'202'})).ok, true);
  assert.deepEqual(runtime.snapshot().map(item => item.id).sort(), [runtimeId('goodgame:alpha'), runtimeId('goodgame:beta')].sort());
  assert.equal(runtime.snapshot().filter(item => item.connected).length, 2);
  assert.deepEqual(calls.get('goodgame:alpha'), [['connect', {channelId:'101'}]]);
  assert.deepEqual(calls.get('goodgame:beta'), [['connect', {channelId:'202'}]]);
});

test('disconnecting one linked channel leaves the other channel running', async () => {
  const { manager, runtime, calls } = fixture([{id:'goodgame:first'}, {id:'goodgame:second'}]);
  await manager.connect('goodgame:first', {channelId:'11'});
  await manager.connect('goodgame:second', {channelId:'22'});
  assert.equal((await manager.disconnect('goodgame:first')).ok, true);
  assert.equal(runtime.snapshot().find(item => item.id === runtimeId('goodgame:first')).connected, false);
  assert.equal(runtime.snapshot().find(item => item.id === runtimeId('goodgame:second')).connected, true);
  assert.deepEqual(calls.get('goodgame:second').map(item => item[0]), ['connect']);
});

test('removing a channel disconnects, unregisters and cleans only its adapter', async () => {
  const { manager, runtime, records, calls } = fixture([{id:'goodgame:remove'}, {id:'goodgame:keep'}]);
  await manager.connect('goodgame:remove', {channelId:'11'});
  await manager.connect('goodgame:keep', {channelId:'22'});
  assert.equal((await manager.remove('goodgame:remove')).ok, true);
  assert.equal(records.length, 1);
  assert.equal(runtime.snapshot().some(item => item.id === runtimeId('goodgame:remove')), false);
  assert.deepEqual(calls.get('goodgame:remove').map(item => item[0]), ['connect','disconnect','cleanup']);
  assert.equal(runtime.snapshot()[0].connected, true);
});

test('does not pretend unsupported platforms have a working independent adapter', async () => {
  const { manager } = fixture([{id:'twitch:creator',platform:'twitch'}]);
  assert.equal(manager.snapshot()[0].connectable, false);
  assert.equal(manager.snapshot()[0].status, 'linked');
  assert.equal((await manager.connect('twitch:creator')).ok, false);
});

test('shutdown independently drains and cleans every managed channel', async () => {
  const { manager, runtime, calls } = fixture([{id:'goodgame:a'}, {id:'goodgame:b'}]);
  await manager.connect('goodgame:a', {channelId:'1'});
  await manager.connect('goodgame:b', {channelId:'2'});
  await manager.shutdown();
  assert.equal(runtime.snapshot().length, 0);
  assert.deepEqual(calls.get('goodgame:a').map(item => item[0]), ['connect','disconnect','cleanup']);
  assert.deepEqual(calls.get('goodgame:b').map(item => item[0]), ['connect','disconnect','cleanup']);
  assert.equal((await manager.connect('goodgame:a')).ok, false);
});

test('recreates an inactive adapter so updated GoodGame credentials take effect', async () => {
  const records = [{
    id: 'goodgame:credential-refresh', platform: 'goodgame',
    platformName: 'GoodGame', handle: 'creator',
    url: 'https://goodgame.ru/channel/creator'
  }];
  const registry = {
    list: () => records.map(row => ({ ...row })),
    remove: () => ({ ok: true })
  };
  const runtime = createPlatformRuntime();
  let credentialMode = 'guest';
  const connectedModes = [];
  let factoryCalls = 0;
  const manager = createChannelConnections({
    registry,
    runtime,
    adapterFactories: {
      goodgame: () => {
        factoryCalls += 1;
        const mode = credentialMode;
        return {
          adapter: {
            connect: async () => { connectedModes.push(mode); return { ok: true }; },
            disconnect: async () => {},
            send: async () => ({ ok: true })
          },
          capabilities: { chatRead: true, chatWrite: mode === 'oauth' }
        };
      }
    }
  });

  assert.equal((await manager.connect('goodgame:credential-refresh')).ok, true);
  assert.equal(runtime.snapshot()[0].capabilities.chatWrite, false);
  assert.equal((await manager.disconnect('goodgame:credential-refresh')).ok, true);

  credentialMode = 'oauth';
  assert.equal((await manager.connect('goodgame:credential-refresh')).ok, true);
  assert.equal(factoryCalls, 2);
  assert.deepEqual(connectedModes, ['guest', 'oauth']);
  assert.equal(runtime.snapshot()[0].capabilities.chatWrite, true);
  await manager.shutdown();
});

