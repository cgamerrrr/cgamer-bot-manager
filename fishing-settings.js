'use strict';

const DEFAULTS = Object.freeze({
  bitsMinimum: 100,
  rewardKeywords: 'рыбалка, fishing, удочка, cast',
  cooldownSeconds: 30,
  command: '!рыбалка',
  queueLimit: 50,
  castDurationMs: 2600,
  biteDurationMs: 1600,
  fishWeights: { 'Окунь': 35, 'Карась': 35, 'Щука': 18, 'Золотой карп': 9, 'Лунная рыба': 3 },
  fishCatalog: {"Окунь":{"displayName":"Окунь","emoji":"🐟","rarity":"Обычная","points":1},"Карась":{"displayName":"Карась","emoji":"🐠","rarity":"Обычная","points":1},"Щука":{"displayName":"Щука","emoji":"🐡","rarity":"Редкая","points":3},"Золотой карп":{"displayName":"Золотой карп","emoji":"🐠","rarity":"Эпическая","points":7},"Лунная рыба":{"displayName":"Лунная рыба","emoji":"🌟","rarity":"Легендарная","points":15}}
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
  const fishWeights = Object.fromEntries(Object.keys(DEFAULTS.fishWeights).map(name => [name, clamp(source.fishWeights?.[name], DEFAULTS.fishWeights[name], 0, 1000)]));
  if (Object.values(fishWeights).every(weight => weight === 0)) Object.assign(fishWeights, DEFAULTS.fishWeights);
  const rarityValues = ['Обычная', 'Редкая', 'Эпическая', 'Легендарная'];
  const fishCatalog = Object.fromEntries(Object.entries(DEFAULTS.fishCatalog).map(([id, fallback]) => {
    const candidate = source.fishCatalog?.[id] && typeof source.fishCatalog[id] === 'object' ? source.fishCatalog[id] : {};
    const displayName = String(candidate.displayName ?? fallback.displayName).replace(/[<>\\u0000-\\u001f]/g, '').trim().slice(0, 32) || fallback.displayName;
    const emoji = Array.from(String(candidate.emoji ?? fallback.emoji).replace(/[<>\\u0000-\\u001f]/g, '').trim()).slice(0, 4).join('') || fallback.emoji;
    return [id, { displayName, emoji, rarity: rarityValues.includes(candidate.rarity) ? candidate.rarity : fallback.rarity, points: clamp(candidate.points, fallback.points, 0, 10000) }];
  }));
  return {
    bitsMinimum: clamp(source.bitsMinimum, DEFAULTS.bitsMinimum, 1, 100000),
    rewardKeywords: keywords.length ? keywords.join(', ') : DEFAULTS.rewardKeywords,
    cooldownSeconds: clamp(source.cooldownSeconds, DEFAULTS.cooldownSeconds, 0, 3600),
    command: /^![a-zа-яё0-9_]{1,24}$/i.test(command) ? command : DEFAULTS.command,
    queueLimit: clamp(source.queueLimit, DEFAULTS.queueLimit, 1, 500),
    castDurationMs: clamp(source.castDurationMs, DEFAULTS.castDurationMs, 500, 15000),
    biteDurationMs: clamp(source.biteDurationMs, DEFAULTS.biteDurationMs, 300, 10000),
    fishWeights,
    fishCatalog
  };
}

function isFishingReward(title, settings) {
  const normalized = normalizeFishingSettings(settings);
  const value = String(title || '').toLocaleLowerCase('ru-RU');
  return normalized.rewardKeywords.split(',').some(keyword => value.includes(keyword.toLocaleLowerCase('ru-RU')));
}

module.exports = { DEFAULTS, normalizeFishingSettings, isFishingReward };
