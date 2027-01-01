'use strict';

const formatter = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow', day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});
function formatDate(value) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? formatter.format(time) + ' МСК' : null;
}
function formatDuration(seconds, includeDays = false) {
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  const minutes = Math.floor(seconds / 60);
  const days = includeDays ? Math.floor(minutes / 1440) : 0;
  const hours = Math.floor((minutes - days * 1440) / 60);
  return (days ? days + ' дн. ' : '') + hours + ' ч. ' + (minutes % 60) + ' мин.';
}
function createViewerStatCommand({ say, getHistory, getFollow }) {
  return async function viewerStatCommand(username, platform, channel) {
    if (platform !== 'twitch') {
      say('@' + username + ', статистика доступна для Twitch.');
      return;
    }
    let history = null, followedAt = null;
    try { history = await getHistory(channel, username); } catch {}
    try { followedAt = await getFollow(channel, username); } catch {}
    const first = formatDate(history?.firstMessageAt || '');
    const firstAge = first ? formatDuration(Math.max(0, (Date.now() - Date.parse(history.firstMessageAt)) / 1000), true) : null;
    const followAt = followedAt || history?.followedAt || '';
    const follow = formatDate(followAt);
    const since = follow ? formatDuration(Math.max(0, (Date.now() - Date.parse(followAt)) / 1000), true) : null;
    const watch = history?.watchMeasured ? formatDuration(history.watchSeconds) : null;
    say('@' + username + ', первое замеченное сообщение: ' + (first || 'неизвестно') + (firstAge ? ' (' + firstAge + ' назад)' : '') +
      ' | Фолловит с: ' + (follow || 'дата неизвестна') + (since ? ' (' + since + ')' : '') +
      ' | В чате эфира ~ ' + (watch || 'пока нет данных') + '.');
  };
}
function createTwitchFollowLookup({ axios, clientId, token }) {
  const cache = new Map();
  return async function getFollow(channel, username) {
    const c = String(channel || '').replace(/^#/, '').toLowerCase();
    const u = String(username || '').toLowerCase();
    if (!token || !/^[a-z0-9_]{1,25}$/.test(c) || !/^[a-z0-9_]{1,25}$/.test(u)) return null;
    const key = c + ':' + u, hit = cache.get(key);
    if (hit && hit.until > Date.now()) return hit.value;
    const headers = { 'Client-ID': clientId, Authorization: 'Bearer ' + token.replace(/^oauth:/i, '') };
    const options = { headers, timeout: 4000 };
    let value = null;
    try {
      const users = await axios.get('https://api.twitch.tv/helix/users', { ...options, params: { login: [c, u] }, paramsSerializer: { indexes: null } });
      const list = Array.isArray(users.data?.data) ? users.data.data : [];
      const broadcaster = list.find(x => x.login === c), viewer = list.find(x => x.login === u);
      if (broadcaster?.id && viewer?.id) {
        const result = await axios.get('https://api.twitch.tv/helix/channels/followers', {
          ...options, params: { broadcaster_id: broadcaster.id, user_id: viewer.id }
        });
        value = result.data?.data?.find(x => x.user_id === viewer.id)?.followed_at || null;
      }
    } catch { /* Missing permissions and network failures leave the date unknown. */ }
    if (cache.size >= 1000) cache.delete(cache.keys().next().value);
    cache.set(key, { value, until: Date.now() + 300000 });
    return value;
  };
}
module.exports = { createViewerStatCommand, createTwitchFollowLookup, formatDate, formatDuration };
