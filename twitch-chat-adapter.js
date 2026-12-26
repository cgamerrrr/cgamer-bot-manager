'use strict';

function normalizeTwitchChatMessage({ channel, tags = {}, message, self = false, shuttingDown = false, expectedChannel } = {}) {
  if (self || shuttingDown) return null;
  const username = String(tags.username || '').toLowerCase();
  const text = String(message || '').trim();
  if (!username || !text || text.length > 500) return null;
  const actualChannel = String(channel || '').toLowerCase();
  if (!actualChannel || actualChannel !== String(expectedChannel || '').toLowerCase()) return null;
  return {
    platform: 'twitch',
    connectionId: 'twitch:primary',
    username,
    text,
    channel: String(channel).replace(/^#/, ''),
    roles: {
      moderator: tags.mod === true || tags.badges?.moderator === '1',
      broadcaster: tags.badges?.broadcaster === '1',
      subscriber: tags.subscriber === true || tags.badges?.subscriber === '1' || tags.badges?.founder === '1'
    }
  };
}

module.exports = { normalizeTwitchChatMessage };
