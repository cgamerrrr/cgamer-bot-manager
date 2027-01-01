'use strict';

// Samples chat membership during live streams. Membership is only an estimate of viewing.
function createChatWatchTracker({ axios, clientId, token, broadcasterId, isConnected = () => true, onSample, intervalMs = 120000 }) {
  let timer = null, initial = null, stopped = false, busy = false;
  const headers = { 'Client-ID': clientId, Authorization: 'Bearer ' + String(token || '').replace(/^oauth:/i, '') };
  const options = { headers, timeout: 10000 };
  async function sample() {
    if (stopped || busy || !isConnected() || !token || !/^\d+$/.test(String(broadcasterId))) return;
    busy = true;
    try {
      const streams = await axios.get('https://api.twitch.tv/helix/streams', { ...options, params: { user_id: broadcasterId } });
      if (!streams.data?.data?.length || stopped || !isConnected()) return;
      const names = [], seenCursors = new Set();
      let cursor;
      do {
        const result = await axios.get('https://api.twitch.tv/helix/chat/chatters', {
          ...options, params: { broadcaster_id: broadcasterId, moderator_id: broadcasterId, first: 1000, ...(cursor ? { after: cursor } : {}) }
        });
        if (!Array.isArray(result.data?.data)) return;
        names.push(...result.data.data.map(row => row.user_login).filter(Boolean));
        cursor = result.data.pagination?.cursor;
        if (cursor && (seenCursors.has(cursor) || names.length >= 20000)) return;
        if (cursor) seenCursors.add(cursor);
      } while (cursor && !stopped && isConnected());
      if (!stopped && isConnected()) onSample(names, Date.now());
    } catch { /* Missing scope, rate limits and network outages must not add time. */ }
    finally { busy = false; }
  }
  function start() {
    if (timer || stopped) return;
    initial = setTimeout(() => { initial = null; void sample(); }, 5000);
    initial.unref?.();
    timer = setInterval(() => { void sample(); }, intervalMs);
    timer.unref?.();
  }
  function stop() {
    stopped = true;
    if (timer) clearInterval(timer);
    if (initial) clearTimeout(initial);
    timer = initial = null;
  }
  return { start, stop, sample };
}
module.exports = { createChatWatchTracker };
