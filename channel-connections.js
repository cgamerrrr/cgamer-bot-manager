'use strict';

const { PLATFORM_CATALOG } = require('./channel-registry');

function runtimeId(channelId) {
  return 'channel:' + String(channelId || '').trim().toLowerCase();
}

function createChannelConnections({ registry, runtime, adapterFactories = {}, onChange = () => {} } = {}) {
  if (!registry || typeof registry.list !== 'function' || typeof registry.remove !== 'function' ||
      !runtime || typeof runtime.register !== 'function' || typeof runtime.connect !== 'function') {
    throw new TypeError('Channel registry and platform runtime are required.');
  }
  const managed = new Map();
  let closed = false;

  function find(id) {
    return registry.list().find(channel => channel.id === id) || null;
  }

  function stateFor(channel) {
    const id = runtimeId(channel.id);
    const connection = runtime.snapshot().find(item => item.id === id);
    const managedRecord = managed.get(channel.id);
    const adapterState = managedRecord?.getStatus?.() || null;
    const supported = typeof adapterFactories[channel.platform] === 'function';
    return {
      ...channel,
      connectionId: id,
      connectable: supported,
      status: connection ? (adapterState?.status || connection.status) : 'linked',
      statusMessage: adapterState?.lastError || '',
      connected: connection?.connected === true,
      reason: supported ? 'Канал добавлен · подключение не запущено' : 'Независимое подключение этой платформы пока не поддерживается.'
    };
  }

  function snapshot() {
    return registry.list().map(stateFor);
  }

  async function connect(channelId, config = {}) {
    if (closed) return { ok: false, message: 'Менеджер каналов завершает работу.' };
    const channel = find(channelId);
    if (!channel) return { ok: false, message: 'Канал не найден в списке.' };
    const factory = adapterFactories[channel.platform];
    if (typeof factory !== 'function') {
      return { ok: false, message: 'Независимое подключение этой платформы пока не реализовано.' };
    }
    const id = runtimeId(channel.id);
    let entry = managed.get(channel.id);
    if (entry) {
      const current = runtime.snapshot().find(item => item.id === id);
      if (current?.status === 'connected') {
        return { ok: true, message: 'Подключение уже активно.' };
      }
      if (current?.status === 'connecting' || current?.status === 'disconnecting') {
        return { ok: false, message: 'Сначала дождись завершения текущей операции подключения.' };
      }
      // Recreate an inactive adapter on the next connect. Credentials may have
      // changed since it was first registered (for example guest -> OAuth).
      if (current) {
        const disconnected = await runtime.disconnect(id);
        if (!disconnected.ok) return disconnected;
        const unregistered = await runtime.unregister(id);
        if (!unregistered.ok) return unregistered;
      }
      try { entry.cleanup?.(); } catch {}
      managed.delete(channel.id);
      entry = null;
    }
    if (!entry) {
      let created;
      try { created = factory(channel, id); }
      catch { return { ok: false, message: 'Не удалось подготовить адаптер канала.' }; }
      if (!created?.adapter) return { ok: false, message: 'Адаптер канала недоступен.' };
      const registered = runtime.register({
        id, platform: channel.platform, adapter: created.adapter,
        capabilities: created.capabilities || {}, channel: created.channel || channel.handle
      });
      if (!registered.ok) return registered;
      entry = { cleanup: created.cleanup, getStatus: created.getStatus };
      managed.set(channel.id, entry);
    }
    const result = await runtime.connect(id, config);
    try { onChange(snapshot()); } catch {}
    return result;
  }

  async function disconnect(channelId) {
    const channel = find(channelId);
    if (!channel) return { ok: false, message: 'Канал не найден в списке.' };
    const result = await runtime.disconnect(runtimeId(channel.id));
    try { onChange(snapshot()); } catch {}
    return result;
  }

  async function remove(channelId) {
    const channel = find(channelId);
    if (!channel) return { ok: false, message: 'Канал не найден в списке.' };
    const id = runtimeId(channel.id);
    if (managed.has(channel.id)) {
      const disconnected = await runtime.disconnect(id);
      if (!disconnected.ok) return disconnected;
      const unregistered = await runtime.unregister(id);
      if (!unregistered.ok) return unregistered;
      const entry = managed.get(channel.id);
      try { entry?.cleanup?.(); } catch {}
      managed.delete(channel.id);
    }
    const result = registry.remove(channelId);
    try { onChange(snapshot()); } catch {}
    return result;
  }

  async function shutdown() {
    if (closed) return;
    closed = true;
    await Promise.allSettled([...managed.keys()].map(async channelId => {
      const id = runtimeId(channelId);
      await runtime.disconnect(id);
      await runtime.unregister(id);
      const entry = managed.get(channelId);
      try { entry?.cleanup?.(); } catch {}
      managed.delete(channelId);
    }));
  }

  return Object.freeze({ connect, disconnect, remove, snapshot, shutdown });
}

module.exports = { runtimeId, createChannelConnections };
