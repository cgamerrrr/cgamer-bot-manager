'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { preserveCorruptFile } = require('./data-safety');

const USERNAME = /^[a-z0-9_]{1,25}$/;
const MAX_REWARDS = 100;
const MAX_REDEMPTIONS = 5000;
const MAX_PRICE = 1000000;

function hasUniqueIds(items) {
  const ids = new Set();
  for (const item of items) {
    if (ids.has(item.id)) return false;
    ids.add(item.id);
  }
  return true;
}

function emptyState() {
  return { version: 1, nextRewardId: 1, nextRedemptionId: 1, rewards: [], redemptions: [] };
}

function normalizeState(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      value.version !== 1 || !Number.isSafeInteger(value.nextRewardId) || value.nextRewardId < 1 ||
      !Number.isSafeInteger(value.nextRedemptionId) || value.nextRedemptionId < 1 ||
      !Array.isArray(value.rewards) || !Array.isArray(value.redemptions)) {
    throw new Error('Некорректный формат магазина наград.');
  }
  const validRewards = value.rewards.filter(item =>
    item && Number.isSafeInteger(item.id) && item.id > 0 &&
    typeof item.name === 'string' && item.name.length >= 2 && item.name.length <= 60 &&
    Number.isSafeInteger(item.price) && item.price > 0 && item.price <= MAX_PRICE
  );
  const validRedemptions = value.redemptions.filter(item =>
    item && Number.isSafeInteger(item.id) && item.id > 0 &&
    typeof item.username === 'string' && USERNAME.test(item.username) &&
    Number.isSafeInteger(item.rewardId) && item.rewardId > 0 &&
    typeof item.rewardName === 'string' && Number.isSafeInteger(item.price) && item.price > 0 &&
    typeof item.createdAt === 'string' && Number.isFinite(Date.parse(item.createdAt))
  );
  if (validRewards.length !== value.rewards.length || validRedemptions.length !== value.redemptions.length ||
      !hasUniqueIds(validRewards) || !hasUniqueIds(validRedemptions)) {
    throw new Error('Некорректная запись в магазине наград.');
  }
  const rewards = validRewards.slice(-MAX_REWARDS);
  const redemptions = validRedemptions.map(item => ({
    ...item,
    scope: typeof item.scope === 'string' && /^[a-z0-9:._-]{1,160}$/i.test(item.scope) ? item.scope : 'legacy'
  })).slice(-MAX_REDEMPTIONS);
  return {
    version: 1,
    nextRewardId: Math.max(value.nextRewardId, ...rewards.map(item => item.id + 1), 1),
    nextRedemptionId: Math.max(value.nextRedemptionId, ...redemptions.map(item => item.id + 1), 1),
    rewards,
    redemptions
  };
}

function createRewardStore(file, { now = () => new Date() } = {}) {
  if (typeof file !== 'string' || !file) throw new TypeError('Путь к магазину наград обязателен.');

  let readFailure = null;
  function read() {
    if (readFailure) throw readFailure;
    if (!fs.existsSync(file)) return emptyState();
    try { return normalizeState(JSON.parse(fs.readFileSync(file, 'utf8'))); }
    catch (error) { preserveCorruptFile(file); readFailure = error; throw error; }
  }

  function write(state) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = file + '.' + process.pid + '.tmp';
    try {
      fs.writeFileSync(temp, JSON.stringify(state, null, 2), { encoding: 'utf8', flag: 'w' });
      fs.renameSync(temp, file);
    } catch (error) {
      try { fs.rmSync(temp, { force: true }); } catch {}
      throw error;
    }
  }

  function listRewards() {
    return read().rewards.map(item => ({ ...item }));
  }

  function addReward(name, price) {
    const title = String(name || '').replace(/[\r\n\x00-\x1f]/g, ' ').trim().replace(/\s+/g, ' ');
    if (title.length < 2 || title.length > 60) throw new TypeError('Название награды должно содержать от 2 до 60 символов.');
    if (!Number.isSafeInteger(price) || price < 1 || price > MAX_PRICE) throw new TypeError('Цена должна быть целым числом от 1 до 1 000 000.');
    const state = read();
    if (state.rewards.length >= MAX_REWARDS) throw new Error('Магазин заполнен: максимум 100 наград.');
    const item = { id: state.nextRewardId++, name: title, price, createdAt: now().toISOString() };
    state.rewards.push(item);
    write(state);
    return { ...item };
  }

  function removeReward(id) {
    if (!Number.isSafeInteger(id) || id < 1) throw new TypeError('Некорректный номер награды.');
    const state = read();
    const index = state.rewards.findIndex(item => item.id === id);
    if (index < 0) return false;
    state.rewards.splice(index, 1);
    write(state);
    return true;
  }

  function recordRedemption(username, rewardId, scope = 'legacy') {
    const user = String(username || '').trim().toLowerCase();
    if (!USERNAME.test(user)) throw new TypeError('Некорректный логин зрителя.');
    if (!Number.isSafeInteger(rewardId) || rewardId < 1) throw new TypeError('Некорректный номер награды.');
    const normalizedScope = String(scope || 'legacy');
    if (!/^[a-z0-9:._-]{1,160}$/i.test(normalizedScope)) throw new TypeError('Некорректная область магазина наград.');
    const state = read();
    const reward = state.rewards.find(item => item.id === rewardId);
    if (!reward) throw new Error('Награда не найдена или больше недоступна.');
    const entry = {
      id: state.nextRedemptionId++,
      username: user,
      scope: normalizedScope,
      rewardId: reward.id,
      rewardName: reward.name,
      price: reward.price,
      createdAt: now().toISOString()
    };
    state.redemptions.push(entry);
    if (state.redemptions.length > MAX_REDEMPTIONS) state.redemptions.splice(0, state.redemptions.length - MAX_REDEMPTIONS);
    write(state);
    return { ...entry };
  }

  function getRedemptions(username, requestedLimit = 5, scope = 'legacy') {
    const user = String(username || '').trim().toLowerCase();
    if (!USERNAME.test(user)) return [];
    const limit = Number.isInteger(requestedLimit) ? Math.max(1, Math.min(10, requestedLimit)) : 5;
    const normalizedScope = String(scope || 'legacy');
    return read().redemptions.filter(item => item.username === user && (item.scope === normalizedScope || (normalizedScope === 'twitch:twitch:primary' && item.scope === 'legacy'))).slice(-limit).reverse().map(item => ({ ...item }));
  }

  return Object.freeze({ listRewards, addReward, removeReward, recordRedemption, getRedemptions });
}

module.exports = { createRewardStore };
