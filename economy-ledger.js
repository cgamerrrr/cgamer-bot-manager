'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { preserveCorruptFile } = require('./data-safety');

const DEFAULT_MAX_ENTRIES = 5000;
const USERNAME = /^[a-z0-9_]{1,25}$/;

function hasUniqueIds(items) {
  const ids = new Set();
  for (const item of items) {
    if (ids.has(item.id)) return false;
    ids.add(item.id);
  }
  return true;
}

function emptyState() {
  return { version: 1, nextId: 1, entries: [] };
}

function normalizeState(value, maxEntries) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      value.version !== 1 || !Number.isSafeInteger(value.nextId) ||
      value.nextId < 1 || !Array.isArray(value.entries)) {
    throw new Error('Некорректный формат журнала экономики.');
  }
  const validEntries = value.entries.filter(entry =>
    entry && Number.isSafeInteger(entry.id) && entry.id > 0 &&
    typeof entry.from === 'string' && USERNAME.test(entry.from) &&
    typeof entry.to === 'string' && USERNAME.test(entry.to) &&
    Number.isSafeInteger(entry.amount) && entry.amount > 0 &&
    typeof entry.createdAt === 'string' && Number.isFinite(Date.parse(entry.createdAt))
  );
  if (validEntries.length !== value.entries.length || !hasUniqueIds(validEntries)) {
    throw new Error('Некорректная запись в журнале экономики.');
  }
  const entries = validEntries.map(entry => ({
    ...entry,
    scope: typeof entry.scope === 'string' && /^[a-z0-9:._-]{1,160}$/i.test(entry.scope) ? entry.scope : 'legacy'
  })).slice(-maxEntries);
  return { version: 1, nextId: Math.max(value.nextId, ...entries.map(entry => entry.id + 1), 1), entries };
}

function createEconomyLedger(file, { maxEntries = DEFAULT_MAX_ENTRIES, now = () => new Date() } = {}) {
  if (typeof file !== 'string' || !file) throw new TypeError('Путь к журналу обязателен.');
  const limit = Number.isInteger(maxEntries) ? Math.max(1, Math.min(50000, maxEntries)) : DEFAULT_MAX_ENTRIES;

  let readFailure = null;
  function read() {
    if (readFailure) throw readFailure;
    if (!fs.existsSync(file)) return emptyState();
    try { return normalizeState(JSON.parse(fs.readFileSync(file, 'utf8')), limit); }
    catch (error) { preserveCorruptFile(file); readFailure = error; throw error; }
  }

  function write(state) {
    const directory = path.dirname(file);
    fs.mkdirSync(directory, { recursive: true });
    const temp = file + '.' + process.pid + '.tmp';
    try {
      fs.writeFileSync(temp, JSON.stringify(state, null, 2), { encoding: 'utf8', flag: 'w' });
      fs.renameSync(temp, file);
    } catch (error) {
      try { fs.rmSync(temp, { force: true }); } catch {}
      throw error;
    }
  }

  function recordTransfer(from, to, amount, scope = 'legacy') {
    const sender = String(from || '').trim().toLowerCase();
    const recipient = String(to || '').replace(/^@/, '').trim().toLowerCase();
    if (!USERNAME.test(sender) || !USERNAME.test(recipient)) throw new TypeError('Некорректный логин.');
    if (sender === recipient) throw new Error('Нельзя переводить монеты самому себе.');
    if (!Number.isSafeInteger(amount) || amount <= 0) throw new TypeError('Сумма должна быть положительным целым числом.');
    const normalizedScope = String(scope || 'legacy');
    if (!/^[a-z0-9:._-]{1,160}$/i.test(normalizedScope)) throw new TypeError('Некорректная область экономики.');
    const state = read();
    const entry = { id: state.nextId, type: 'transfer', from: sender, to: recipient, amount, scope: normalizedScope, createdAt: now().toISOString() };
    state.nextId += 1;
    state.entries.push(entry);
    if (state.entries.length > limit) state.entries.splice(0, state.entries.length - limit);
    write(state);
    return { ...entry };
  }

  function getHistory(username, requestedLimit = 5, scope = 'legacy') {
    const user = String(username || '').trim().toLowerCase();
    if (!USERNAME.test(user)) return [];
    const count = Number.isInteger(requestedLimit) ? Math.max(1, Math.min(10, requestedLimit)) : 5;
    const normalizedScope = String(scope || 'legacy');
    return read().entries.filter(entry => (entry.scope === normalizedScope || (normalizedScope === 'twitch:twitch:primary' && entry.scope === 'legacy')) && (entry.from === user || entry.to === user))
      .slice(-count).reverse().map(entry => ({ ...entry }));
  }

  return Object.freeze({ recordTransfer, getHistory });
}

module.exports = { createEconomyLedger };
