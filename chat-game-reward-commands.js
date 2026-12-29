'use strict';

const FISH_COOLDOWN = 15 * 1000;
const fishList = [
  { name: 'Карась', rarity: 'обычная', chance: 30, coins: 10, xp: 5 },
  { name: 'Окунь', rarity: 'обычная', chance: 25, coins: 12, xp: 6 },
  { name: 'Плотва', rarity: 'обычная', chance: 20, coins: 8, xp: 4 },
  { name: 'Щука', rarity: 'редкая', chance: 10, coins: 35, xp: 15 },
  { name: 'Судак', rarity: 'редкая', chance: 7, coins: 45, xp: 20 },
  { name: 'Сом', rarity: 'редкая', chance: 5, coins: 60, xp: 25 },
  { name: 'Золотая рыба', rarity: 'легендарная', chance: 2, coins: 150, xp: 60 },
  { name: 'Мифическая рыба', rarity: 'легендарная', chance: 1, coins: 250, xp: 100 }
];

const rods = {
  'Обычная': { price: 0, bonus: 0 },
  'Улучшенная': { price: 500, bonus: 5 },
  'Золотая': { price: 1500, bonus: 12 }
};

function getRandomFish(rod) {
  const bonus = rods[rod]?.bonus || 0;
  const adjusted = fishList.map(fish => {
    let chance = fish.chance;
    if (fish.rarity === 'редкая' || fish.rarity === 'легендарная') chance += bonus;
    return { ...fish, chance };
  });
  const total = adjusted.reduce((sum, fish) => sum + fish.chance, 0);
  let random = Math.random() * total;
  for (const fish of adjusted) {
    random -= fish.chance;
    if (random < 0) return fish;
  }
  return adjusted[0];
}

function createGameRewardCommands({
  getProfile, addXP, saveProfiles, rewardStore, say, channel,
  cleanText = value => String(value || '').trim(),
  getScope = () => 'legacy',
  getFish = getRandomFish,
  publishFishingOverlay = () => {},
  now = Date.now,
  logger = console
} = {}) {
  if (typeof getProfile !== 'function' || typeof addXP !== 'function' ||
      typeof saveProfiles !== 'function' || !rewardStore || typeof say !== 'function') {
    throw new TypeError('Game/reward commands require getProfile, addXP, saveProfiles, rewardStore and say.');
  }

  function fishCommand(username) {
    const profile = getProfile(username);
    const currentTime = now();
    const remaining = FISH_COOLDOWN - (currentTime - profile.lastFish);
    if (remaining > 0) {
      say(`🎣 @${username}, подожди ${Math.ceil(remaining / 1000)} сек. перед следующей рыбалкой.`);
      return;
    }
    const before = {
      coins: profile.coins, fish: profile.fish, totalCatches: profile.totalCatches,
      rareFish: profile.rareFish, legendaryFish: profile.legendaryFish, lastFish: profile.lastFish
    };
    profile.lastFish = currentTime;
    const fish = getFish(profile.rod);
    profile.coins += fish.coins;
    profile.fish++;
    profile.totalCatches++;
    if (fish.rarity === 'редкая') profile.rareFish++;
    if (fish.rarity === 'легендарная') profile.legendaryFish++;
    if (addXP(username, fish.xp) === false) {
      Object.assign(profile, before);
      saveProfiles();
      say(`@${username}, не удалось сохранить улов. Попробуй ещё раз.`);
      return;
    }
    try {
      publishFishingOverlay('catch', {
        username: String(username).slice(0, 40),
        fish: fish.name,
        rarity: fish.rarity,
        coins: fish.coins,
        xp: fish.xp
      });
    } catch (error) {
      logger.error('Не удалось отправить событие улова в OBS overlay:', error);
    }
    say(`🎣 @${username} поймал ${fish.name}! Редкость: ${fish.rarity}. +${fish.coins} монет, +${fish.xp} XP.`);
  }

  function dailyCommand(username) {
    const profile = getProfile(username);
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(new Date(now()));
    if (profile.lastDaily === today) {
      say(`🎁 @${username}, ты уже получил ежедневную награду сегодня.`);
      return;
    }
    const reward = 100;
    const previousCoins = profile.coins;
    const previousDaily = profile.lastDaily;
    profile.coins += reward;
    profile.lastDaily = today;
    if (!saveProfiles()) {
      profile.coins = previousCoins;
      profile.lastDaily = previousDaily;
      say(`@${username}, не удалось сохранить ежедневную награду. Попробуй позже.`);
      return;
    }
    say(`🎁 @${username}, ежедневная награда: +${reward} монет! Баланс: ${profile.coins}.`);
  }

  function shopCommand() {
    say('🛒 Магазин удочек: Обычная — бесплатно; Улучшенная — 500 монет; Золотая — 1500 монет. Покупка: !купить улучшенная или !купить золотая. Награды стримера: !награды.');
  }

  function rewardListCommand(username) {
    const rewards = rewardStore.listRewards();
    if (!rewards.length) {
      say(`@${username}, магазин наград пока пуст. Стример может добавить награды командой !добавитьнаграду цена название.`);
      return;
    }
    const rows = rewards.slice(0, 8).map(item => `#${item.id} ${item.name} — ${item.price} монет`);
    say(`🎁 Награды: ${rows.join(' | ')}. Заказ: !заказать номер.`);
  }

  function isRewardManager(username, tags) {
    return username === channel || tags?.owner === true || tags?.mod === true ||
      tags?.badges?.broadcaster === '1' || tags?.badges?.moderator === '1';
  }

  function addRewardCommand(username, tags, args) {
    if (!isRewardManager(username, tags)) {
      say(`@${username}, добавлять награды может только стример или модератор.`);
      return;
    }
    const priceText = String(args[0] || '');
    if (!/^\d{1,7}$/.test(priceText) || args.length < 2) {
      say(`@${username}, пример: !добавитьнаграду 500 Роль VIP на один стрим`);
      return;
    }
    try {
      const reward = rewardStore.addReward(args.slice(1).join(' '), Number(priceText));
      say(`🎁 @${username}, награда «${reward.name}» добавлена под номером #${reward.id} за ${reward.price} монет.`);
    } catch (error) {
      say(`@${username}, не удалось добавить награду: ${error.message}`);
    }
  }

  function removeRewardCommand(username, tags, idText) {
    if (!isRewardManager(username, tags)) {
      say(`@${username}, удалять награды может только стример или модератор.`);
      return;
    }
    if (!/^\d{1,9}$/.test(String(idText || ''))) {
      say(`@${username}, пример: !удалитьнаграду 3`);
      return;
    }
    try {
      const removed = rewardStore.removeReward(Number(idText));
      say(removed ? `🗑️ @${username}, награда #${idText} удалена из магазина.` : `@${username}, награда #${idText} не найдена.`);
    } catch {
      say(`@${username}, не удалось изменить магазин наград.`);
    }
  }

  function redeemRewardCommand(username, idText) {
    if (!/^\d{1,9}$/.test(String(idText || ''))) {
      say(`@${username}, пример: !заказать 2`);
      return;
    }
    let reward;
    try { reward = rewardStore.listRewards().find(item => item.id === Number(idText)); }
    catch { say(`@${username}, магазин наград временно недоступен.`); return; }
    if (!reward) { say(`@${username}, награда #${idText} не найдена. Используй !награды.`); return; }
    const profile = getProfile(username);
    if (profile.coins < reward.price) {
      say(`@${username}, недостаточно монет для «${reward.name}». Нужно ${reward.price}, у тебя ${profile.coins}.`);
      return;
    }
    const oldCoins = profile.coins;
    profile.coins -= reward.price;
    if (!saveProfiles()) {
      profile.coins = oldCoins;
      say(`@${username}, не удалось сохранить заказ. Монеты не списаны.`);
      return;
    }
    try {
      const entry = rewardStore.recordRedemption(username, reward.id, getScope());
      say(`🎉 @${username}, заказ «${entry.rewardName}» принят! Списано ${entry.price} монет. Баланс: ${profile.coins}. Номер заказа #${entry.id}. Стример увидит заказ в журнале.`);
    } catch {
      profile.coins = oldCoins;
      if (!saveProfiles()) logger.error('Не удалось восстановить баланс после сбоя магазина наград.');
      say(`@${username}, заказ не выполнен: журнал наград недоступен, списание отменено.`);
    }
  }

  function myRewardsCommand(username) {
    try {
      const entries = rewardStore.getRedemptions(username, 5, getScope());
      if (!entries.length) { say(`@${username}, у тебя пока нет заказов наград.`); return; }
      const rows = entries.map(item => `#${item.id} ${item.rewardName} — ${item.price} монет`);
      say(`📦 @${username}, последние заказы: ${rows.join(' | ')}`);
    } catch {
      say(`@${username}, история заказов временно недоступна.`);
    }
  }

  function buyRodCommand(username, rodName) {
    const profile = getProfile(username);
    const normalized = cleanText(rodName).toLowerCase();
    let rod;
    if (normalized === 'улучшенная') rod = 'Улучшенная';
    else if (normalized === 'золотая') rod = 'Золотая';
    else {
      say(`@${username}, такой удочки нет. Используй !магазин.`);
      return;
    }
    if (profile.rod === rod) {
      say(`@${username}, у тебя уже есть удочка «${rod}».`);
      return;
    }
    const price = rods[rod].price;
    if (profile.coins < price) {
      say(`@${username}, недостаточно монет. Нужно ${price}, у тебя ${profile.coins}.`);
      return;
    }
    const previousCoins = profile.coins;
    const previousRod = profile.rod;
    profile.coins -= price;
    profile.rod = rod;
    if (!saveProfiles()) {
      profile.coins = previousCoins;
      profile.rod = previousRod;
      say(`@${username}, не удалось сохранить покупку. Монеты не списаны.`);
      return;
    }
    say(`🎣 @${username}, ты купил удочку «${rod}» за ${price} монет!`);
  }

  return Object.freeze({
    fishCommand, dailyCommand, shopCommand, rewardListCommand, addRewardCommand,
    removeRewardCommand, redeemRewardCommand, myRewardsCommand, buyRodCommand
  });
}

module.exports = { createGameRewardCommands };
