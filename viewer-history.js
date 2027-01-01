'use strict';

const fs = require('node:fs');
const path = require('node:path');
const LOGIN = /^[a-z0-9_]{1,25}$/;

function login(value) {
  const name = String(value || '').trim().replace(/^#/, '').toLowerCase();
  return LOGIN.test(name) ? name : '';
}

function timestamp(value) {
  const ms = typeof value === 'number' ? value : Date.parse(value);
  return Number.isFinite(ms) && ms > 0 && ms <= Date.now() + 60000 ? new Date(ms).toISOString() : null;
}

function createViewerHistory(file) {
  let data = {};
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) data = saved;
  } catch { /* A new installation has no history yet. */ }
  let size = Object.keys(data).length, dirty = false, timer = null;
  function flush() {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!dirty) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file + '.tmp', JSON.stringify(data), 'utf8');
    fs.renameSync(file + '.tmp', file);
    dirty = false;
  }
  function changed() {
    dirty = true;
    if (!timer) {
      timer = setTimeout(() => { try { flush(); } catch { /* Retry on the next change. */ } }, 1500);
      timer.unref?.();
    }
  }
  function row(channel, username, create = false) {
    const c = login(channel), u = login(username);
    if (!c || !u) return null;
    const key = c + ':' + u;
    if (!Object.hasOwn(data, key) && create) {
      // Bound storage while retaining long-lived records for active channels.
      if (size >= 20000) { delete data[Object.keys(data)[0]]; size--; }
      data[key] = { firstMessageAt: null, followedAt: null, messages: 0 };
      size++;
    }
    return Object.hasOwn(data, key) ? data[key] : null;
  }
  return {
    recordMessage(channel, username, time = Date.now()) {
      const at = timestamp(time);
      if (!at) return;
      const item = row(channel, username, true);
      if (!item) return;
      if (!item.firstMessageAt || at < item.firstMessageAt) item.firstMessageAt = at;
      item.messages = Math.min(Number.MAX_SAFE_INTEGER, (Number(item.messages) || 0) + 1);
      changed();
    },
    recordFollow(channel, username, time) {
      const at = timestamp(time);
      if (!at) return;
      const item = row(channel, username, true);
      if (!item) return;
      if (!item.followedAt || at > item.followedAt) item.followedAt = at;
      changed();
    },
    get(channel, username) {
      const item = row(channel, username);
      return item ? { ...item } : null;
    },
    flush
  };
}

module.exports = { createViewerHistory };
