'use strict';

const DEFAULTS = Object.freeze({
  bitsMinimum: 100,
  rewardKeywords: 'рыбалка, fishing, удочка, cast',
  cooldownSeconds: 30,
  command: '!рыбалка',
  queueLimit: 50
});

function normalizeFishingSettings(input = {}) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const clamp = (value, fallback, min, max) => {
    const number = Number(value);
    return Number.isFinite(number) ? Math.min(max, Math.max(min, Math.round(number))) : fallback;
  };
  const keywords = String(source.rewardKeywords ?? DEFAULTS.rewardKeywords)
    .split(',').map(value => value.trim().slice(0, 40)).filter(Boolean).slice(0, 12);
  const command = String(source.command ?? DEFAULTS.command).trim().toLowerCase();
  return {
    bitsMinimum: clamp(source.bitsMinimum, DEFAULTS.bitsMinimum, 1, 100000),
    rewardKeywords: keywords.length ? keywords.join(', ') : DEFAULTS.rewardKeywords,
    cooldownSeconds: clamp(source.cooldownSeconds, DEFAULTS.cooldownSeconds, 0, 3600),
    command: /^![a-zа-яё0-9_]{1,24}$/i.test(command) ? command : DEFAULTS.command,
    queueLimit: clamp(source.queueLimit, DEFAULTS.queueLimit, 1, 500)
  };
}

function isFishingReward(title, settings) {
  const normalized = normalizeFishingSettings(settings);
  const value = String(title || '').toLocaleLowerCase('ru-RU');
  return normalized.rewardKeywords.split(',').some(keyword => value.includes(keyword.toLocaleLowerCase('ru-RU')));
}

module.exports = { DEFAULTS, normalizeFishingSettings, isFishingReward };
