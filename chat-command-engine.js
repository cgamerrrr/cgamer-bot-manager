'use strict';

const PLATFORMS = new Set(['twitch', 'kick', 'vk', 'youtube', 'goodgame']);
const MAX_TEXT_LENGTH = 500;
const MAX_USERNAME_LENGTH = 70;
const MAX_CHANNEL_LENGTH = 100;

function clean(value, max) {
  return typeof value === 'string'
    ? value.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, max)
    : '';
}

function normalizeChatMessage(input) {
  if (!input || typeof input !== 'object' || !PLATFORMS.has(input.platform)) return null;
  const connectionId = clean(input.connectionId, 120);
  if (!/^[a-z0-9][a-z0-9:._-]{0,119}$/i.test(connectionId)) return null;
  const username = clean(input.username, MAX_USERNAME_LENGTH).toLowerCase();
  const text = clean(input.text, MAX_TEXT_LENGTH);
  if (!username || !text) return null;
  const parsedTime = Date.parse(input.time);
  const roles = input.roles && typeof input.roles === 'object' ? input.roles : {};
  return Object.freeze({
    platform: input.platform,
    connectionId,
    username,
    text,
    channel: clean(input.channel, MAX_CHANNEL_LENGTH),
    time: Number.isFinite(parsedTime) ? new Date(parsedTime).toISOString() : new Date().toISOString(),
    messageId: clean(input.messageId, 160) || null,
    roles: Object.freeze({
      moderator: roles.moderator === true,
      broadcaster: roles.broadcaster === true,
      owner: roles.owner === true,
      subscriber: roles.subscriber === true
    }),
    canReply: input.canReply !== false
  });
}

function createChatCommandEngine(options = {}) {
  const ignoredUsers = new Set([...(options.ignoredUsers || [])].map(value => String(value).toLowerCase()));
  const callbacks = {
    isShuttingDown: options.isShuttingDown || (() => false),
    moderate: options.moderate || (() => true),
    onChat: options.onChat || (() => {}),
    onOrdinaryMessage: options.onOrdinaryMessage || (() => {}),
    beforeCommand: options.beforeCommand || (() => false),
    policyFor: options.policyFor || (() => ({ enabled: true, key: 'default', cooldown: 0 })),
    permits: options.permits || (() => true),
    isOnCooldown: options.isOnCooldown || (() => false),
    onCommand: options.onCommand || (() => {}),
    onMetric: options.onMetric || (() => {})
  };

  async function handle(input) {
    const message = normalizeChatMessage(input);
    if (!message) return { status: 'invalid' };
    if (callbacks.isShuttingDown()) return { status: 'stopped' };
    if (ignoredUsers.has(message.username)) return { status: 'ignored' };
    if (callbacks.moderate(message) === false) return { status: 'moderated' };

    callbacks.onChat(message);
    if (!message.text.startsWith('!')) {
      await callbacks.onOrdinaryMessage(message);
      return { status: 'message', message };
    }

    const [rawCommand, ...args] = message.text.split(/\s+/);
    const command = rawCommand.toLowerCase();
    if (!message.canReply) return { status: 'read-only', message, command };
    if (await callbacks.beforeCommand(message, command, args)) return { status: 'handled', message, command };

    const policy = callbacks.policyFor(command, message);
    if (!policy || policy.enabled === false) return { status: 'disabled', message, command };
    if (!callbacks.permits(policy.key, message)) return { status: 'denied', message, command };
    if (callbacks.isOnCooldown(message.username, policy.key, policy.cooldown, message)) return { status: 'cooldown', message, command };

    callbacks.onMetric('commands', 1, message);
    await callbacks.onCommand({ ...message, command, args, policy });
    return { status: 'command', message, command };
  }

  return Object.freeze({ handle });
}

module.exports = { normalizeChatMessage, createChatCommandEngine };
