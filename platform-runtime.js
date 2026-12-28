'use strict';

const PLATFORMS = Object.freeze(['twitch', 'kick', 'vk', 'youtube', 'goodgame']);
const MAX_CONNECTION_ID = 120;
const MAX_MESSAGE = 500;

function clean(value, max) {
  return typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, max) : '';
}

function normalizeConnectionId(value) {
  const id = clean(value, MAX_CONNECTION_ID);
  return /^[a-z0-9][a-z0-9:._-]{0,119}$/i.test(id) ? id : '';
}

function normalizeMessage(platform, connectionId, input) {
  if (!PLATFORMS.includes(platform) || !normalizeConnectionId(connectionId) || !input || typeof input !== 'object') return null;
  const username = clean(input.username, 70);
  const text = clean(input.text, MAX_MESSAGE);
  if (!username || !text) return null;
  const parsed = Date.parse(input.time);
  return {
    platform,
    connectionId,
    username,
    text,
    channel: clean(input.channel, 100),
    time: Number.isFinite(parsed) ? new Date(parsed).toISOString() : new Date().toISOString(),
    messageId: clean(input.messageId, 160) || null,
    type: clean(input.type, 40) || 'chat.message',
    roles: {
      moderator: input.roles?.moderator === true,
      broadcaster: input.roles?.broadcaster === true,
      owner: input.roles?.owner === true,
      subscriber: input.roles?.subscriber === true,
      vip: input.roles?.vip === true
    },
    ...(platform === 'twitch' ? {
      // Preserve IRC metadata through the runtime bridge so the renderer can
      // display native Twitch emotes and badge identities in the unified chat.
      twitchEmotes: Array.isArray(input.twitchEmotes)
        ? input.twitchEmotes.slice(0, 100).filter(item =>
            /^\\d{1,20}$/.test(String(item?.id || '')) &&
            Number.isInteger(item.start) && Number.isInteger(item.end) &&
            item.start >= 0 && item.end >= item.start && item.end < text.length
          ).map(item => ({ id: String(item.id), start: item.start, end: item.end }))
        : [],
      twitchBadges: Array.isArray(input.twitchBadges)
        ? input.twitchBadges.slice(0, 30).filter(item =>
            /^[a-z0-9_-]{1,32}$/i.test(String(item?.name || '')) &&
            /^[a-z0-9_-]{1,32}$/i.test(String(item?.version || ''))
          ).map(item => ({ name: String(item.name), version: String(item.version) }))
        : []
    } : {}),
  };
}

function createPlatformRuntime({ onMessage = () => {}, onChange = () => {} } = {}) {
  const connections = new Map();
  const pendingConnects = new Set();
  let closed = false;
  let shutdownPromise = null;

  function publicState(record) {
    return {
      id: record.id,
      platform: record.platform,
      status: record.status,
      connected: record.status === 'connected',
      capabilities: { ...record.capabilities },
      channel: record.channel
    };
  }

  function changed(record) {
    try { onChange(publicState(record)); } catch {}
  }

  function register({ id, platform, adapter, capabilities = {}, channel = '' }) {
    const key = normalizeConnectionId(id);
    if (closed || !key || !PLATFORMS.includes(platform) || !adapter ||
        typeof adapter.connect !== 'function' || typeof adapter.disconnect !== 'function' ||
        typeof adapter.send !== 'function' || connections.has(key)) {
      return { ok: false, message: 'Некорректное или повторное подключение адаптера.' };
    }
    const record = {
      id: key, platform, adapter, status: 'disconnected', generation: 0,
      capabilities: {
        chatRead: capabilities.chatRead === true,
        chatWrite: capabilities.chatWrite === true,
        events: capabilities.events === true
      },
      channel: clean(channel, 100), pendingConnect: null, pendingDisconnect: null, pendingSends: new Set()
    };
    connections.set(key, record);
    changed(record);
    return { ok: true, connection: publicState(record) };
  }

  async function performConnect(id, config = {}) {
    const key = normalizeConnectionId(id), record = connections.get(key);
    if (closed || !record) return { ok: false, message: 'Подключение не найдено.' };
    if (record.status === 'connected') return { ok: true, message: 'Подключение уже активно.' };
    if (record.status === 'connecting') return { ok: false, message: 'Подключение уже выполняется.' };
    if (record.status === 'disconnecting') return { ok: false, message: 'Отключение ещё выполняется.' };
    const generation = ++record.generation;
    record.status = 'connecting'; changed(record);
    try {
      const result = await record.adapter.connect(config);
      if (closed || record.generation !== generation) {
        // A disconnect/shutdown waits for this connect operation and performs
        // the single adapter teardown itself. Avoid racing two disconnects.
        if (!record.pendingDisconnect && !closed) {
          try { await record.adapter.disconnect(); } catch {}
        }
        return { ok: false, message: 'Подключение отменено.' };
      }
      if (result?.ok === false) {
        record.status = 'disconnected'; changed(record);
        return result;
      }
      record.status = 'connected';
      if (typeof result?.channel === 'string') record.channel = clean(result.channel, 100);
      changed(record);
      return { ok: true, message: result?.message || 'Платформа подключена.', connection: publicState(record) };
    } catch {
      if (record.generation === generation) { record.status = 'error'; changed(record); }
      return { ok: false, message: 'Не удалось подключить платформу.' };
    }
  }

  function connect(id, config = {}) {
    const key = normalizeConnectionId(id), record = connections.get(key);
    if (!record) return performConnect(id, config);
    // Do not overlap adapter.connect() calls on the same adapter. A previous
    // attempt may still be unwinding after disconnect; starting another one
    // could let its late cleanup tear down the newer connection.
    if (record.pendingConnect) return Promise.resolve({ ok: false, message: 'Предыдущее подключение ещё завершается.' });
    const operation = performConnect(key, config);
    record.pendingConnect = operation;
    pendingConnects.add(operation);
    operation.then(() => {
      if (record.pendingConnect === operation) record.pendingConnect = null;
      pendingConnects.delete(operation);
    }, () => {
      if (record.pendingConnect === operation) record.pendingConnect = null;
      pendingConnects.delete(operation);
    });
    return operation;
  }

  async function performDisconnect(id) {
    const record = connections.get(id);
    if (!record) return { ok: false, message: 'Подключение не найдено.' };
    ++record.generation;
    record.status = 'disconnecting'; changed(record);
    try {
      // Stop accepting new sends first. If connect is still in flight, wait
      // for its cancellation path before tearing down the adapter exactly once.
      await Promise.allSettled([...record.pendingSends]);
      if (record.pendingConnect) await Promise.allSettled([record.pendingConnect]);
      await record.adapter.disconnect();
      record.status = 'disconnected'; changed(record);
      return { ok: true, message: 'Платформа отключена.' };
    } catch {
      record.status = 'error'; changed(record);
      return { ok: false, message: 'Не удалось отключить платформу.' };
    }
  }

  function disconnect(id) {
    const key = normalizeConnectionId(id), record = connections.get(key);
    if (!record) return Promise.resolve({ ok: false, message: 'Подключение не найдено.' });
    if (record.pendingDisconnect) return record.pendingDisconnect;
    // Once shutdown has started, never initiate another adapter teardown.
    if (closed) return Promise.resolve({ ok: true, message: 'Платформа отключена.' });
    const operation = performDisconnect(key);
    record.pendingDisconnect = operation;
    operation.then(() => {
      if (record.pendingDisconnect === operation) record.pendingDisconnect = null;
    }, () => {
      if (record.pendingDisconnect === operation) record.pendingDisconnect = null;
    });
    return operation;
  }

  async function send(id, text) {
    const record = connections.get(normalizeConnectionId(id));
    const message = clean(text, MAX_MESSAGE);
    if (!record || record.status !== 'connected') return { ok: false, message: 'Сначала подключи этот канал.' };
    if (!record.capabilities.chatWrite || !message) return { ok: false, message: 'Отправка сообщений недоступна для этого подключения.' };
    const operation = Promise.resolve().then(() => record.adapter.send(message));
    record.pendingSends.add(operation);
    try { return await operation; }
    catch { return { ok: false, message: 'Не удалось отправить сообщение.' }; }
    finally { record.pendingSends.delete(operation); }
  }

  function publish(id, input) {
    const record = connections.get(normalizeConnectionId(id));
    if (!record || record.status !== 'connected' || !record.capabilities.chatRead) return null;
    const message = normalizeMessage(record.platform, record.id, input);
    if (!message) return null;
    message.canReply = record.capabilities.chatWrite;
    try { onMessage(message); } catch {}
    return message;
  }

  function snapshot() {
    return [...connections.values()].map(publicState);
  }

  async function unregister(id) {
    const key = normalizeConnectionId(id), record = connections.get(key);
    if (!record) return { ok: false, message: 'Подключение не найдено.' };
    if (record.status !== 'disconnected' || record.pendingConnect || record.pendingDisconnect || record.pendingSends.size) {
      return { ok: false, message: 'Сначала полностью отключи подключение.' };
    }
    connections.delete(key);
    return { ok: true, message: 'Подключение удалено из runtime.' };
  }

  function shutdown() {
    if (shutdownPromise) return shutdownPromise;
    closed = true;
    // Shutdown must bypass the public disconnect() closed guard: mark every
    // active adapter as disconnecting and drain accepted sends before teardown.
    // Reuse an already-running disconnect so adapter teardown remains single-flight.
    const disconnects = [...connections.values()].map(record => {
      if (record.pendingDisconnect) return record.pendingDisconnect;
      const operation = performDisconnect(record.id);
      record.pendingDisconnect = operation;
      operation.then(() => {
        if (record.pendingDisconnect === operation) record.pendingDisconnect = null;
      }, () => {
        if (record.pendingDisconnect === operation) record.pendingDisconnect = null;
      });
      return operation;
    });
    shutdownPromise = Promise.allSettled([...disconnects, ...pendingConnects]).then(() => undefined);
    return shutdownPromise;
  }

  return Object.freeze({ register, connect, disconnect, send, publish, snapshot, unregister, shutdown });
}

module.exports = { PLATFORMS, normalizeConnectionId, normalizeMessage, createPlatformRuntime };
