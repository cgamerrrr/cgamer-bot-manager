'use strict';

function normalizeTwitchChatMessage({ channel, tags = {}, message, self = false, shuttingDown = false, expectedChannel, connectionId = 'twitch:primary' } = {}) {
  if (self || shuttingDown) return null;
  const username = String(tags.username || '').toLowerCase();
  const rawText = String(message || '');
  const leadingTrim = rawText.length - rawText.trimStart().length;
  const text = rawText.trim();
  if (!username || !text || text.length > 500) return null;
  const actualChannel = String(channel || '').toLowerCase();
  if (!actualChannel || actualChannel !== String(expectedChannel || '').toLowerCase()) return null;

  // Twitch IRC emote positions are inclusive UTF-16 offsets in the original message.
  const emotes = [];
  if (tags.emotes && typeof tags.emotes === 'object') {
    for (const [emoteId, ranges] of Object.entries(tags.emotes)) {
      if (!/^\d{1,20}$/.test(emoteId) || !Array.isArray(ranges)) continue;
      for (const range of ranges) {
        const match = /^(\d{1,4})-(\d{1,4})$/.exec(String(range));
        if (!match) continue;
        const start = Number(match[1]) - leadingTrim, end = Number(match[2]) - leadingTrim;
        if (start >= 0 && start <= end && end < text.length) emotes.push({ id: emoteId, start, end });
      }
    }
  }
  emotes.sort((a, b) => a.start - b.start || a.end - b.end);

  const badgeMap = tags.badges && typeof tags.badges === 'object' ? tags.badges : {};
  const badges = Object.entries(badgeMap)
    .filter(([name, version]) => /^[a-z0-9_-]{1,32}$/i.test(name) && /^[a-z0-9_-]{1,32}$/i.test(String(version)))
    .map(([name, version]) => ({ name, version: String(version) }));

  return {
    platform: 'twitch',
    connectionId,
    username,
    text,
    channel: String(channel).replace(/^#/, ''),
    twitchEmotes: emotes,
    twitchBadges: badges,
    roles: {
      moderator: tags.mod === true || badgeMap.moderator === '1',
      broadcaster: badgeMap.broadcaster === '1',
      subscriber: tags.subscriber === true || badgeMap.subscriber !== undefined || badgeMap.founder !== undefined,
      vip: badgeMap.vip === '1'
    }
  };
}

module.exports = { normalizeTwitchChatMessage };
