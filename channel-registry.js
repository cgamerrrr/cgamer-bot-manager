'use strict';

const { atomicJson, readJson, preserveCorruptFile } = require('./data-safety');

const PLATFORM_CATALOG = Object.freeze({
  twitch: { name: 'Twitch', hosts: ['twitch.tv'], chatRead: true, chatWrite: true, events: true, accountAuth: 'OAuth' },
  kick: { name: 'Kick', hosts: ['kick.com'], chatRead: true, chatWrite: true, events: true, accountAuth: 'OAuth 2.1' },
  vk: { name: 'VK Видео Live', hosts: ['live.vkvideo.ru', 'vkvideo.ru'], chatRead: false, chatWrite: false, events: false, accountAuth: 'API access token (experimental)' },
  goodgame: { name: 'GoodGame', hosts: ['goodgame.ru', 'www.goodgame.ru'], chatRead: true, chatWrite: false, events: false, accountAuth: 'Public guest chat (read-only)' },
  youtube: { name: 'YouTube', hosts: ['youtube.com', 'www.youtube.com', 'm.youtube.com'], chatRead: true, chatWrite: true, events: false, accountAuth: 'Google OAuth 2.0' }
});

function clean(value, max = 180) {
  return typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, max) : '';
}

function parseChannelUrl(input) {
  const raw = clean(input, 500);
  if (!raw || raw.length > 500) return null;
  let url;
  try {
    url = new URL(/^https:\/\//i.test(raw) ? raw : 'https://' + raw);
  } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const path = url.pathname.split('/').filter(Boolean);
  let platform = '', handle = '';
  if (['twitch.tv', 'm.twitch.tv'].includes(host) && path.length >= 1) {
    platform = 'twitch'; handle = path[0].replace(/^@/, '');
  } else if (host === 'kick.com' && path.length >= 1) {
    platform = 'kick'; handle = path[0].replace(/^@/, '');
  } else if (['live.vkvideo.ru', 'vkvideo.ru'].includes(host)) {
    platform = 'vk';
    handle = host === 'live.vkvideo.ru' ? (path[0] || '') : (path[0]?.startsWith('@') ? path[0].slice(1) : '');
  } else if (['goodgame.ru', 'www.goodgame.ru'].includes(host)) {
    // GoodGame creator pages use both /channel/<name> and the short /<name> form.
    const reserved = new Set(['chat', 'api', 'login', 'logout', 'register', 'settings', 'search', 'about']);
    if (path[0] === 'user' && path[1] && /^[1-9]\d{0,11}$/.test(path[1])) {
      // A GoodGame profile ID is not a chat ID; keep it explicit for API resolution.
      platform = 'goodgame'; handle = 'user:' + path[1];
    } else if (path[0] === 'channel' && path[1]) {
      platform = 'goodgame'; handle = path[1];
    } else if (path.length === 1 && !reserved.has(path[0].toLowerCase())) {
      platform = 'goodgame'; handle = path[0];
    }
  } else if (['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(host)) {
    platform = 'youtube';
    if (path[0]?.startsWith('@')) handle = path[0].slice(1);
    else if (['channel', 'c', 'user'].includes(path[0]) && path[1]) handle = path[0] + '/' + path[1];
  }
  const validHandle = platform === 'goodgame' && /^user:[1-9]\d{0,11}$/.test(handle)
    ? true
    : /^[\p{L}\p{N}._@/-]{1,120}$/u.test(handle);
  if (!platform || !PLATFORM_CATALOG[platform] || !validHandle) return null;
  url.search = ''; url.hash = '';
  return { platform, handle, url: url.toString().replace(/\/$/, '') };
}

function createChannelRegistry({ file, now = () => new Date().toISOString() }) {
  let records = [];
  let writeBlocked = false;
  function load() {
    try {
      if (!require('node:fs').existsSync(file)) return;
      const raw = readJson(file, 256 * 1024);
      if (!Array.isArray(raw) || raw.length > 100 ||
          raw.some(x => !x || typeof x.id !== 'string' || !PLATFORM_CATALOG[x.platform] || typeof x.url !== 'string')) {
        throw new Error('Некорректный список каналов.');
      }
      records = raw.slice(-100);
    } catch {
      records = [];
      if (require('node:fs').existsSync(file) && !preserveCorruptFile(file)) writeBlocked = true;
    }
  }
  function list() {
    return records.map(({ id, platform, handle, url, createdAt }) => ({
      id, platform, platformName: PLATFORM_CATALOG[platform].name, handle, url,
      createdAt, status: 'linked', authenticated: false,
      capabilities: { chatRead: PLATFORM_CATALOG[platform].chatRead, chatWrite: PLATFORM_CATALOG[platform].chatWrite, events: PLATFORM_CATALOG[platform].events }
    }));
  }
  function add(input) {
    if (writeBlocked) return { ok: false, message: 'Сохранение заблокировано: повреждённый список каналов не удалось сохранить в резервную копию.' };
    const parsed = parseChannelUrl(input?.url);
    if (!parsed) return { ok: false, message: 'Ссылка не распознана. Используй HTTPS-ссылку на страницу канала поддерживаемой платформы.' };
    const existing = records.find(x => x.platform === parsed.platform && x.handle.toLowerCase() === parsed.handle.toLowerCase());
    if (existing) return { ok: true, duplicate: true, channel: list().find(x => x.id === existing.id), message: 'Этот канал уже добавлен.' };
    if (records.length >= 100) return { ok: false, message: 'Достигнут лимит в 100 добавленных каналов.' };
    const id = parsed.platform + ':' + parsed.handle.toLowerCase();
    const record = { id, platform: parsed.platform, handle: parsed.handle, url: parsed.url, createdAt: now() };
    try { atomicJson(file, [...records, record]); records = [...records, record]; }
    catch { return { ok: false, message: 'Не удалось сохранить список каналов.' }; }
    return { ok: true, channel: list().find(x => x.id === id), message: PLATFORM_CATALOG[parsed.platform].name + ': канал добавлен. Это привязка ссылки, не авторизация аккаунта.' };
  }
  function remove(id) {
    if (writeBlocked) return { ok: false, message: 'Сохранение заблокировано: повреждённый список каналов не удалось сохранить в резервную копию.' };
    const key = clean(id, 180);
    if (!records.some(x => x.id === key)) return { ok: false, message: 'Канал не найден.' };
    const next = records.filter(x => x.id !== key);
    try { atomicJson(file, next); records = next; return { ok: true, message: 'Канал удалён из списка.' }; }
    catch { return { ok: false, message: 'Не удалось сохранить список каналов.' }; }
  }
  function move(id, direction) {
    if (writeBlocked) return { ok: false, message: 'Сохранение заблокировано: повреждённый список каналов не удалось сохранить в резервную копию.' };
    const key = clean(id, 180), index = records.findIndex(x => x.id === key);
    if (index < 0) return { ok: false, message: 'Канал не найден.' };
    if (!['up', 'down'].includes(direction)) return { ok: false, message: 'Неизвестное направление перемещения.' };
    const target = index + (direction === 'up' ? -1 : 1);
    if (target < 0 || target >= records.length) return { ok: true, unchanged: true, message: 'Канал уже находится на этом месте.' };
    const next = [...records]; [next[index], next[target]] = [next[target], next[index]];
    try { atomicJson(file, next); records = next; return { ok: true, message: 'Порядок каналов сохранён.' }; }
    catch { return { ok: false, message: 'Не удалось сохранить порядок каналов.' }; }
  }
  load();
  return { list, add, remove, move };
}

module.exports = { PLATFORM_CATALOG, parseChannelUrl, createChannelRegistry };
