'use strict';

const fs = require('node:fs');
const { atomicJson, readJson } = require('./data-safety');

const PLATFORMS = new Set(['twitch', 'kick', 'vk', 'youtube', 'goodgame']);
const MAX_ACCOUNTS = 100;
const MAX_TOKEN = 4096;

function clean(value, max = 120) {
  return typeof value === 'string'
    ? value.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, max)
    : '';
}

function validConnectionId(value) {
  return typeof value === 'string' &&
    /^[a-z0-9][a-z0-9:_-]{0,179}$/i.test(value);
}

function validToken(value) {
  return typeof value === 'string' &&
    value.length >= 8 && value.length <= MAX_TOKEN &&
    /^[\x21-\x7e]+$/.test(value);
}

function createChannelCredentials({ file, safeStorage, onSecret = () => {} } = {}) {
  if (typeof file !== 'string' || !file || !safeStorage) {
    throw new TypeError('A credential file and Electron safeStorage are required.');
  }

  let records = Object.create(null);
  let closed = false;
  let writeBlocked = false;

  function encryptionAvailable() {
    try { return safeStorage.isEncryptionAvailable() === true; } catch { return false; }
  }

  function preserveRecoveryCopy() {
    if (!fs.existsSync(file)) return true;
    const stamp = String(Date.now());
    let target = file + '.recovery-' + stamp;
    let suffix = 0;
    while (fs.existsSync(target)) target = file + '.recovery-' + stamp + '-' + (++suffix);
    try {
      fs.copyFileSync(file, target, fs.constants.COPYFILE_EXCL);
      return true;
    } catch {
      return false;
    }
  }

  function load() {
    records = Object.create(null);
    try {
      const raw = readJson(file, 512 * 1024);
      if (!raw || raw.version !== 1 || !raw.accounts ||
          typeof raw.accounts !== 'object' || Array.isArray(raw.accounts) ||
          Object.keys(raw.accounts).length > MAX_ACCOUNTS) {
        throw new Error('Unsupported credential file format.');
      }
      const canDecrypt = encryptionAvailable();
      for (const [connectionId, row] of Object.entries(raw.accounts).slice(0, MAX_ACCOUNTS)) {
        if (!validConnectionId(connectionId) || !row || typeof row !== 'object' ||
            !PLATFORMS.has(row.platform) || typeof row.encryptedToken !== 'string' ||
            row.encryptedToken.length > 25000) {
          throw new Error('Invalid credential record.');
        }
        records[connectionId] = {
          platform: row.platform,
          username: clean(row.username, 80),
          channel: clean(row.channel, 120),
          encryptedToken: row.encryptedToken,
          updatedAt: clean(row.updatedAt, 40)
        };
        const token = decrypt(connectionId, canDecrypt);
        if (canDecrypt && !token) {
          throw new Error('Invalid encrypted credential.');
        }
        if (token) {
          try { onSecret(token); } catch {}
        }
      }
    } catch {
      records = Object.create(null);
      if (fs.existsSync(file)) writeBlocked = !preserveRecoveryCopy();
    }
  }

  function decrypt(connectionId, available) {
    const row = records[connectionId];
    if (!row || !(available === undefined ? encryptionAvailable() : available)) return '';
    try {
      const token = safeStorage.decryptString(Buffer.from(row.encryptedToken, 'base64'));
      return validToken(token) ? token : '';
    } catch {
      return '';
    }
  }

  function publicAccount(connectionId, row) {
    return {
      connectionId,
      platform: row.platform,
      username: row.username,
      channel: row.channel,
      hasToken: !!row.encryptedToken,
      updatedAt: row.updatedAt
    };
  }

  function persist(next) {
    if (writeBlocked) throw new Error('Credential recovery copy could not be preserved.');
    atomicJson(file, { version: 1, accounts: next });
    records = next;
  }

  function save(connectionId, input = {}) {
    if (closed) return { ok: false, message: 'Хранилище авторизаций закрывается.' };
    if (!validConnectionId(connectionId) || !input || !PLATFORMS.has(input.platform) ||
        !validToken(input.token)) {
      return { ok: false, message: 'Проверь платформу, ID подключения и токен.' };
    }
    if (!encryptionAvailable()) {
      return { ok: false, message: 'Защищённое хранилище Windows недоступно. Токен не сохранён.' };
    }
    if (!records[connectionId] && Object.keys(records).length >= MAX_ACCOUNTS) {
      return { ok: false, message: 'Достигнут лимит в 100 авторизаций.' };
    }
    let encryptedToken;
    try {
      encryptedToken = safeStorage.encryptString(input.token).toString('base64');
    } catch {
      return { ok: false, message: 'Не удалось зашифровать токен. Он не сохранён.' };
    }
    if (!encryptedToken || encryptedToken.length > 25000) {
      return { ok: false, message: 'Не удалось безопасно сохранить токен.' };
    }
    const next = { ...records, [connectionId]: {
      platform: input.platform,
      username: clean(input.username, 80),
      channel: clean(input.channel, 120),
      encryptedToken,
      updatedAt: new Date().toISOString()
    }};
    try {
      persist(next);
      try { onSecret(input.token); } catch {}
      return { ok: true, account: publicAccount(connectionId, next[connectionId]), message: 'Авторизация канала защищённо сохранена.' };
    } catch {
      return { ok: false, message: 'Не удалось записать защищённую авторизацию на диск.' };
    }
  }

  function getToken(connectionId) {
    if (!validConnectionId(connectionId)) return '';
    return decrypt(connectionId);
  }

  function get(connectionId) {
    if (!validConnectionId(connectionId) || !records[connectionId]) return null;
    return publicAccount(connectionId, records[connectionId]);
  }

  function list() {
    return Object.entries(records).map(([connectionId, row]) => publicAccount(connectionId, row));
  }

  function remove(connectionId) {
    if (closed) return { ok: false, message: 'Хранилище авторизаций закрывается.' };
    if (!encryptionAvailable()) {
      return { ok: false, message: 'Защищённое хранилище Windows недоступно. Авторизация не удалена.' };
    }
    if (!validConnectionId(connectionId) || !records[connectionId]) {
      return { ok: false, message: 'Авторизация канала не найдена.' };
    }
    const next = { ...records };
    delete next[connectionId];
    try {
      persist(next);
      return { ok: true, message: 'Локальная авторизация канала удалена.' };
    } catch {
      return { ok: false, message: 'Не удалось удалить авторизацию с диска.' };
    }
  }

  function shutdown() {
    closed = true;
    records = Object.create(null);
  }

  load();
  return Object.freeze({ save, getToken, get, list, remove, shutdown });
}

module.exports = { createChannelCredentials, validConnectionId, validToken, MAX_ACCOUNTS };
