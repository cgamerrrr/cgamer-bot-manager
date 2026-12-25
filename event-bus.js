'use strict';

const DEFAULT_LIMIT = 500;
const MAX_LIMIT = 5000;
const EVENT_TYPE = /^[a-z][a-z0-9:._-]{0,63}$/;

function clonePayload(value) {
  if (value === undefined) return {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('Event payload must be a plain object.');
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError('Event payload must be a plain object.');
  }
  return JSON.parse(JSON.stringify(value));
}

function freezeDeep(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) freezeDeep(child);
  }
  return value;
}

function createEventBus({ maxHistory = DEFAULT_LIMIT, now = () => new Date() } = {}) {
  const limit = Number.isInteger(maxHistory) ? Math.max(1, Math.min(MAX_LIMIT, maxHistory)) : DEFAULT_LIMIT;
  if (typeof now !== 'function') throw new TypeError('Clock must be a function.');
  let nextId = 0;
  const history = [];
  const listeners = new Set();

  function publish(type, payload = {}) {
    if (typeof type !== 'string' || !EVENT_TYPE.test(type)) {
      throw new TypeError('Invalid event type.');
    }
    const event = Object.freeze({
      id: ++nextId,
      type,
      time: now().toISOString(),
      payload: freezeDeep(clonePayload(payload))
    });
    history.push(event);
    if (history.length > limit) history.splice(0, history.length - limit);
    for (const listener of [...listeners]) {
      try { listener(event); } catch { /* One subscriber must not block other consumers. */ }
    }
    return event;
  }

  function getHistory({ afterId = 0, limit: requestedLimit = limit } = {}) {
    const cursor = Number.isSafeInteger(afterId) && afterId >= 0 ? afterId : 0;
    const count = Number.isInteger(requestedLimit) ? Math.max(0, Math.min(limit, requestedLimit)) : limit;
    if (count === 0) return [];
    return history.filter(event => event.id > cursor).slice(-count);
  }

  function restore(events) {
    if (!Array.isArray(events)) throw new TypeError('Event history must be an array.');
    const restored = [];
    for (const item of events) {
      if (!item || !Number.isSafeInteger(item.id) || item.id < 1 ||
          typeof item.type !== 'string' || !EVENT_TYPE.test(item.type) ||
          typeof item.time !== 'string' || !Number.isFinite(Date.parse(item.time))) continue;
      try {
        restored.push(Object.freeze({
          id: item.id, type: item.type, time: new Date(item.time).toISOString(),
          payload: freezeDeep(clonePayload(item.payload || {}))
        }));
      } catch { /* Ignore malformed or unsafe historical records. */ }
    }
    restored.sort((a, b) => a.id - b.id);
    const unique = restored.filter((event, index) => index === 0 || event.id !== restored[index - 1].id);
    history.splice(0, history.length, ...unique.slice(-limit));
    nextId = history.reduce((max, event) => Math.max(max, event.id), 0);
    return history.length;
  }

  function subscribe(listener, { replayAfter = null } = {}) {
    if (typeof listener !== 'function') throw new TypeError('Listener must be a function.');
    listeners.add(listener);
    if (replayAfter !== null) {
      for (const event of getHistory({ afterId: replayAfter })) {
        try { listener(event); } catch { /* Keep subscription active after consumer errors. */ }
      }
    }
    return () => listeners.delete(listener);
  }

  return Object.freeze({
    publish,
    getHistory,
    restore,
    subscribe,
    get size() { return history.length; }
  });
}

module.exports = { createEventBus, EVENT_TYPE };
