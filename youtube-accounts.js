'use strict';

const http = require('node:http');
const crypto = require('node:crypto');
const { atomicJson, readJson, preserveCorruptFile } = require('./data-safety');

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API_URL = 'https://youtube.googleapis.com/youtube/v3';
const SCOPE = 'https://www.googleapis.com/auth/youtube.force-ssl';

function clean(value, max = 200) {
  return typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, max) : '';
}
function pkcePair() {
  const verifier = crypto.randomBytes(48).toString('base64url');
  return { verifier, challenge: crypto.createHash('sha256').update(verifier).digest('base64url') };
}
function normalizeYouTubeMessage(item) {
  const snippet = item?.snippet || {};
  const author = item?.authorDetails || {};
  const text = clean(snippet.displayMessage || snippet.textMessageDetails?.messageText, 500);
  const username = clean(author.displayName, 70);
  if (!text || !username || typeof item?.id !== 'string') return null;
  return {
    username, text, channel: clean(author.channelId, 100),
    roles: {
      moderator: author.isChatModerator === true,
      broadcaster: author.isChatOwner === true,
      owner: author.isChatOwner === true,
      subscriber: author.isChatSponsor === true
    }
  };
}

function createYouTubeAccounts({ axios, safeStorage, file, onChat = () => {}, onChange = () => {}, openExternal = () => Promise.resolve(), now = Date.now, setTimeoutFn = setTimeout, clearTimeoutFn = clearTimeout }) {
  let record = null, server = null, pending = null, pollTimer = null, chatId = '', chatStatus = 'stopped', authStatus = 'idle', authMessage = '';
  let busy = false, closed = false, writeBlocked = false, lastSend = 0, pageToken = '', pollingInterval = 3000, pollFailures = 0, chatGeneration = 0, chatStarting = false;
  const seen = new Map();

  function token(encrypted) {
    try { return safeStorage.isEncryptionAvailable() && encrypted ? safeStorage.decryptString(Buffer.from(encrypted, 'base64')) : ''; }
    catch { return ''; }
  }
  function snapshot() {
    return {
      hasToken: !!record?.accessEncrypted,
      authStatus, authMessage,
      username: clean(record?.username, 100),
      channelId: clean(record?.channelId, 100),
      chatStatus,
      liveChatId: chatId ? 'active' : ''
    };
  }
  function changed() { onChange(snapshot()); }
  function persist(next) {
    if (writeBlocked) throw new Error('YouTube account recovery copy could not be preserved.');
    atomicJson(file, next);
    record = next;
    changed();
  }
  function closeAuth() {
    if (pending?.timeout) clearTimeout(pending.timeout);
    pending = null;
    if (server) { const current = server; server = null; current.close(); current.closeAllConnections?.(); }
  }
  function failAuth(message) {
    closeAuth(); busy = false; chatStatus = 'stopped'; authStatus = 'error'; authMessage = message; changed();
    return { ok: false, message };
  }
  function load() {
    try {
      const raw = readJson(file, 65536);
      if (!raw || typeof raw !== 'object' || Array.isArray(raw) ||
          typeof raw.accessEncrypted !== 'string' || !raw.accessEncrypted || raw.accessEncrypted.length > 25000 ||
          typeof raw.refreshEncrypted !== 'string' || !raw.refreshEncrypted || raw.refreshEncrypted.length > 25000 ||
          typeof raw.clientId !== 'string' || !raw.clientId) throw new Error('Invalid YouTube account document.');
      record = { accessEncrypted: raw.accessEncrypted, refreshEncrypted: raw.refreshEncrypted, clientId: clean(raw.clientId, 300), username: clean(raw.username, 100), channelId: clean(raw.channelId, 100), expiresAt: Number(raw.expiresAt) || 0 };
      authStatus = 'connected'; authMessage = 'Аккаунт YouTube подключён.';
    } catch {
      record = null;
      if (file && require('node:fs').existsSync(file)) writeBlocked = !preserveCorruptFile(file);
    }
  }
  async function exchangeCode(code, verifier, redirectUri, clientId) {
    const body = new URLSearchParams({ code, code_verifier: verifier, client_id: clientId, grant_type: 'authorization_code', redirect_uri: redirectUri });
    const response = await axios.post(TOKEN_URL, body.toString(), { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeout: 15000, maxRedirects: 0 });
    return response.data;
  }
  async function beginAuth(input = {}) {
    if (closed || busy) return { ok: false, message: 'Дождитесь завершения операции.' };
    if (!safeStorage.isEncryptionAvailable()) return { ok: false, message: 'Защищённое хранилище Windows недоступно.' };
    const clientId = clean(input.clientId, 300);
    if (!clientId.endsWith('.apps.googleusercontent.com') || clientId.length < 30 || /\s/.test(clientId)) return { ok: false, message: 'Укажи Client ID типа Desktop app из Google Cloud Console.' };
    busy = true; authStatus = 'pending'; authMessage = 'Ожидаем подтверждения в браузере Google.'; changed();
    const pair = pkcePair(), state = crypto.randomBytes(32).toString('base64url');
    const listener = http.createServer(async (req, res) => {
      let callback;
      try { callback = new URL(req.url, 'http://127.0.0.1'); } catch { res.writeHead(400).end(); return; }
      if (req.method !== 'GET' || callback.pathname !== '/') { res.writeHead(404).end(); return; }
      if (callback.searchParams.get('state') !== state) { res.writeHead(400).end('Invalid state'); return; }
      if (callback.searchParams.has('error')) {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Авторизация YouTube отменена. Можно закрыть это окно.');
        failAuth('Авторизация Google отменена или отклонена.');
        return;
      }
      const code = callback.searchParams.get('code');
      if (!code || code.length > 4096) { res.writeHead(400).end('Missing authorization code'); failAuth('Google не вернул код авторизации.'); return; }
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }).end('YouTube подключён. Вернитесь в CGamer Bot Manager.');
      const current = pending;
      if (current?.timeout) clearTimeout(current.timeout);
      pending = null;
      if (server === listener) server = null;
      listener.close();
      try {
        const tokens = await exchangeCode(code, pair.verifier, current.redirectUri, clientId);
        if (typeof tokens.access_token !== 'string' || typeof tokens.refresh_token !== 'string') throw Error('tokens');
        const info = await axios.get(API_URL + '/channels', { params: { part: 'snippet', mine: true }, headers: { Authorization: 'Bearer ' + tokens.access_token }, timeout: 12000, maxRedirects: 0 });
        const channel = info.data?.items?.[0];
        if (!channel?.id || !channel?.snippet?.title) throw Error('channel');
        const next = {
          clientId,
          accessEncrypted: safeStorage.encryptString(tokens.access_token).toString('base64'),
          refreshEncrypted: safeStorage.encryptString(tokens.refresh_token).toString('base64'),
          expiresAt: now() + Math.max(60, Number(tokens.expires_in) || 3600) * 1000,
          username: clean(channel.snippet.title, 100),
          channelId: clean(channel.id, 100)
        };
        persist(next); busy = false; chatStatus = 'stopped'; authStatus = 'connected'; authMessage = 'Аккаунт YouTube подключён.';
        changed();
      } catch {
        busy = false; chatStatus = 'stopped'; authStatus = 'error'; authMessage = 'Не удалось проверить канал. Проверь YouTube Data API и разрешения OAuth.'; changed();
      }
    });
    server = listener;
    listener.on('error', () => { if (server === listener) failAuth('Не удалось открыть локальный порт авторизации Google.'); });
    listener.listen(0, '127.0.0.1', async () => {
      const address = listener.address();
      const redirectUri = 'http://127.0.0.1:' + address.port;
      pending = { redirectUri, timeout: setTimeout(() => failAuth('Время ожидания авторизации истекло.'), 5 * 60 * 1000) };
      pending.timeout.unref?.();
      const url = new URL(AUTH_URL);
      for (const [key, value] of Object.entries({
        client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: SCOPE,
        code_challenge: pair.challenge, code_challenge_method: 'S256', state,
        access_type: 'offline', prompt: 'consent'
      })) url.searchParams.set(key, value);
      try { await openExternal(url.toString()); }
      catch { failAuth('Не удалось открыть браузер для входа Google.'); }
    });
    return { ok: true, message: 'Открылся браузер Google. Заверши вход и вернись в приложение.' };
  }
  async function accessToken() {
    if (!record) throw Error('not-connected');
    const current = token(record.accessEncrypted);
    if (current && record.expiresAt > now() + 60000) return current;
    const refresh = token(record.refreshEncrypted);
    if (!refresh) throw Error('reauth');
    const body = new URLSearchParams({ client_id: record.clientId, refresh_token: refresh, grant_type: 'refresh_token' });
    const response = await axios.post(TOKEN_URL, body.toString(), { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeout: 12000, maxRedirects: 0 });
    const data = response.data;
    if (typeof data?.access_token !== 'string') throw Error('refresh');
    const next = { ...record, accessEncrypted: safeStorage.encryptString(data.access_token).toString('base64'), expiresAt: now() + Math.max(60, Number(data.expires_in) || 3600) * 1000 };
    if (typeof data.refresh_token === 'string') next.refreshEncrypted = safeStorage.encryptString(data.refresh_token).toString('base64');
    persist(next);
    return data.access_token;
  }
  async function api(method, endpoint, params, data) {
    const access = await accessToken();
    const config = { method, url: API_URL + endpoint, params, data, headers: { Authorization: 'Bearer ' + access }, timeout: 15000, maxRedirects: 0, maxContentLength: 1024 * 1024 };
    return axios(config);
  }
  function stopChat() {
    ++chatGeneration;
    clearTimeoutFn(pollTimer); pollTimer = null; chatId = ''; pageToken = ''; pollFailures = 0; seen.clear(); chatStatus = 'stopped'; changed();
    return { ok: true, message: 'Чат YouTube остановлен.' };
  }
  async function poll(generation) {
    if (closed || generation !== chatGeneration || !chatId) return;
    const currentChatId = chatId;
    try {
      const params = { liveChatId: currentChatId, part: 'snippet,authorDetails', maxResults: 200 };
      if (pageToken) params.pageToken = pageToken;
      const response = await api('GET', '/liveChat/messages', params);
      // A request can finish after stop/reconnect. Never let an old poll mutate
      // the new chat's cursor, messages, status, or timer.
      if (closed || generation !== chatGeneration || currentChatId !== chatId) return;
      const data = response.data || {};
      pageToken = typeof data.nextPageToken === 'string' ? data.nextPageToken : pageToken;
      pollingInterval = Math.max(1000, Math.min(60000, Number(data.pollingIntervalMillis) || pollingInterval));
      pollFailures = 0;
      for (const item of Array.isArray(data.items) ? data.items : []) {
        if (generation !== chatGeneration || currentChatId !== chatId) return;
        if (typeof item.id !== 'string' || seen.has(item.id)) continue;
        seen.set(item.id, now()); while (seen.size > 3000) seen.delete(seen.keys().next().value);
        const message = normalizeYouTubeMessage(item); if (message) onChat({ platform: 'youtube', ...message });
      }
      chatStatus = 'receiving'; changed();
      pollTimer = setTimeoutFn(() => poll(generation), pollingInterval); pollTimer.unref?.();
    } catch (error) {
      if (closed || generation !== chatGeneration || currentChatId !== chatId) return;
      chatStatus = 'error'; changed();
      const retryDelay = Math.min(60000, 5000 * 2 ** Math.min(pollFailures++, 4));
      pollTimer = setTimeoutFn(() => poll(generation), retryDelay); pollTimer.unref?.();
    }
  }
  async function startChat() {
    if (closed || busy || !record) return { ok: false, message: 'Сначала подключи аккаунт YouTube.' };
    if (chatId) return { ok: true, message: 'Приём чата YouTube уже запущен.' };
    if (chatStarting) return { ok: false, message: 'Подключение Live Chat уже выполняется.' };
    chatStarting = true;
    const generation = chatGeneration;
    try {
      const response = await api('GET', '/liveBroadcasts', { part: 'id,snippet,contentDetails', broadcastStatus: 'active', mine: true });
      if (closed || generation !== chatGeneration) return { ok: false, message: 'Подключение чата отменено.' };
      const broadcast = response.data?.items?.[0];
      const liveChatId = clean(broadcast?.snippet?.liveChatId, 200);
      if (!liveChatId) return { ok: false, message: 'У аккаунта нет активной трансляции с доступным live chat.' };
      chatId = liveChatId; pageToken = ''; pollFailures = 0; chatStatus = 'waiting'; changed(); void poll(generation);
      return { ok: true, message: 'Подключён активный YouTube Live Chat.' };
    } catch (error) {
      if (generation !== chatGeneration || closed) return { ok: false, message: 'Подключение чата отменено.' };
      return { ok: false, message: error.response?.status === 403 ? 'Google отклонил доступ. Проверь YouTube Data API и OAuth-разрешения.' : 'Не удалось найти активную трансляцию YouTube.' };
    } finally {
      chatStarting = false;
    }
  }
  async function send(text) {
    const message = clean(text, 200);
    if (!chatId || !record) return { ok: false, message: 'Сначала запусти приём чата YouTube.' };
    if (!message) return { ok: false, message: 'Введите текст сообщения.' };
    if (now() - lastSend < 1500) return { ok: false, message: 'Подожди перед отправкой следующего сообщения.' };
    lastSend = now();
    try {
      await api('POST', '/liveChat/messages', { part: 'snippet' }, { snippet: { liveChatId: chatId, type: 'textMessageEvent', textMessageDetails: { messageText: message } } });
      return { ok: true, message: 'Сообщение отправлено в YouTube.' };
    } catch (error) {
      return { ok: false, message: error.response?.status === 403 ? 'YouTube отклонил отправку. Проверь разрешение и состояние чата.' : 'Не удалось отправить сообщение в YouTube.' };
    }
  }
  function logout() {
    if (busy) return { ok: false, message: 'Дождитесь завершения авторизации.' };
    stopChat();
    try { if (writeBlocked) throw new Error('YouTube account recovery copy could not be preserved.'); atomicJson(file, {}); record = null; authStatus = 'idle'; authMessage = ''; changed(); return { ok: true, message: 'Локальная авторизация YouTube удалена.' }; }
    catch { return { ok: false, message: 'Не удалось удалить локальную авторизацию.' }; }
  }
  function shutdown() { closed = true; closeAuth(); stopChat(); }
  load();
  return { snapshot, beginAuth, startChat, stopChat, send, logout, shutdown };
}

module.exports = { createYouTubeAccounts, pkcePair, normalizeYouTubeMessage, SCOPE };
