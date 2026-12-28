'use strict';

const EVENT_TYPES = new Set([
  'twitch.subscription',
  'twitch.resubscription',
  'twitch.subscription.gift',
  'twitch.subscription.gift-bomb',
  'twitch.cheer',
  'twitch.raid',
  'twitch.follow',
  'twitch.channel-points-redemption'
]);

function cleanText(value, max = 200) {
  return String(value ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
}

function safeCount(value, max = 1000000) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 && number <= max ? number : 0;
}

function normalizeTwitchEvent(type, payload = {}) {
  if (!EVENT_TYPES.has(type) || !payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const channel = cleanText(payload.channel, 25).replace(/^#/, '').toLowerCase();
  const username = cleanText(payload.username, 50).toLowerCase();
  const base = { platform: 'twitch', channel, username };
  switch (type) {
    case 'twitch.subscription':
    case 'twitch.resubscription':
      return { type, payload: { ...base, tier: cleanText(payload.tier, 20), months: safeCount(payload.months, 1200), message: cleanText(payload.message) } };
    case 'twitch.subscription.gift':
      return { type, payload: { ...base, recipient: cleanText(payload.recipient, 50).toLowerCase(), tier: cleanText(payload.tier, 20), months: safeCount(payload.months, 1200) } };
    case 'twitch.subscription.gift-bomb':
      return { type, payload: { ...base, tier: cleanText(payload.tier, 20), count: safeCount(payload.count, 1000) } };
    case 'twitch.cheer':
      return { type, payload: { ...base, bits: safeCount(payload.bits, 100000000), message: cleanText(payload.message) } };
    case 'twitch.raid':
      return { type, payload: { ...base, viewers: safeCount(payload.viewers, 1000000) } };
    case 'twitch.follow':
      return { type, payload: { ...base, followedAt: cleanText(payload.followedAt, 40) } };
    case 'twitch.channel-points-redemption':
      return { type, payload: { ...base, redemptionId: cleanText(payload.redemptionId, 128), rewardId: cleanText(payload.rewardId, 128), rewardTitle: cleanText(payload.rewardTitle, 100), rewardCost: safeCount(payload.rewardCost, 10000000), userInput: cleanText(payload.userInput, 200), redeemedAt: cleanText(payload.redeemedAt, 40) } };
    default:
      return null;
  }
}

function attachTwitchEvents(client, emit) {
  if (!client || typeof client.on !== 'function' || typeof emit !== 'function') {
    throw new TypeError('A Twitch client and event callback are required.');
  }
  const handlers = [
    ['subscription', (channel, username, method, message, userstate) => ({
      type: 'twitch.subscription', payload: { channel, username, tier: method?.plan, months: userstate?.['msg-param-cumulative-months'], message }
    })],
    ['resub', (channel, username, months, message, userstate, method) => ({
      type: 'twitch.resubscription', payload: { channel, username, tier: method?.plan, months, message }
    })],
    ['subgift', (channel, username, streakMonths, recipient, method) => ({
      type: 'twitch.subscription.gift', payload: { channel, username, recipient, tier: method?.plan, months: streakMonths }
    })],
    ['anonsubgift', (channel, streakMonths, recipient, method) => ({
      type: 'twitch.subscription.gift', payload: { channel, username: 'anonymous', recipient, tier: method?.plan, months: streakMonths }
    })],
    ['submysterygift', (channel, username, count, method) => ({
      type: 'twitch.subscription.gift-bomb', payload: { channel, username, count, tier: method?.plan }
    })],
    ['anonsubmysterygift', (channel, count, method) => ({
      type: 'twitch.subscription.gift-bomb', payload: { channel, username: 'anonymous', count, tier: method?.plan }
    })],
    ['cheer', (channel, userstate, message) => ({
      type: 'twitch.cheer', payload: { channel, username: userstate?.username, bits: userstate?.bits, message }
    })],
    ['raided', (channel, username, viewers) => ({
      type: 'twitch.raid', payload: { channel, username, viewers }
    })]
  ];
  const listeners = handlers.map(([name, map]) => {
    const listener = (...args) => {
      try {
        const mapped = map(...args);
        const event = normalizeTwitchEvent(mapped.type, mapped.payload);
        if (event) emit(event);
      } catch { /* Twitch event data must never interrupt chat processing. */ }
    };
    client.on(name, listener);
    return [name, listener];
  });
  return () => {
    for (const [name, listener] of listeners) {
      if (typeof client.off === 'function') client.off(name, listener);
      else if (typeof client.removeListener === 'function') client.removeListener(name, listener);
    }
  };
}

module.exports = { EVENT_TYPES, normalizeTwitchEvent, attachTwitchEvents };
