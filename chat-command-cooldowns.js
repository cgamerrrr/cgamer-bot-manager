'use strict';

function createCommandCooldowns(options = {}) {
  const cooldowns = new Map();
  const defaultCooldown = Number.isFinite(options.cooldown) ? Math.max(0, options.cooldown) : 1500;
  const maxEntries = Number.isInteger(options.maxEntries) ? Math.max(1, options.maxEntries) : 5000;
  const maxAge = Number.isFinite(options.maxAge) ? Math.max(0, options.maxAge) : 60 * 60 * 1000;
  const now = typeof options.now === 'function' ? options.now : Date.now;

  function isOnCooldown(username, command, cooldown = defaultCooldown, message = {}) {
    const platform = String(message.platform || 'legacy').toLowerCase();
    const connectionId = String(message.connectionId || 'primary').toLowerCase();
    const user = String(username || '').trim().toLowerCase();
    const commandKey = String(command || '').trim().toLowerCase();
    const key = JSON.stringify([platform, connectionId, user, commandKey]);
    const timestamp = now();
    const previous = cooldowns.get(key);

    if (previous !== undefined && timestamp - previous < Math.max(0, Number(cooldown) || 0)) {
      return true;
    }

    cooldowns.set(key, timestamp);

    if (cooldowns.size > maxEntries) {
      for (const [entryKey, entryTime] of cooldowns) {
        if (timestamp - entryTime > maxAge) cooldowns.delete(entryKey);
      }
    }
    while (cooldowns.size > maxEntries) {
      cooldowns.delete(cooldowns.keys().next().value);
    }
    return false;
  }

  return Object.freeze({
    isOnCooldown,
    clear() { cooldowns.clear(); },
    snapshot() { return Object.freeze({ size: cooldowns.size }); }
  });
}

module.exports = { createCommandCooldowns };
