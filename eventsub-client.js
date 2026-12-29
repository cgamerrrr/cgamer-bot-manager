'use strict';

const WebSocket = require('ws');
const ENDPOINT = 'wss://eventsub.wss.twitch.tv/ws?keepalive_timeout_seconds=30';
// Leave room for network and event-loop scheduling jitter at the keepalive boundary.
const KEEPALIVE_GRACE_MS = 5000;
const SUBSCRIPTIONS = [
  { type: 'channel.subscribe', version: '1', scope: 'channel:read:subscriptions' },
  { type: 'channel.subscription.message', version: '1', scope: 'channel:read:subscriptions' },
  { type: 'channel.subscription.gift', version: '1', scope: 'channel:read:subscriptions' },
  { type: 'channel.cheer', version: '1', scope: 'bits:read' },
  { type: 'channel.raid', version: '1', scope: null },
  { type: 'channel.follow', version: '2', scope: 'moderator:read:followers' },
  { type: 'channel.channel_points_custom_reward_redemption.add', version: '1', scope: 'channel:read:redemptions' }
];

function clean(value, max = 100) {
  return String(value ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
}
async function messageText(data) {
  if (typeof data === 'string') return data;
  if (data && typeof data.text === 'function') return data.text();
  if (data instanceof ArrayBuffer) return new TextDecoder().decode(data);
  if (ArrayBuffer.isView(data)) return new TextDecoder().decode(data);
  if (typeof Buffer !== 'undefined' && Buffer.isBuffer(data)) return data.toString('utf8');
  return String(data ?? '');
}

function count(value, max = 1000000) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 && n <= max ? n : 0;
}
function mapNotification(type, data = {}) {
  const channelLogin = type === 'channel.raid'
    ? (data.to_broadcaster_user_login || data.broadcaster_user_login)
    : data.broadcaster_user_login;
  const base = { channel: clean(channelLogin, 25).toLowerCase() };
  if (!base.channel) return null;
  switch (type) {
    case 'channel.follow':
      return { type: 'twitch.follow', payload: { ...base, username: clean(data.user_login, 50).toLowerCase(), followedAt: clean(data.followed_at, 40) } };
    case 'channel.channel_points_custom_reward_redemption.add':
      return { type: 'twitch.channel-points-redemption', payload: { ...base, username: clean(data.user_login, 50).toLowerCase(), redemptionId: clean(data.id, 128), rewardId: clean(data.reward?.id, 128), rewardTitle: clean(data.reward?.title, 100), rewardCost: count(data.reward?.cost, 10000000), userInput: clean(data.user_input, 200), redeemedAt: clean(data.redeemed_at, 40) } };
    case 'channel.subscribe':
      return { type: 'twitch.subscription', payload: { ...base, username: clean(data.user_login, 50).toLowerCase(), tier: clean(data.tier, 20), months: 0, message: '' } };
    case 'channel.subscription.message':
      return { type: 'twitch.resubscription', payload: { ...base, username: clean(data.user_login, 50).toLowerCase(), tier: clean(data.tier, 20), months: count(data.cumulative_months, 1200), message: clean(data.message?.text, 200) } };
    case 'channel.subscription.gift': {
      const total = count(data.total, 1000);
      if (data.is_anonymous || total > 1) return { type: 'twitch.subscription.gift-bomb', payload: { ...base, username: data.is_anonymous ? 'anonymous' : clean(data.user_login, 50).toLowerCase(), count: total || 1, tier: clean(data.tier, 20) } };
      return { type: 'twitch.subscription.gift', payload: { ...base, username: clean(data.user_login, 50).toLowerCase(), recipient: clean(data.recipient_user_login, 50).toLowerCase(), tier: clean(data.tier, 20), months: 0 } };
    }
    case 'channel.cheer':
      return { type: 'twitch.cheer', payload: { ...base, username: clean(data.user_login, 50).toLowerCase(), bits: count(data.bits, 100000000), message: clean(data.message, 200) } };
    case 'channel.raid':
      return { type: 'twitch.raid', payload: { channel: clean(data.to_broadcaster_user_login || data.from_broadcaster_user_login, 25).toLowerCase(), username: clean(data.from_broadcaster_user_login, 50).toLowerCase(), viewers: count(data.viewers) } };
    default: return null;
  }
}

function createEventSubClient({
  axios, token, clientId, broadcasterId, WebSocketImpl = WebSocket,
  onEvent = () => {}, onStatus = () => {}, onError = () => {},
  reconnectDelay = 3000, maxReconnectDelay = 30000, now = Date.now,
  setTimeoutFn = setTimeout, clearTimeoutFn = clearTimeout
} = {}) {
  if (!axios || typeof axios.post !== 'function') throw new TypeError('An axios-compatible client is required.');
  if (!token || !clientId || !broadcasterId) throw new TypeError('Token, Client ID and broadcaster ID are required.');
  let socket = null, stopped = true, retryTimer = null, keepaliveTimer = null, retry = 0, keepaliveSeconds = 10;
  const seen = new Map();
  const headers = { 'Client-Id': clientId, Authorization: 'Bearer ' + String(token).replace(/^oauth:/i, ''), 'Content-Type': 'application/json' };

  function clearTimers() {
    clearTimeoutFn(retryTimer); retryTimer = null;
    clearTimeoutFn(keepaliveTimer); keepaliveTimer = null;
  }
  function scheduleReconnect() {
    if (stopped || retryTimer) return;
    const delay = Math.min(maxReconnectDelay, reconnectDelay * (2 ** Math.min(retry++, 5)));
    onStatus('reconnecting');
    retryTimer = setTimeoutFn(() => { retryTimer = null; open(ENDPOINT, false); }, delay);
    retryTimer.unref?.();
  }
  function armKeepalive(seconds, owner) {
    clearTimeoutFn(keepaliveTimer);
    keepaliveTimer = setTimeoutFn(() => {
      // A reconnect URL creates the replacement socket before Twitch sends
      // its session_welcome. The previous session's timer may expire during
      // that handshake; it must not report a failure or interfere with the
      // replacement session.
      if (!owner || socket !== owner || stopped) return;
      onError(new Error('EventSub keepalive timeout'));
      try { owner.close(); } catch {}
    }, Math.max(10, Number(seconds) || 10) * 1000 + KEEPALIVE_GRACE_MS);
    keepaliveTimer.unref?.();
  }
  async function subscribe(sessionId) {
    // Twitch's default welcome window is only 10 seconds. Create all
    // subscriptions concurrently so slow sequential HTTP requests cannot
    // outlive the WebSocket session before the remaining subscriptions arrive.
    const results = await Promise.all(SUBSCRIPTIONS.map(async item => {
      if (stopped) return false;
      const body = { type: item.type, version: item.version, condition: item.type === 'channel.raid' ? { to_broadcaster_user_id: String(broadcasterId) } : item.type === 'channel.follow' ? { broadcaster_user_id: String(broadcasterId), moderator_user_id: String(broadcasterId) } : { broadcaster_user_id: String(broadcasterId) }, transport: { method: 'websocket', session_id: sessionId } };
      const startedAt = now();
      try {
        await axios.post('https://api.twitch.tv/helix/eventsub/subscriptions', body, { headers, timeout: 15000, maxRedirects: 0 });
        onStatus('subscription-ok:' + item.type + ':' + Math.max(0, now() - startedAt));
        return true;
      } catch (error) {
        if (Number(error.response?.status) === 409) {
          onStatus('subscription-ok:' + item.type + ':409');
          return true;
        }
        const status = error.response?.status || 'network';
        const code = clean(error.code || '', 40);
        const elapsed = Math.max(0, now() - startedAt);
        const detail = clean(error.response?.data?.message || error.response?.data?.error || error.message, 140);
        onError(new Error('EventSub subscription failed: ' + item.type + ' (' + status + (code ? '/' + code : '') + ', ' + elapsed + 'ms)' + (detail ? ': ' + detail : '')));
        return false;
      }
    }));
    if (stopped) return;
    if (results.every(Boolean)) onStatus('ready');
    else onStatus('subscription-error');
  }
  function open(url, reconnecting, previous = null) {
    if (stopped) return;
    if (typeof WebSocketImpl !== 'function') {
      onError(new Error('WebSocket is unavailable in this runtime.'));
      onStatus('unavailable');
      return;
    }
    let current;
    try { current = new WebSocketImpl(url, { handshakeTimeout: 15000 }); }
    catch (error) { onError(error); scheduleReconnect(); return; }
    socket = current;
    current.addEventListener('open', () => onStatus('connecting'));
    current.addEventListener('message', async event => {
      let message;
      try {
        const raw = await messageText(event.data);
        if (socket !== current || stopped) return;
        message = JSON.parse(raw);
      } catch (error) {
        if (socket === current && !stopped) onError(new Error('EventSub received an unreadable WebSocket message: ' + clean(error?.message || error, 160)));
        return;
      }
      const metadata = message.metadata || {}, payload = message.payload || {};
      if (socket !== current || stopped) return;
      switch (metadata.message_type) {
        case 'session_welcome': {
          if (socket !== current) break;
          onStatus('welcome:' + clean(payload.session?.id, 80));
          clearTimeoutFn(retryTimer); retryTimer = null; retry = 0;
          const sessionId = payload.session?.id;
          keepaliveSeconds = Math.max(10, Number(payload.session?.keepalive_timeout_seconds) || 10);
          armKeepalive(keepaliveSeconds, current);
          onStatus('connected');
          if (previous && previous !== current) { try { previous.close(1000, 'Session migrated'); } catch {} }
          if (!reconnecting && sessionId) await subscribe(sessionId);
          else if (reconnecting) onStatus('ready');
          break;
        }
        case 'session_keepalive':
          if (socket === current) {
            armKeepalive(keepaliveSeconds, current);
            onStatus('keepalive');
          }
          break;
        case 'session_reconnect':
          if (socket === current && payload.session?.reconnect_url) {
            onStatus('server-reconnect');
            open(payload.session.reconnect_url, true, current);
          }
          break;
        case 'notification': {
          if (socket === current) armKeepalive(keepaliveSeconds, current);
          const id = clean(metadata.message_id, 128);
          if (id && seen.has(id)) return;
          if (id) {
            seen.set(id, now());
            for (const [key, time] of seen) if (now() - time > 600000) seen.delete(key);
            while (seen.size > 2000) seen.delete(seen.keys().next().value);
          }
          const event = mapNotification(metadata.subscription_type, payload.event);
          if (event) { try { onEvent(event); } catch (error) { onError(error); } }
          break;
        }
        case 'revocation':
          onStatus('revoked');
          onError(new Error('Twitch revoked an EventSub subscription.'));
          break;
        default: break;
      }
    });
    current.addEventListener('error', event => {
      const detail = event?.error?.message || event?.message || 'network error or non-101 response';
      onError(new Error('EventSub WebSocket connection error: ' + clean(detail, 180) + '.'));
    });
    // The ws client exposes the HTTP response when Twitch rejects the upgrade.
    // This distinguishes authorization/network policy responses from DNS/TLS failures.
    if (typeof current.on === 'function') {
      current.on('unexpected-response', (_request, response) => {
        const status = Number(response?.statusCode) || 0;
        const reason = clean(response?.statusMessage || '', 100);
        onError(new Error('EventSub WebSocket handshake rejected' + (status ? ' (HTTP ' + status + (reason ? ' ' + reason : '') + ')' : '') + '.'));
        try { response?.resume?.(); } catch {}
      });
    }
    current.addEventListener('close', event => {
      onStatus('socket-closed:' + Number(event?.code || 0) + ':' + clean(event?.reason || '', 100));
      if (socket === current) { socket = null; clearTimeoutFn(keepaliveTimer); keepaliveTimer = null; }
      if (!stopped && socket === null) scheduleReconnect();
    });
  }
  function start() {
    if (!stopped) return;
    stopped = false; retry = 0; onStatus('connecting'); open(ENDPOINT, false);
  }
  function stop() {
    stopped = true; clearTimers();
    const current = socket; socket = null;
    try { current?.close(1000, 'Client shutdown'); } catch {}
    onStatus('stopped');
  }
  return Object.freeze({ start, stop, get status() { return stopped ? 'stopped' : socket ? 'connected-or-connecting' : 'reconnecting'; } });
}

module.exports = { SUBSCRIPTIONS, mapNotification, createEventSubClient };
