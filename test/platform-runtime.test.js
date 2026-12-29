'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createPlatformRuntime, normalizeMessage } = require('../platform-runtime');

function adapter() {
  const calls = [];
  return {
    calls,
    connect: async config => { calls.push(['connect', config]); return { ok: true, channel: config.channel }; },
    disconnect: async () => { calls.push(['disconnect']); },
    send: async text => { calls.push(['send', text]); return { ok: true }; }
  };
}

test('registers independent connections for several platforms', async () => {
  const runtime = createPlatformRuntime();
  const twitch = adapter(), kick = adapter();
  assert.equal(runtime.register({ id: 'twitch:main', platform: 'twitch', adapter: twitch, capabilities: { chatRead: true, chatWrite: true } }).ok, true);
  assert.equal(runtime.register({ id: 'kick:second', platform: 'kick', adapter: kick, capabilities: { chatRead: true, chatWrite: true } }).ok, true);
  assert.equal((await runtime.connect('twitch:main', { channel: 'one' })).ok, true);
  assert.equal(runtime.snapshot().find(x => x.id === 'kick:second').connected, false);
  assert.equal((await runtime.connect('kick:second', { channel: 'two' })).ok, true);
  assert.equal(runtime.snapshot().filter(x => x.connected).length, 2);
});

test('cleans up an adapter when connect resolves after disconnect', async () => {
  const runtime = createPlatformRuntime();
  let finishConnect;
  let disconnects = 0;
  const slow = {
    connect: () => new Promise(resolve => { finishConnect = resolve; }),
    disconnect: async () => { disconnects += 1; },
    send: async () => ({ ok: true })
  };
  runtime.register({ id: 'kick:slow', platform: 'kick', adapter: slow, capabilities: { chatRead: true, chatWrite: true } });
  const connecting = runtime.connect('kick:slow');
  await Promise.resolve();
  const disconnecting = runtime.disconnect('kick:slow');
  await Promise.resolve();
  assert.equal(disconnects, 0);
  finishConnect({ ok: true, channel: 'late-channel' });
  const [result, disconnected] = await Promise.all([connecting, disconnecting]);
  assert.equal(result.ok, false);
  assert.equal(disconnected.ok, true);
  assert.equal(runtime.snapshot()[0].connected, false);
  assert.equal(disconnects, 1);
});

test('shutdown waits for in-flight connects and tears down late adapters', async () => {
  const runtime = createPlatformRuntime();
  let finishConnect;
  let disconnects = 0;
  const slow = {
    connect: () => new Promise(resolve => { finishConnect = resolve; }),
    disconnect: async () => { disconnects += 1; },
    send: async () => ({ ok: true })
  };
  runtime.register({ id: 'kick:shutdown', platform: 'kick', adapter: slow });
  const connecting = runtime.connect('kick:shutdown');
  await Promise.resolve();
  let shutdownFinished = false;
  const shuttingDown = runtime.shutdown().then(() => { shutdownFinished = true; });
  await Promise.resolve();
  assert.equal(shutdownFinished, false);
  finishConnect({ ok: true });
  const [result] = await Promise.all([connecting, shuttingDown]);
  assert.equal(result.ok, false);
  assert.equal(shutdownFinished, true);
  assert.equal(disconnects, 1);
  assert.equal(runtime.register({ id: 'kick:late', platform: 'kick', adapter: adapter() }).ok, false);
  assert.equal((await runtime.connect('kick:shutdown')).ok, false);
});

test('does not start a new adapter connect while a cancelled connect is still unwinding', async () => {
  const runtime = createPlatformRuntime();
  let finishFirst;
  let attempts = 0;
  let disconnects = 0;
  const slow = {
    connect: async () => {
      attempts += 1;
      if (attempts === 1) return new Promise(resolve => { finishFirst = resolve; });
      return { ok: true, channel: 'reconnected' };
    },
    disconnect: async () => { disconnects += 1; },
    send: async () => ({ ok: true })
  };
  runtime.register({ id: 'kick:retry', platform: 'kick', adapter: slow });
  const first = runtime.connect('kick:retry');
  await Promise.resolve();
  const disconnecting = runtime.disconnect('kick:retry');
  await Promise.resolve();
  const blocked = await runtime.connect('kick:retry');
  assert.equal(blocked.ok, false);
  assert.equal(attempts, 1);
  finishFirst({ ok: true, channel: 'stale' });
  const [firstResult, disconnectResult] = await Promise.all([first, disconnecting]);
  assert.equal(firstResult.ok, false);
  assert.equal(disconnectResult.ok, true);
  const second = await runtime.connect('kick:retry');
  assert.equal(second.ok, true);
  assert.equal(runtime.snapshot()[0].connected, true);
  assert.equal(runtime.snapshot()[0].channel, 'reconnected');
  assert.equal(attempts, 2);
  assert.equal(disconnects, 1);
});

test('disconnecting one connection does not stop another', async () => {
  const runtime = createPlatformRuntime();
  const a = adapter(), b = adapter();
  runtime.register({ id: 'twitch:a', platform: 'twitch', adapter: a });
  runtime.register({ id: 'youtube:b', platform: 'youtube', adapter: b });
  await runtime.connect('twitch:a');
  await runtime.connect('youtube:b');
  await runtime.disconnect('twitch:a');
  assert.equal(runtime.snapshot().find(x => x.id === 'twitch:a').connected, false);
  assert.equal(runtime.snapshot().find(x => x.id === 'youtube:b').connected, true);
  assert.deepEqual(b.calls.map(x => x[0]), ['connect']);
});

test('routes replies only through the selected connected channel', async () => {
  const runtime = createPlatformRuntime();
  const a = adapter(), b = adapter();
  runtime.register({ id: 'twitch:a', platform: 'twitch', adapter: a, capabilities: { chatWrite: true } });
  runtime.register({ id: 'kick:b', platform: 'kick', adapter: b, capabilities: { chatWrite: true } });
  await runtime.connect('twitch:a');
  assert.equal((await runtime.send('kick:b', 'hello')).ok, false);
  assert.equal((await runtime.send('twitch:a', 'hello')).ok, true);
  assert.deepEqual(a.calls.at(-1), ['send', 'hello']);
  assert.deepEqual(b.calls, []);
});

test('publishes normalized messages with source connection identity', async () => {
  const received = [];
  const runtime = createPlatformRuntime({ onMessage: message => received.push(message) });
  runtime.register({ id: 'youtube:creator', platform: 'youtube', adapter: adapter(), capabilities: { chatRead: true } });
  await runtime.connect('youtube:creator');
  const message = runtime.publish('youtube:creator', { username: 'viewer', text: 'hello', channel: 'creator', roles: { moderator: true } });
  assert.equal(message.connectionId, 'youtube:creator');
  assert.deepEqual(message.roles, { moderator: true, broadcaster: false, owner: false, subscriber: false, vip: false });
  assert.equal(message.canReply, false);
  assert.equal(received.length, 1);
  assert.equal(runtime.publish('missing', { username: 'x', text: 'y' }), null);
});

test('rejects invalid messages and duplicate or unsafe connection ids', () => {
  assert.equal(normalizeMessage('unknown', 'bad', { username: 'x', text: 'y' }), null);
  const runtime = createPlatformRuntime();
  assert.equal(runtime.register({ id: '../unsafe', platform: 'twitch', adapter: adapter() }).ok, false);
  runtime.register({ id: 'twitch:main', platform: 'twitch', adapter: adapter() });
  assert.equal(runtime.register({ id: 'twitch:main', platform: 'twitch', adapter: adapter() }).ok, false);
});


test('blocks sends and reconnects while disconnect is still in progress', async () => {
  const runtime = createPlatformRuntime();
  let finishDisconnect;
  let connects = 0;
  let disconnects = 0;
  const slow = {
    connect: async () => { connects += 1; return { ok: true }; },
    disconnect: () => {
      disconnects += 1;
      return new Promise(resolve => { finishDisconnect = resolve; });
    },
    send: async () => ({ ok: true })
  };
  runtime.register({ id: 'kick:disconnecting', platform: 'kick', adapter: slow, capabilities: { chatRead: true, chatWrite: true } });
  await runtime.connect('kick:disconnecting');
  const disconnecting = runtime.disconnect('kick:disconnecting');
  await Promise.resolve();
  assert.equal(runtime.snapshot()[0].status, 'disconnecting');
  assert.equal((await runtime.send('kick:disconnecting', 'too soon')).ok, false);
  assert.equal((await runtime.connect('kick:disconnecting')).ok, false);
  assert.equal(runtime.disconnect('kick:disconnecting'), disconnecting);
  assert.equal(disconnects, 1);
  finishDisconnect();
  assert.equal((await disconnecting).ok, true);
  assert.equal(runtime.snapshot()[0].status, 'disconnected');
  assert.equal((await runtime.connect('kick:disconnecting')).ok, true);
  assert.equal(connects, 2);
});


test('waits for accepted sends to finish before disconnecting the adapter', async () => {
  const runtime = createPlatformRuntime();
  let finishSend;
  let disconnectFinished = false;
  const calls = [];
  const slow = {
    connect: async () => ({ ok: true }),
    disconnect: async () => { calls.push('disconnect'); disconnectFinished = true; },
    send: () => {
      calls.push('send');
      return new Promise(resolve => { finishSend = resolve; });
    }
  };
  runtime.register({ id: 'kick:send-drain', platform: 'kick', adapter: slow, capabilities: { chatRead: true, chatWrite: true } });
  await runtime.connect('kick:send-drain');
  const sending = runtime.send('kick:send-drain', 'hello');
  await Promise.resolve();
  const disconnecting = runtime.disconnect('kick:send-drain');
  await Promise.resolve();
  assert.equal(disconnectFinished, false);
  assert.equal((await runtime.send('kick:send-drain', 'late')).ok, false);
  finishSend({ ok: true });
  assert.equal((await sending).ok, true);
  assert.equal((await disconnecting).ok, true);
  assert.deepEqual(calls, ['send', 'disconnect']);
});


test('runs four platform connections independently through messages, replies, disconnect and reconnect', async () => {
  const received = [];
  const changes = [];
  const runtime = createPlatformRuntime({
    onMessage: message => received.push(message),
    onChange: state => changes.push({ id: state.id, status: state.status })
  });
  const platforms = [
    { id: 'twitch:primary', platform: 'twitch' },
    { id: 'kick:primary', platform: 'kick' },
    { id: 'youtube:creator', platform: 'youtube' },
    { id: 'goodgame:primary', platform: 'goodgame' }
  ];
  const adapters = new Map();

  for (const item of platforms) {
    const instance = adapter();
    adapters.set(item.id, instance);
    assert.equal(runtime.register({
      ...item,
      adapter: instance,
      capabilities: { chatRead: true, chatWrite: item.platform !== 'goodgame' }
    }).ok, true);
  }

  const connected = await Promise.all(platforms.map(item => runtime.connect(item.id, { channel: item.id })));
  assert.equal(connected.every(result => result.ok), true);
  assert.equal(runtime.snapshot().filter(state => state.connected).length, 4);

  for (const item of platforms) {
    const message = runtime.publish(item.id, {
      username: 'sameviewer',
      text: 'hello from ' + item.platform,
      channel: item.id
    });
    assert.equal(message.platform, item.platform);
    assert.equal(message.connectionId, item.id);
    assert.equal(message.canReply, item.platform !== 'goodgame');
    const sent = await runtime.send(item.id, 'reply to ' + item.platform);
    assert.equal(sent.ok, item.platform !== 'goodgame');
  }

  assert.equal(received.length, 4);
  assert.deepEqual(received.map(message => message.connectionId), platforms.map(item => item.id));
  for (const item of platforms) {
    const expected = item.platform === 'goodgame' ? [] : [['send', 'reply to ' + item.platform]];
    assert.deepEqual(adapters.get(item.id).calls.filter(call => call[0] === 'send'), expected);
  }

  assert.equal((await runtime.disconnect('kick:primary')).ok, true);
  const afterDisconnect = runtime.snapshot();
  assert.equal(afterDisconnect.find(state => state.id === 'kick:primary').status, 'disconnected');
  for (const id of ['twitch:primary', 'youtube:creator', 'goodgame:primary']) {
    assert.equal(afterDisconnect.find(state => state.id === id).connected, true);
    assert.equal((await runtime.send(id, 'still online')).ok, id !== 'goodgame:primary');
  }
  assert.equal((await runtime.send('kick:primary', 'must not send')).ok, false);
  assert.equal(runtime.publish('kick:primary', { username: 'viewer', text: 'offline' }), null);

  assert.equal((await runtime.connect('kick:primary', { channel: 'kick:reconnected' })).ok, true);
  assert.equal(runtime.snapshot().filter(state => state.connected).length, 4);
  assert.equal((await runtime.send('kick:primary', 'kick is back')).ok, true);
  assert.deepEqual(adapters.get('kick:primary').calls.filter(call => call[0] === 'connect'), [
    ['connect', { channel: 'kick:primary' }],
    ['connect', { channel: 'kick:reconnected' }]
  ]);
  assert.ok(changes.some(change => change.id === 'kick:primary' && change.status === 'disconnecting'));
  assert.equal(runtime.snapshot().every(state => state.connected), true);

  await runtime.shutdown();
  assert.equal(runtime.snapshot().every(state => !state.connected), true);
});


test('disconnect still tears down the adapter when an accepted send fails', async () => {
  const runtime = createPlatformRuntime();
  let rejectSend;
  const calls = [];
  const slow = {
    connect: async () => ({ ok: true }),
    disconnect: async () => { calls.push('disconnect'); },
    send: () => {
      calls.push('send');
      return new Promise((resolve, reject) => { rejectSend = reject; });
    }
  };
  runtime.register({ id: 'kick:send-failure', platform: 'kick', adapter: slow, capabilities: { chatRead: true, chatWrite: true } });
  await runtime.connect('kick:send-failure');
  const sending = runtime.send('kick:send-failure', 'hello');
  await Promise.resolve();
  const disconnecting = runtime.disconnect('kick:send-failure');
  await Promise.resolve();
  assert.deepEqual(calls, ['send']);
  rejectSend(new Error('network failure'));
  assert.equal((await sending).ok, false);
  assert.equal((await disconnecting).ok, true);
  assert.deepEqual(calls, ['send', 'disconnect']);
  assert.equal(runtime.snapshot()[0].status, 'disconnected');
});


test('recovers a connection after adapter disconnect fails', async () => {
  const runtime = createPlatformRuntime();
  let disconnectAttempts = 0;
  let connectAttempts = 0;
  const flaky = {
    connect: async () => { connectAttempts += 1; return { ok: true }; },
    disconnect: async () => {
      disconnectAttempts += 1;
      if (disconnectAttempts === 1) throw new Error('temporary teardown failure');
    },
    send: async () => ({ ok: true })
  };
  runtime.register({ id: 'twitch:recover', platform: 'twitch', adapter: flaky, capabilities: { chatRead: true, chatWrite: true } });
  assert.equal((await runtime.connect('twitch:recover')).ok, true);
  assert.equal((await runtime.disconnect('twitch:recover')).ok, false);
  assert.equal(runtime.snapshot()[0].status, 'error');
  assert.equal((await runtime.connect('twitch:recover')).ok, true);
  assert.equal(connectAttempts, 2);
  assert.equal((await runtime.send('twitch:recover', 'back online')).ok, true);
  assert.equal((await runtime.disconnect('twitch:recover')).ok, true);
  assert.equal(disconnectAttempts, 2);
  assert.equal(runtime.snapshot()[0].status, 'disconnected');
});


test('recovers a connection after adapter connect throws', async () => {
  const runtime = createPlatformRuntime();
  let connectAttempts = 0;
  let disconnectAttempts = 0;
  const flaky = {
    connect: async () => {
      connectAttempts += 1;
      if (connectAttempts === 1) throw new Error('temporary connection failure');
      return { ok: true, channel: 'recovered-channel' };
    },
    disconnect: async () => { disconnectAttempts += 1; },
    send: async () => ({ ok: true })
  };
  runtime.register({ id: 'twitch:connect-retry', platform: 'twitch', adapter: flaky, capabilities: { chatRead: true, chatWrite: true } });

  assert.equal((await runtime.connect('twitch:connect-retry')).ok, false);
  assert.equal(runtime.snapshot()[0].status, 'error');
  assert.equal((await runtime.send('twitch:connect-retry', 'must stay offline')).ok, false);

  const recovered = await runtime.connect('twitch:connect-retry');
  assert.equal(recovered.ok, true);
  assert.equal(runtime.snapshot()[0].status, 'connected');
  assert.equal(runtime.snapshot()[0].channel, 'recovered-channel');
  assert.equal(connectAttempts, 2);
  assert.equal((await runtime.send('twitch:connect-retry', 'back online')).ok, true);
  assert.equal((await runtime.disconnect('twitch:connect-retry')).ok, true);
  assert.equal(disconnectAttempts, 1);
  assert.equal(runtime.snapshot()[0].status, 'disconnected');
});


test('shutdown waits for an in-flight disconnect without duplicating adapter teardown', async () => {
  const runtime = createPlatformRuntime();
  let finishDisconnect;
  let disconnectAttempts = 0;
  const slow = {
    connect: async () => ({ ok: true }),
    disconnect: () => {
      disconnectAttempts += 1;
      return new Promise(resolve => { finishDisconnect = resolve; });
    },
    send: async () => ({ ok: true })
  };
  runtime.register({ id: 'kick:shutdown-disconnect', platform: 'kick', adapter: slow });
  assert.equal((await runtime.connect('kick:shutdown-disconnect')).ok, true);

  const disconnecting = runtime.disconnect('kick:shutdown-disconnect');
  await Promise.resolve();
  let shutdownFinished = false;
  const shuttingDown = runtime.shutdown().then(() => { shutdownFinished = true; });
  await Promise.resolve();

  assert.equal(shutdownFinished, false);
  assert.equal(disconnectAttempts, 1);
  finishDisconnect();

  assert.equal((await disconnecting).ok, true);
  await shuttingDown;
  assert.equal(shutdownFinished, true);
  assert.equal(disconnectAttempts, 1);
  assert.equal(runtime.snapshot()[0].status, 'disconnected');
});


test('shutdown is idempotent across repeated calls', async () => {
  const runtime = createPlatformRuntime();
  let disconnectAttempts = 0;
  const instance = {
    connect: async () => ({ ok: true }),
    disconnect: async () => { disconnectAttempts += 1; },
    send: async () => ({ ok: true })
  };
  runtime.register({ id: 'twitch:shutdown-twice', platform: 'twitch', adapter: instance });
  assert.equal((await runtime.connect('twitch:shutdown-twice')).ok, true);

  await runtime.shutdown();
  await runtime.shutdown();

  assert.equal(disconnectAttempts, 1);
  assert.equal(runtime.snapshot()[0].status, 'disconnected');
});


test('retries connection after adapter returns a recoverable failure result', async () => {
  const runtime = createPlatformRuntime();
  let connectAttempts = 0;
  let disconnectAttempts = 0;
  const flaky = {
    connect: async () => {
      connectAttempts += 1;
      if (connectAttempts === 1) return { ok: false, message: 'authorization pending' };
      return { ok: true, channel: 'authorized-channel' };
    },
    disconnect: async () => { disconnectAttempts += 1; },
    send: async () => ({ ok: true })
  };
  runtime.register({ id: 'youtube:recover-result', platform: 'youtube', adapter: flaky, capabilities: { chatRead: true, chatWrite: true } });

  const rejected = await runtime.connect('youtube:recover-result');
  assert.equal(rejected.ok, false);
  assert.equal(rejected.message, 'authorization pending');
  assert.equal(runtime.snapshot()[0].status, 'disconnected');
  assert.equal((await runtime.send('youtube:recover-result', 'must stay offline')).ok, false);

  const recovered = await runtime.connect('youtube:recover-result');
  assert.equal(recovered.ok, true);
  assert.equal(runtime.snapshot()[0].status, 'connected');
  assert.equal(runtime.snapshot()[0].channel, 'authorized-channel');
  assert.equal(connectAttempts, 2);
  assert.equal((await runtime.send('youtube:recover-result', 'back online')).ok, true);
  assert.equal((await runtime.disconnect('youtube:recover-result')).ok, true);
  assert.equal(disconnectAttempts, 1);
});


test('disconnect after shutdown does not invoke adapter teardown again', async () => {
  const runtime = createPlatformRuntime();
  let disconnectAttempts = 0;
  const instance = {
    connect: async () => ({ ok: true }),
    disconnect: async () => { disconnectAttempts += 1; },
    send: async () => ({ ok: true })
  };
  runtime.register({ id: 'twitch:shutdown-disconnect-again', platform: 'twitch', adapter: instance });
  assert.equal((await runtime.connect('twitch:shutdown-disconnect-again')).ok, true);

  await runtime.shutdown();
  const result = await runtime.disconnect('twitch:shutdown-disconnect-again');

  assert.equal(result.ok, true);
  assert.equal(disconnectAttempts, 1);
  assert.equal(runtime.snapshot()[0].status, 'disconnected');
});


test('preserves safe Twitch native emote and badge metadata through runtime normalization', () => {
  const message = normalizeMessage('twitch', 'twitch:primary', {
    username: 'viewer',
    text: 'Kappa hello',
    twitchEmotes: [
      { id: '25', start: 0, end: 4 },
      { id: '1902', start: 6, end: 10 },
      { id: 'bad-id', start: 0, end: 4 },
      { id: '26', start: -1, end: 2 },
      { id: '27', start: 0, end: 99 }
    ],
    twitchBadges: [
      { name: 'moderator', version: '1' },
      { name: 'subscriber', version: '12' },
      { name: '../unsafe', version: '1' }
    ],
    roles: { moderator: true, vip: true }
  });
  assert.deepEqual(message.twitchEmotes, [
    { id: '25', start: 0, end: 4 },
    { id: '1902', start: 6, end: 10 }
  ]);
  assert.deepEqual(message.twitchBadges, [
    { name: 'moderator', version: '1' },
    { name: 'subscriber', version: '12' }
  ]);
  assert.equal(message.roles.moderator, true);
  assert.equal(message.roles.vip, true);
});

test('does not add Twitch-only metadata to other platform messages', () => {
  const message = normalizeMessage('goodgame', 'goodgame:primary', {
    username: 'viewer',
    text: 'hello',
    twitchEmotes: [{ id: '25', start: 0, end: 4 }],
    twitchBadges: [{ name: 'moderator', version: '1' }]
  });
  assert.equal(Object.hasOwn(message, 'twitchEmotes'), false);
  assert.equal(Object.hasOwn(message, 'twitchBadges'), false);
});
