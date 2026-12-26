
'use strict';

const tmi = require('tmi.js');
const { AsyncLocalStorage } = require('node:async_hooks');
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { detectAll } = require('tinyld');
const { languageCode, parseLanguageAndText } = require('./translation-config');
const { createTranslator, createMyMemoryRequester, chatMessage, validText, MAX_TRANSLATE_LENGTH, IGNORED_USERS } = require('./translator');
const { createEconomyLedger } = require('./economy-ledger');
const { createRewardStore } = require('./reward-store');
const { attachTwitchEvents } = require('./twitch-events');
const { createEventSubClient } = require('./eventsub-client');
const TWITCH_CLIENT_ID = 'jfyzw9dhqkylp02jke4fijxvrcglej';

// ==================================================
// НАСТРОЙКИ
// ==================================================

const {normalizeRuntime,commandPolicy,createReconnectController,COMMAND_GROUPS}=require('./runtime-config');
const {createProviderRequester}=require('./translation-providers');
const {createAutomation}=require('./automation');
const {validateTwitchToken}=require('./token-check');
let roomJoined=false;
let automationConfig=JSON.parse(process.env.CGAMER_AUTOMATION||'{}');
const stats={messages:0,participants:0,commands:0,translations:0,ignored:0,timers:0,requests:0,characters:0,cacheHits:0,fallbacks:0,reconnects:0,latency:null};
const participantNames=new Set();
const metric=(key,amount=1)=>{if(Object.hasOwn(stats,key))stats[key]+=amount;};
const sendStats=()=>{if(process.connected)process.send({type:'metrics',stats:{...stats}},()=>{});};
const statsTimer=setInterval(sendStats,2000);statsTimer.unref();
const providerConfig=JSON.parse(process.env.CGAMER_PROVIDER||'{}');

let runtime=normalizeRuntime(JSON.parse(process.env.CGAMER_RUNTIME||'{}'));
const BOT_USERNAME = runtime.botUsername;
const CHANNEL = runtime.twitchChannel;
const OAUTH = process.env.TWITCH_OAUTH;
const EVENTSUB_OAUTH = process.env.TWITCH_EVENTSUB_OAUTH || '';

const requestedPort = process.env.PORT === undefined || process.env.PORT === '' ? 10000 : Number(process.env.PORT);
const PORT = Number.isInteger(requestedPort) && requestedPort >= 0 && requestedPort <= 65535 ? requestedPort : 10000;
const HOST = process.env.HOST || '0.0.0.0';
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'fish_data.json');
const economyLedger = createEconomyLedger(DATA_FILE + '.transactions.json');
const rewardStore = createRewardStore(DATA_FILE + '.rewards.json');

const FISH_COOLDOWN = 15 * 1000;
const COMMAND_COOLDOWN = 1500;

const MANUAL_TRANSLATE_COOLDOWN = 5000;

let isShuttingDown = false;

if (!OAUTH) {
  console.error('ОШИБКА: добавь TWITCH_OAUTH в переменные окружения Render.');
  process.exit(1);
}

// ==================================================
// ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
// ==================================================

function cleanText(value) {
  return String(value || '').trim();
}

function safeNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function formatNumber(value) {
  return Number(value).toLocaleString('ru-RU');
}

// ==================================================
// HTTP-СЕРВЕР
// ==================================================

const server = http.createServer((req, res) => {
  if (req.url === '/' || req.url === '/health') {
    res.writeHead(200, {
      'Content-Type': 'text/plain; charset=utf-8'
    });

    res.end('cgamer_bot is online');
    return;
  }

  res.writeHead(404, {
    'Content-Type': 'text/plain; charset=utf-8'
  });

  res.end('Not found');
});

server.on('error', error => {
  console.error('Ошибка HTTP-сервера:', error.message);
});

server.listen(PORT, HOST, () => {
  const address = server.address();
  console.log(`HTTP-сервер запущен на ${HOST}:${address && address.port ? address.port : PORT}`);
});

// ==================================================
// TWITCH
// ==================================================

const client = new tmi.Client({
  options: {
    debug: false
  },

  connection: {
    reconnect: false,
    timeout: 15000,
    reconnectInterval: 1000,
    secure: true
  },

  identity: {
    username: BOT_USERNAME,
    password: OAUTH
  },

  channels: [CHANNEL]
});

const TWITCH_CHANNEL = `#${CHANNEL}`;

let eventSubClient = null;
let eventSubActive = false;
const publishTwitchEvent = event => {
  if (process.connected && !isShuttingDown) process.send({ type: 'twitch-event', event }, () => {});
  automation.event(event);
};
attachTwitchEvents(client, event => {
  if (!eventSubActive) publishTwitchEvent(event);
});

// ==================================================
// ОТПРАВКА СООБЩЕНИЙ
// ==================================================

// Общая очередь вывода: команды, переводы и таймеры делят лимит.
const outQueue=[];let lastSend=0, sending=false;
const replyContext = new AsyncLocalStorage();
const pendingPlatformSends = new Map();
let platformSendSequence = 0;
function requestPlatformSend(connectionId, text) {
 if (!process.connected || isShuttingDown) return Promise.resolve(false);
 const requestId = String(++platformSendSequence);
 return new Promise(resolve => {
  const timer = setTimeout(() => {
   pendingPlatformSends.delete(requestId);
   resolve(false);
  }, 15000);
  timer.unref?.();
  pendingPlatformSends.set(requestId, ok => {
   clearTimeout(timer);
   resolve(ok === true);
  });
  process.send({type:'platform-chat-send',requestId,connectionId,text}, error => {
   if (error) {
    const finish = pendingPlatformSends.get(requestId);
    if (finish) { pendingPlatformSends.delete(requestId); finish(false); }
   }
  });
 });
}
async function drainOutput(){
 if(sending)return;sending=true;
 try{while(outQueue.length&&!isShuttingDown){
  const job=outQueue.shift(), wait=Math.max(0,1700-(Date.now()-lastSend));
  if(wait)await new Promise(r=>setTimeout(r,wait));
  if(isShuttingDown||Date.now()-job.at>30000){job.done(false);continue;}
  try{lastSend=Date.now();await client.say(TWITCH_CHANNEL,job.text);job.done(true);}catch{console.error('Ошибка отправки сообщения в Twitch.');job.done(false);}
 }}finally{sending=false;}
}
function sendChat(message){
 const text=cleanText(message).replace(/[\r\x00-\x1f]/g,' ');
 const target=replyContext.getStore();
 if(target?.connectionId&&target.platform!=='twitch'){
  if(!text||/^[!/]/.test(text)||isShuttingDown||!process.connected)return Promise.resolve(false);
  let bounded='';for(const ch of text){if(Buffer.byteLength(bounded+ch,'utf8')>450)break;bounded+=ch;}
  return requestPlatformSend(target.connectionId,bounded);
 }
 if(!text||/^[!/]/.test(text)||isShuttingDown||outQueue.length>=12)return Promise.resolve(false);
 let bounded='';for(const ch of text){if(Buffer.byteLength(bounded+ch,'utf8')>450)break;bounded+=ch;}
 return new Promise(done=>{outQueue.push({text:bounded,done,at:Date.now()});void drainOutput();});
}
function say(message){void sendChat(message);}
const automation=createAutomation({initial:automationConfig,send:sendChat,channel:CHANNEL,record:metric,onError:()=>console.error("Ошибка автоматизации.")});
const automationTimer=setInterval(()=>automation.tick(),1000);automationTimer.unref();

// ==================================================
// ПРОФИЛИ И СОХРАНЕНИЕ
// ==================================================

let profiles = Object.create(null);

function createProfile() {
  return {
    coins: 100,
    xp: 0,
    level: 1,
    fish: 0,
    rareFish: 0,
    legendaryFish: 0,
    totalCatches: 0,
    rod: 'Обычная',
    lastFish: 0,
    lastDaily: '',
    createdAt: Date.now()
  };
}

function normalizeProfile(profile) {
  if (
    !profile ||
    typeof profile !== 'object' ||
    Array.isArray(profile)
  ) {
    return createProfile();
  }

  const defaults = createProfile();

  for (const key of Object.keys(defaults)) {
    if (profile[key] === undefined || profile[key] === null) {
      profile[key] = defaults[key];
    }
  }

  profile.coins = Math.max(0, safeNumber(profile.coins));
  profile.xp = Math.max(0, safeNumber(profile.xp));
  profile.level = Math.max(1, Math.floor(safeNumber(profile.level, 1)));

  profile.fish = Math.max(0, safeNumber(profile.fish));
  profile.rareFish = Math.max(0, safeNumber(profile.rareFish));
  profile.legendaryFish = Math.max(0, safeNumber(profile.legendaryFish));
  profile.totalCatches = Math.max(0, safeNumber(profile.totalCatches));

  profile.lastFish = Math.max(0, safeNumber(profile.lastFish));

  if (!['Обычная', 'Улучшенная', 'Золотая'].includes(profile.rod)) {
    profile.rod = 'Обычная';
  }

  profile.lastDaily = String(profile.lastDaily || '');

  return profile;
}

function loadProfiles() {
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), {
      recursive: true
    });

    if (!fs.existsSync(DATA_FILE)) {
      profiles = Object.create(null);
      console.log('Файл профилей отсутствует. Будет создан новый.');
      return;
    }

    const data = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(data);

    if (
      !parsed ||
      typeof parsed !== 'object' ||
      Array.isArray(parsed)
    ) {
      throw new Error('Неверный формат файла профилей');
    }

    profiles = Object.assign(Object.create(null),parsed);

    for (const username of Object.keys(profiles)) {
      profiles[username] = normalizeProfile(profiles[username]);
    }

    console.log(`Загружено профилей: ${Object.keys(profiles).length}`);

  } catch (error) {
    console.error('Ошибка загрузки профилей:', error.message);

    const backupFile = `${DATA_FILE}.corrupted-${Date.now()}`;

    try {
      if (fs.existsSync(DATA_FILE)) {
        fs.copyFileSync(DATA_FILE, backupFile);
        console.log(`Резервная копия: ${backupFile}`);
      }
    } catch (backupError) {
      console.error('Ошибка резервного копирования:', backupError.message);
    }

    profiles = Object.create(null);
  }
}

function saveProfiles() {
  try {
    const directory = path.dirname(DATA_FILE);

    fs.mkdirSync(directory, {
      recursive: true
    });

    const tempFile = `${DATA_FILE}.${process.pid}.tmp`;

    fs.writeFileSync(
      tempFile,
      JSON.stringify(profiles, null, 2),
      'utf8'
    );

    fs.renameSync(tempFile, DATA_FILE);
    return true;

  } catch (error) {
    console.error('Ошибка сохранения профилей:', error.message);
    return false;
  }
}

function getProfile(username) {
  const name = cleanText(username).toLowerCase();

  if (!name) {
    throw new Error('Не удалось определить пользователя.');
  }

  if (!Object.prototype.hasOwnProperty.call(profiles, name)) {
    profiles[name] = createProfile();
    saveProfiles();
  }

  profiles[name] = normalizeProfile(profiles[name]);

  return profiles[name];
}

// ==================================================
// ОПЫТ И УРОВНИ
// ==================================================


const CHAT_XP_AMOUNT=5;
const CHAT_XP_COOLDOWN=60*1000;
const chatXpCooldowns=new Map();
function awardChatXP(username,now=Date.now()){
 const last=chatXpCooldowns.get(username)||0;
 if(now-last<CHAT_XP_COOLDOWN)return false;
 chatXpCooldowns.set(username,now);
 if(chatXpCooldowns.size>10000){
  for(const [name,time] of chatXpCooldowns)if(now-time>=CHAT_XP_COOLDOWN)chatXpCooldowns.delete(name);
  while(chatXpCooldowns.size>10000)chatXpCooldowns.delete(chatXpCooldowns.keys().next().value);
 }
 addXP(username,CHAT_XP_AMOUNT);
 return true;
}

function addXP(username, amount) {
  const profile = getProfile(username);
  const xpAmount = Math.max(0, Math.floor(safeNumber(amount)));

  if (!xpAmount) return;

  profile.xp += xpAmount;

  let leveledUp = false;

  while (profile.xp >= profile.level * 100) {
    profile.xp -= profile.level * 100;
    profile.level++;
    leveledUp = true;
  }

  saveProfiles();

  if (leveledUp) {
    say(`🎉 @${username}, новый уровень! Теперь у тебя ${profile.level}-й уровень!`);
  }
}

// ==================================================
// РЫБА И УДОЧКИ
// ==================================================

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

    if (fish.rarity === 'редкая' || fish.rarity === 'легендарная') {
      chance += bonus;
    }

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

function fishCommand(username) {
  const profile = getProfile(username);
  const now = Date.now();

  const remaining = FISH_COOLDOWN - (now - profile.lastFish);

  if (remaining > 0) {
    say(`🎣 @${username}, подожди ${Math.ceil(remaining / 1000)} сек. перед следующей рыбалкой.`);
    return;
  }

  profile.lastFish = now;

  const fish = getRandomFish(profile.rod);

  profile.coins += fish.coins;
  profile.fish++;
  profile.totalCatches++;

  if (fish.rarity === 'редкая') profile.rareFish++;
  if (fish.rarity === 'легендарная') profile.legendaryFish++;

  addXP(username, fish.xp);
  saveProfiles();

  say(`🎣 @${username} поймал ${fish.name}! Редкость: ${fish.rarity}. +${fish.coins} монет, +${fish.xp} XP.`);
}

// ==================================================
// ЕЖЕДНЕВНАЯ НАГРАДА
// ==================================================

function dailyCommand(username) {
  const profile = getProfile(username);

  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Moscow',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());

  if (profile.lastDaily === today) {
    say(`🎁 @${username}, ты уже получил ежедневную награду сегодня.`);
    return;
  }

  const reward = 100;

  profile.coins += reward;
  profile.lastDaily = today;

  saveProfiles();

  say(`🎁 @${username}, ежедневная награда: +${reward} монет! Баланс: ${profile.coins}.`);
}

// ==================================================
// МАГАЗИН
// ==================================================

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
  return username === CHANNEL || tags?.owner === true || tags?.mod === true || tags?.badges?.broadcaster === '1' || tags?.badges?.moderator === '1';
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
    const entry = rewardStore.recordRedemption(username, reward.id);
    say(`🎉 @${username}, заказ «${entry.rewardName}» принят! Списано ${entry.price} монет. Баланс: ${profile.coins}. Номер заказа #${entry.id}. Стример увидит заказ в журнале.`);
  } catch {
    profile.coins = oldCoins;
    if (!saveProfiles()) console.error('Не удалось восстановить баланс после сбоя магазина наград.');
    say(`@${username}, заказ не выполнен: журнал наград недоступен, списание отменено.`);
  }
}

function myRewardsCommand(username) {
  try {
    const entries = rewardStore.getRedemptions(username, 5);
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

  if (normalized === 'улучшенная') {
    rod = 'Улучшенная';
  } else if (normalized === 'золотая') {
    rod = 'Золотая';
  } else {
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

  profile.coins -= price;
  profile.rod = rod;

  saveProfiles();

  say(`🎣 @${username}, ты купил удочку «${rod}» за ${price} монет!`);
}

// ==================================================
// ПРОФИЛЬ И БАЛАНС
// ==================================================

function profileCommand(username) {
  const p = getProfile(username);

  say(`👤 @${username}: уровень ${p.level}, XP ${p.xp}/${p.level * 100}, монеты ${p.coins}, рыба ${p.fish}, редкая ${p.rareFish}, легендарная ${p.legendaryFish}, всего уловов ${p.totalCatches}, удочка ${p.rod}.`);
}

function balanceCommand(username) {
  const p = getProfile(username);

  say(`💰 @${username}, баланс: ${p.coins} монет. Уровень: ${p.level}. XP: ${p.xp}/${p.level * 100}.`);
}

function transferCommand(username, targetInput, amountInput) {
  const sender = String(username || '').toLowerCase();
  const recipient = String(targetInput || '').replace(/^@/, '').toLowerCase();
  const amountText = String(amountInput || '');
  if (!/^[a-z0-9_]{1,25}$/.test(recipient) || !/^\d{1,9}$/.test(amountText)) {
    say(`@${sender}, пример: !перевести viewer 100`);
    return;
  }
  const amount = Number(amountText);
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1000000) {
    say(`@${sender}, сумма должна быть от 1 до 1 000 000 монет.`);
    return;
  }
  if (sender === recipient) {
    say(`@${sender}, нельзя переводить монеты самому себе.`);
    return;
  }
  const from = getProfile(sender);
  const to = getProfile(recipient);
  if (from.coins < amount) {
    say(`@${sender}, недостаточно монет. Баланс: ${from.coins}.`);
    return;
  }
  const oldFrom = from.coins;
  const oldTo = to.coins;
  from.coins -= amount;
  to.coins += amount;
  if (!saveProfiles()) {
    from.coins = oldFrom;
    to.coins = oldTo;
    say(`@${sender}, не удалось сохранить перевод. Попробуй позже.`);
    return;
  }
  try {
    const entry = economyLedger.recordTransfer(sender, recipient, amount);
    say(`💸 @${sender} перевёл @${recipient} ${amount} монет. Новый баланс: ${from.coins}. Перевод №${entry.id}.`);
  } catch (error) {
    from.coins = oldFrom;
    to.coins = oldTo;
    if (!saveProfiles()) console.error('Не удалось откатить баланс после ошибки журнала экономики.');
    console.error('Не удалось записать перевод в журнал экономики.');
    say(`@${sender}, перевод не выполнен: журнал операций недоступен.`);
  }
}

function economyHistoryCommand(username) {
  const entries = economyLedger.getHistory(username, 5);
  if (!entries.length) {
    say(`@${username}, история переводов пока пуста.`);
    return;
  }
  const rows = entries.map(entry => {
    const sent = entry.from === username;
    const other = sent ? entry.to : entry.from;
    const direction = sent ? 'отправил' : 'получил';
    const date = new Date(entry.createdAt).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    return `#${entry.id} ${direction} ${entry.amount} @${other} (${date})`;
  });
  say(`📜 @${username}, последние операции: ${rows.join(' | ')}`);
}

// ==================================================
// РЕЙТИНГИ
// ==================================================

function topCommand() {
  const top = Object.entries(profiles)
    .map(([name, p]) => [name, normalizeProfile(p)])
    .sort((a, b) => b[1].coins - a[1].coins)
    .slice(0, 5);

  if (!top.length) {
    say('Пока нет игроков в рейтинге.');
    return;
  }

  const result = top.map(([name, p], i) =>
    `${i + 1}. ${name} — ${p.coins} монет`
  );

  say(`🏆 ТОП БОГАЧЕЙ: ${result.join(' | ')}`);
}


function levelTopCommand(){
 const top=Object.entries(profiles)
  .map(([name,p])=>[name,normalizeProfile(p)])
  .sort((a,b)=>b[1].level-a[1].level||b[1].xp-a[1].xp||b[1].coins-a[1].coins)
  .slice(0,5);
 if(!top.length){say('Пока нет зрителей в рейтинге уровней.');return;}
 const result=top.map(([name,p],i)=>`${i+1}. ${name} — ${p.level} ур. (${p.xp}/${p.level*100} XP)`);
 say(`⭐ ТОП УРОВНЕЙ: ${result.join(' | ')}`);
}

function fishTopCommand() {
  const top = Object.entries(profiles)
    .map(([name, p]) => [name, normalizeProfile(p)])
    .sort((a, b) => b[1].totalCatches - a[1].totalCatches)
    .slice(0, 5);

  if (!top.length) {
    say('Пока нет рыбаков в рейтинге.');
    return;
  }

  const result = top.map(([name, p], i) =>
    `${i + 1}. ${name} — ${p.totalCatches} уловов`
  );

  say(`🎣 ТОП РЫБАКОВ: ${result.join(' | ')}`);
}

// ==================================================
// ПЕРЕВОДЧИК
// ==================================================

async function publishTranslation(entry) {
  if (isShuttingDown) return;
  const output = chatMessage(entry);
  let sentToChat = false;
  if(!entry.managerOnly)sentToChat=await sendChat(output);
  metric('translations');sendStats();
  if (isShuttingDown) return;
  const event = { ...entry, sentToChat, chatText: output };
  if (process.connected && typeof process.send === 'function') {
    process.send({ type: 'translation', entry: event }, error => {
      if (error && !isShuttingDown) console.error('Не удалось передать перевод менеджеру.');
    });
  } else {
    console.log('[Перевод] ' + output);
  }
}
const translator = createTranslator({
  detectAll,
  request: createProviderRequester(axios,providerConfig,process.env.CGAMER_PROVIDER_KEY),
  fallbackRequest: ['mymemory','libretranslate','deepl'].includes(providerConfig.fallbackProvider)&&providerConfig.fallbackProvider!==providerConfig.translationProvider?createProviderRequester(axios,{...providerConfig,translationProvider:providerConfig.fallbackProvider},process.env.CGAMER_FALLBACK_KEY):undefined,
  onMetric:metric,
  publish: publishTranslation,
  initial: {
    ...JSON.parse(process.env.CGAMER_TRANSLATION||'{}'),
    translationEnabled: process.env.CGAMER_AUTO_TRANSLATE === 'true',
    translationTarget: process.env.CGAMER_TRANSLATION_TARGET
  }
});
if (process.connected) {
  process.on('message', message => {
    if (message?.type === 'platform-chat-message' && message.entry) {
      const entry=message.entry;
      void replyContext.run({platform:entry.platform,connectionId:entry.connectionId},()=>chatCommandEngine.handle(entry))
        .catch(()=>console.error('Ошибка обработки сообщения общего чата.'));
    }
    if (message?.type === 'platform-chat-send-result') {
      const requestId = String(message.requestId || '');
      const finish = pendingPlatformSends.get(requestId);
      if (finish) { pendingPlatformSends.delete(requestId); finish(message.ok === true); }
    }
    if (message?.type === 'runtime-settings') runtime=normalizeRuntime(message.settings);
    if (message?.type === 'automation-settings') automation.configure(message.settings||{});
    if (message?.type === 'shutdown') shutdown('manager stop');
    if (message?.type === 'translation-settings') {
      const config = translator.configure(message.settings || {});
      console.log('Автоперевод: ' + (config.translationEnabled ? 'включён (' + config.translationTarget + ')' : 'выключен'));
    }
  });
  process.on('disconnect', () => {
    for (const [requestId, finish] of pendingPlatformSends) {
      pendingPlatformSends.delete(requestId);
      finish(false);
    }
    shutdown('manager disconnected');
  });
}

const manualTranslateUsers = new Map();
function allowManualTranslation(username, message) {
  if (!validText(message)) {
    say(`@${username}, текст слишком длинный или пустой. Максимум ${MAX_TRANSLATE_LENGTH} байт UTF-8.`);
    return false;
  }
  const now = Date.now();
  if (now - (manualTranslateUsers.get(username) || 0) < MANUAL_TRANSLATE_COOLDOWN) {
    say(`@${username}, подожди немного перед следующим переводом.`);
    return false;
  }
  for (const [user, time] of manualTranslateUsers) {
    if (now - time >= MANUAL_TRANSLATE_COOLDOWN) manualTranslateUsers.delete(user);
    else break;
  }
  if (manualTranslateUsers.size >= 5000) manualTranslateUsers.delete(manualTranslateUsers.keys().next().value);
  manualTranslateUsers.set(username, now);
  return true;
}

async function manualTranslateCommand(username, message) {
  if (!allowManualTranslation(username, message)) return;
  if (!await translator.manual(username, message, 'auto', 'ru')) {
    say(`@${username}, язык не определён или перевод временно недоступен. Попробуй написать более длинную фразу.`);
  }
}

async function translateFromRussianCommand(username, language, message) {
  const lang = languageCode(language);
  if (!lang) {
    say(`@${username}, не удалось распознать поддерживаемый язык.`);
    return;
  }
  if (!allowManualTranslation(username, message)) return;
  if (!await translator.manual(username, message, 'ru', lang)) {
    say(`@${username}, перевод временно недоступен.`);
  }
}

// ==================================================
// ВАЛЮТЫ ЦБ РФ
// ==================================================

const currencyNames = {
  'доллар': 'USD',
  'долларов': 'USD',
  'доллара': 'USD',
  'доллар сша': 'USD',
  'usd': 'USD',
  'евро': 'EUR',
  'eur': 'EUR',
  'фунт': 'GBP',
  'фунтов': 'GBP',
  'фунта': 'GBP',
  'gbp': 'GBP',
  'юань': 'CNY',
  'юаней': 'CNY',
  'юаня': 'CNY',
  'cny': 'CNY',
  'лира': 'TRY',
  'лир': 'TRY',
  'лиры': 'TRY',
  'try': 'TRY',
  'тенге': 'KZT',
  'kzt': 'KZT',
  'дирхам': 'AED',
  'aed': 'AED',
  'иена': 'JPY',
  'иен': 'JPY',
  'jpy': 'JPY',
  'франк': 'CHF',
  'chf': 'CHF'
};

function getCurrencyCode(currency) {
  const value = cleanText(currency).toLowerCase();
  return currencyNames[value] || value.toUpperCase();
}

let currencyCache = null;
let currencyCacheTime = 0;

async function getCurrencyRates() {
  if (
    currencyCache &&
    Date.now() - currencyCacheTime < 10 * 60 * 1000
  ) {
    return currencyCache;
  }

  const response = await axios.get(
    'https://www.cbr-xml-daily.ru/daily_json.js',
    {
      timeout: 10000
    }
  );

  currencyCache = response.data.Valute;
  currencyCacheTime = Date.now();

  return currencyCache;
}

async function currencyCommand(username, currency) {
  const code = getCurrencyCode(currency);

  try {
    const rates = await getCurrencyRates();
    const item = rates[code];

    if (!item) {
      say(`@${username}, валюта ${code} не найдена в данных ЦБ РФ.`);
      return;
    }

    const rate = item.Value / item.Nominal;

    say(`💱 ${item.Name}: ${rate.toFixed(2)} RUB за 1 ${code}. По данным ЦБ РФ.`);

  } catch (error) {
    console.error('Ошибка курса валют:', 'Сервис недоступен.');
    say('Не удалось получить курс валют.');
  }
}

async function convertCommand(username, amount, currency) {
  const value = Number(String(amount).replace(',', '.'));
  const code = getCurrencyCode(currency);

  if (
    !Number.isFinite(value) ||
    value <= 0 ||
    value > 1000000000
  ) {
    say(`@${username}, укажи корректную сумму.`);
    return;
  }

  try {
    const rates = await getCurrencyRates();
    const item = rates[code];

    if (!item) {
      say(`@${username}, валюта ${code} не найдена в данных ЦБ РФ.`);
      return;
    }

    const rate = item.Value / item.Nominal;
    const result = value * rate;

    say(`💰 ${formatNumber(value)} ${code} ≈ ${result.toFixed(2)} RUB. По данным ЦБ РФ.`);

  } catch (error) {
    console.error('Ошибка конвертации:', 'Сервис недоступен.');
    say('Не удалось выполнить конвертацию.');
  }
}

// ==================================================
// ПОГОДА
// ==================================================

async function weatherCommand(username, city) {
  city = cleanText(city);

  if (!city) {
    say(`@${username}, напиши город. Пример: !погода Москва`);
    return;
  }

  try {
    const response = await axios.get(
      `https://wttr.in/${encodeURIComponent(city)}`,
      {
        params: {
          format: 'j1',
          lang: 'ru'
        },
        timeout: 12000
      }
    );

    const current = response.data.current_condition?.[0];

    if (!current) {
      throw new Error('Нет данных о погоде');
    }

    const description =
      current.lang_ru?.[0]?.value ||
      current.weatherDesc?.[0]?.value ||
      'Нет описания';

    say(`🌤️ ${city}: ${description}, температура ${current.temp_C}°C, ощущается как ${current.FeelsLikeC}°C, влажность ${current.humidity}%, ветер ${current.windspeedKmph} км/ч.`);

  } catch (error) {
    console.error('Ошибка погоды:', 'Сервис недоступен.');
    say(`@${username}, не удалось получить погоду для ${city}.`);
  }
}

// ==================================================
// ЧАСОВЫЕ ПОЯСА
// ==================================================

const cityTimeZones = {
  'москва': 'Europe/Moscow',
  'санкт-петербург': 'Europe/Moscow',
  'петербург': 'Europe/Moscow',
  'мурманск': 'Europe/Moscow',
  'архангельск': 'Europe/Moscow',
  'воронеж': 'Europe/Moscow',
  'ростов-на-дону': 'Europe/Moscow',
  'краснодар': 'Europe/Moscow',
  'сочи': 'Europe/Moscow',
  'волгоград': 'Europe/Volgograd',
  'самара': 'Europe/Samara',
  'ижевск': 'Europe/Samara',
  'ульяновск': 'Europe/Ulyanovsk',
  'саратов': 'Europe/Saratov',
  'астрахань': 'Europe/Astrakhan',
  'казань': 'Europe/Moscow',
  'набережные челны': 'Europe/Moscow',
  'киров': 'Europe/Kirov',
  'екатеринбург': 'Asia/Yekaterinburg',
  'челябинск': 'Asia/Yekaterinburg',
  'уфа': 'Asia/Yekaterinburg',
  'тюмень': 'Asia/Yekaterinburg',
  'ханты-мансийск': 'Asia/Yekaterinburg',
  'сургут': 'Asia/Yekaterinburg',
  'пермь': 'Asia/Yekaterinburg',
  'омск': 'Asia/Omsk',
  'барнаул': 'Asia/Barnaul',
  'кемерово': 'Asia/Novokuznetsk',
  'томск': 'Asia/Tomsk',
  'новосибирск': 'Asia/Novosibirsk',
  'красноярск': 'Asia/Krasnoyarsk',
  'иркутск': 'Asia/Irkutsk',
  'улан-удэ': 'Asia/Irkutsk',
  'чита': 'Asia/Chita',
  'якутск': 'Asia/Yakutsk',
  'владивосток': 'Asia/Vladivostok',
  'хабаровск': 'Asia/Vladivostok',
  'южно-сахалинск': 'Asia/Sakhalin',
  'магадан': 'Asia/Magadan',
  'камчатка': 'Asia/Kamchatka',
  'петропавловск-камчатский': 'Asia/Kamchatka',
  'калининград': 'Europe/Kaliningrad',

  'минск': 'Europe/Minsk',
  'киев': 'Europe/Kyiv',
  'варшава': 'Europe/Warsaw',
  'берлин': 'Europe/Berlin',
  'лондон': 'Europe/London',
  'амстердам': 'Europe/Amsterdam',
  'брюссель': 'Europe/Brussels',
  'лиссабон': 'Europe/Lisbon',
  'прага': 'Europe/Prague',
  'вена': 'Europe/Vienna',
  'цюрих': 'Europe/Zurich',
  'стокгольм': 'Europe/Stockholm',
  'хельсинки': 'Europe/Helsinki',
  'афины': 'Europe/Athens',
  'париж': 'Europe/Paris',
  'рим': 'Europe/Rome',
  'мадрид': 'Europe/Madrid',
  'стамбул': 'Europe/Istanbul',

  'нью-йорк': 'America/New_York',
  'лос-анджелес': 'America/Los_Angeles',
  'чикаго': 'America/Chicago',
  'торонто': 'America/Toronto',
  'ванкувер': 'America/Vancouver',
  'монреаль': 'America/Toronto',
  'мехико': 'America/Mexico_City',
  'сан-паулу': 'America/Sao_Paulo',
  'буэнос-айрес': 'America/Argentina/Buenos_Aires',

  'дубай': 'Asia/Dubai',
  'доха': 'Asia/Qatar',
  'эр-рияд': 'Asia/Riyadh',
  'дели': 'Asia/Kolkata',
  'мумбаи': 'Asia/Kolkata',
  'джакарта': 'Asia/Jakarta',
  'гонконг': 'Asia/Hong_Kong',
  'тайбэй': 'Asia/Taipei',
  'манила': 'Asia/Manila',
  'перт': 'Australia/Perth',
  'сидней': 'Australia/Sydney',
  'мельбурн': 'Australia/Melbourne',
  'токио': 'Asia/Tokyo',
  'пекин': 'Asia/Shanghai',
  'шанхай': 'Asia/Shanghai',
  'сеул': 'Asia/Seoul',
  'бангкок': 'Asia/Bangkok',
  'сингапур': 'Asia/Singapore',
  'алматы': 'Asia/Almaty',
  'астана': 'Asia/Almaty',
  'ташкент': 'Asia/Tashkent'
};

// ==================================================
// ВРЕМЯ
// ==================================================

function timeCommand(username, city) {
  city = cleanText(city);

  if (!city) {
    say(`@${username}, укажи город. Пример: !время Москва`);
    return;
  }

  const key = city.toLowerCase();
  const timeZone = cityTimeZones[key];

  if (!timeZone) {
    say(`@${username}, город пока отсутствует в списке часовых поясов.`);
    return;
  }

  try {
    const now = new Date();

    const time = new Intl.DateTimeFormat('ru-RU', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    }).format(now);

    const date = new Intl.DateTimeFormat('ru-RU', {
      timeZone,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }).format(now);

    say(`🕒 ${city}: ${time}, ${date}.`);

  } catch (error) {
    console.error('Ошибка времени:', 'Сервис недоступен.');
    say('Не удалось определить время.');
  }
}

// ==================================================
// ПОМОЩЬ
// ==================================================

function helpCommand() {
  say('📚 Команды: '+COMMAND_GROUPS.filter(group=>commandPolicy(group[0],runtime).enabled).map(group=>group[0]).join(', ')+'. Награды: !награды, !заказать номер, !моинаграды. Модераторы: !добавитьнаграду цена название, !удалитьнаграду номер.');
}

// ==================================================
// ЗАЩИТА ОТ СПАМА
// ==================================================

const commandCooldowns = new Map();

function isOnCooldown(username, command, cooldown = COMMAND_COOLDOWN) {
  const key = `${username}:${command}`;
  const now = Date.now();
  const last = commandCooldowns.get(key) || 0;

  if (now - last < cooldown) {
    return true;
  }

  commandCooldowns.set(key, now);

  if (commandCooldowns.size > 5000) {
    for (const [oldKey, timestamp] of commandCooldowns) {
      if (now - timestamp > 60 * 60 * 1000) {
        commandCooldowns.delete(oldKey);
      }
    }
  }

  while(commandCooldowns.size>5000)commandCooldowns.delete(commandCooldowns.keys().next().value);
  return false;
}

// ==================================================
// ОБРАБОТКА СООБЩЕНИЙ
// ==================================================

// Командный движок принимает нормализованные сообщения; Twitch остаётся транспортным адаптером.
const { createChatCommandEngine } = require('./chat-command-engine');

function chatTags(message) {
  return {
    username: message.username,
    owner: message.roles.owner === true || message.roles.broadcaster === true,
    mod: message.roles.moderator,
    badges: {
      moderator: message.roles.moderator ? '1' : undefined,
      broadcaster: message.roles.broadcaster ? '1' : undefined,
      subscriber: message.roles.subscriber ? '1' : undefined
    }
  };
}

async function dispatchChatCommand({ username, command, args, roles }) {
  const tags = chatTags({ username, roles });
  try {
  switch (command) {
    case '!помощь':
    case '!help':
      helpCommand();
      break;

    case '!профиль':
    case '!profile':
      profileCommand(username);
      break;

    case '!баланс':
    case '!balance':
      balanceCommand(username);
      break;

    case '!перевести':
    case '!pay':
      if (args.length < 2) {
        say(`@${username}, пример: !перевести viewer 100`);
      } else {
        transferCommand(username, args[0], args[1]);
      }
      break;

    case '!история':
    case '!history':
      economyHistoryCommand(username);
      break;

    case '!рыбалка':
    case '!рыба':
    case '!fish':
      fishCommand(username);
      break;

    case '!ежедневно':
    case '!daily':
      dailyCommand(username);
      break;

    case '!магазин':
    case '!shop':
      shopCommand();
      break;

    case '!награды':
    case '!rewards':
      rewardListCommand(username);
      break;

    case '!добавитьнаграду':
    case '!addreward':
      addRewardCommand(username, tags, args);
      break;

    case '!удалитьнаграду':
    case '!delreward':
      removeRewardCommand(username, tags, args[0]);
      break;

    case '!заказать':
    case '!redeem':
      redeemRewardCommand(username, args[0]);
      break;

    case '!моинаграды':
    case '!myrewards':
      myRewardsCommand(username);
      break;

    case '!купить':
    case '!buy':
      if (!args[0]) {
        say(`@${username}, напиши !купить улучшенная или !купить золотая.`);
      } else {
        buyRodCommand(username, args.join(' '));
      }
      break;

    case '!топ':
    case '!top':
      topCommand();
      break;

    case '!топуровней':
    case '!leveltop':
      levelTopCommand();
      break;

    case '!топрыбаки':
    case '!fishtop':
      fishTopCommand();
      break;

    case '!погода':
    case '!weather':
      await weatherCommand(username, args.join(' '));
      break;

    case '!время':
    case '!time':
      timeCommand(username, args.join(' '));
      break;

    case '!курс':
    case '!rate':
      if (!args[0]) {
        say(`@${username}, пример: !курс USD`);
      } else {
        await currencyCommand(username, args[0]);
      }
      break;

    case '!конверт':
    case '!money':
      if (args.length < 2) {
        say(`@${username}, пример: !конверт 100 USD`);
      } else {
        await convertCommand(username, args[0], args[1]);
      }
      break;

    case '!перевод':
    case '!translate':
      if (!args.length) {
        say(`@${username}, пример: !перевод Hello, how are you?`);
      } else {
        await manualTranslateCommand(username, args.join(' '));
      }
      break;

    case '!на':
      if (args.length < 2) {
        say(`@${username}, пример: !на английский Привет, как дела?`);
      } else {
        const parsed = parseLanguageAndText(args);

        if (!parsed || !parsed.message) {
          say(`@${username}, пример: !на английский язык Привет, как дела?`);
        } else {
          await translateFromRussianCommand(
            username,
            parsed.language,
            parsed.message
          );
        }
      }
      break;

    default:
      break;
  }

  } catch (error) {
    console.error("Не удалось выполнить команду.");
  }
}

const chatCommandEngine = createChatCommandEngine({
  ignoredUsers: [...IGNORED_USERS, BOT_USERNAME],
  moderate: message => automation.chat(message.username, message.text, chatTags(message)),
  onChat: message => {
    metric('messages');
    if (!participantNames.has(message.username)) {
      participantNames.add(message.username);
      if (participantNames.size > 50000) participantNames.delete(participantNames.values().next().value);
      stats.participants = participantNames.size;
    }
    if (message.platform === 'twitch' && process.connected) process.send({
      type: 'chat',
      entry: { username: message.username, text: message.text, channel: message.channel }
    }, () => {});
  },
  onOrdinaryMessage: message => {
    awardChatXP(message.username);
    translator.auto({
      username: message.username,
      text: message.text,
      tags: chatTags(message),
      self: false
    }).catch(() => console.error('Ошибка автоперевода.'));
  },
  beforeCommand: (message, command, args) =>
    automation.command(command, message.username, chatTags(message), args),
  policyFor: command => commandPolicy(command, runtime),
  permits: (key, message) => automation.permits(key, chatTags(message), message.username),
  isOnCooldown,
  onMetric: metric,
  onCommand: dispatchChatCommand
});

client.on('message', (channel, tags, message, self) => {
  if (self || isShuttingDown) return;
  const username = String(tags.username || '').toLowerCase();
  const text = cleanText(message);
  if (!username || !text || text.length > 500) return;
  if (String(channel).toLowerCase() !== TWITCH_CHANNEL.toLowerCase()) return;

  void chatCommandEngine.handle({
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
  }).catch(() => console.error('Ошибка обработки сообщения Twitch.'));
});

// ==================================================
// ЗАПУСК
// ==================================================

loadProfiles();

function connectionEvent(state,detail={}) {
 if(process.connected)process.send({type:'connection',state,detail},()=>{});
 automation.setOnline(state==='connected'&&roomJoined);
 if(state==='reconnecting')metric('reconnects');
 if(state!=='connected'){stats.latency=null;roomJoined=false;}
 if(process.connected)process.send({type:'room-status',joined:roomJoined},()=>{});
 sendStats();
 if(state==='reconnecting')console.log('Переподключение Twitch через '+Math.round(detail.delay/1000)+' сек., попытка '+detail.attempt);
 if(state==='auth-error')console.error('Ошибка авторизации Twitch: проверка Access Token не пройдена. Открой настройки менеджера и нажми «Проверить токен» для причины. Повторные попытки остановлены.');
}
async function connectTwitch(){
 const validation=await validateTwitchToken(axios,OAUTH,BOT_USERNAME);
 if(validation.invalid){console.error('Проверка Twitch OAuth: '+validation.message);reconnect.authFailed();return;}
 if(!validation.ok)throw Error(validation.message||'Не удалось проверить Twitch OAuth из-за сетевой ошибки.');
 if(isShuttingDown)return;
 if (!eventSubClient && EVENTSUB_OAUTH) {
  const eventValidation=await validateTwitchToken(axios,EVENTSUB_OAUTH,CHANNEL,['channel:read:subscriptions','bits:read','moderator:read:followers']);
  if(eventValidation.ok&&eventValidation.userId){
   const requiredScopes=['channel:read:subscriptions','bits:read','moderator:read:followers'];
   const missing=requiredScopes.filter(scope=>!eventValidation.scopes?.includes(scope));
   if(!missing.length){
    eventSubClient=createEventSubClient({axios,token:EVENTSUB_OAUTH,clientId:TWITCH_CLIENT_ID,broadcasterId:eventValidation.userId,
     onEvent:publishTwitchEvent,
     onStatus:status=>{eventSubActive=status==='ready';if(status==='ready')console.log('Twitch EventSub подключён от имени владельца канала.');},
     onError:error=>console.error('Twitch EventSub:',error.message)});
    eventSubClient.start();
   }else console.log('EventSub не запущен: у аккаунта владельца канала отсутствуют разрешения '+missing.join(', ')+'.');
  }else console.log('EventSub не запущен: отдельно подключи аккаунт владельца канала '+CHANNEL+'. IRC чат-бот продолжит работать.');
 }else if(!eventSubClient)console.log('EventSub ожидает отдельную авторизацию владельца канала в настройках менеджера. IRC чат-бот продолжает работу.');
 const state=client.readyState?.();
 if(state==='OPEN'||state==='CONNECTING')return;
 let timer;
 try{
  await Promise.race([client.connect(),new Promise((_,reject)=>{timer=setTimeout(()=>{
   try{client.ws?.terminate?.();}catch{}
   reject(new Error('Connection timeout'));
  },20000);})]);
 }finally{clearTimeout(timer);}
}
const reconnect = createReconnectController({connect:connectTwitch,emit:connectionEvent,enabled:runtime.autoReconnect});
const authError = reason=>/login authentication failed|improperly formatted auth|invalid nick|invalid oauth|authentication failed|login unsuccessful|error logging in/i.test(String(reason||''));
client.on('connected', (address, port) => {
  reconnect.connected();
  console.log(`Подключено к Twitch: ${address}:${port}`);
  console.log(`Бот работает в канале ${CHANNEL}`);
});

client.on('join',(channel,username,self)=>{if(self&&String(channel).toLowerCase()===TWITCH_CHANNEL.toLowerCase()){roomJoined=true;automation.setOnline(true);if(process.connected)process.send({type:'room-status',joined:true},()=>{});}});
client.on('part',(channel,username,self)=>{if(self&&String(channel).toLowerCase()===TWITCH_CHANNEL.toLowerCase()){roomJoined=false;automation.setOnline(false);if(process.connected)process.send({type:'room-status',joined:false},()=>{});}});
client.on('disconnected', reason => {
  console.log('Отключение от Twitch:', authError(reason)?'Ошибка авторизации':'соединение потеряно');
  if(authError(reason))reconnect.authFailed();else reconnect.disconnected(String(reason)==='Connection closed.'?'server-reconnect':'offline');
});

client.on('notice', (channel, msgid, message) => {
  if(authError(message))reconnect.authFailed();
  console.log('Twitch notice:', msgid);
});

client.on('error', error => {
  console.error('Ошибка Twitch: соединение или протокол.');
  if(authError(error))reconnect.authFailed();
});

client.on('pong', latency=>{if(Number.isFinite(latency))stats.latency=Math.round(latency*1000);sendStats();});
const authTimer=setInterval(async()=>{
 if(isShuttingDown)return;
 const validation=await validateTwitchToken(axios,OAUTH,BOT_USERNAME);
 if(validation.invalid){console.error('Токен Twitch больше не действителен: '+validation.message);reconnect.authFailed();if(client.readyState?.()==='OPEN'){try{await client.disconnect();}catch{}}}
},3600000);authTimer.unref();
void reconnect.start();

// ==================================================
// ЗАВЕРШЕНИЕ РАБОТЫ
// ==================================================

function shutdown(signal) {
  if (isShuttingDown) return;

  isShuttingDown = true;
  reconnect.stop();eventSubClient?.stop();eventSubClient=null;eventSubActive=false;clearInterval(authTimer);clearInterval(statsTimer);clearInterval(automationTimer);for(const job of outQueue.splice(0))job.done(false);

  console.log(`Получен ${signal}. Сохраняю данные и отключаю бота...`);

  saveProfiles();

  // Завершаем ожидающие переводы.
  translator.stop();

  const forceExit = setTimeout(() => {
    process.exit(1);
  }, 10000);

  forceExit.unref();

  Promise.resolve()
    .then(() => {
      const socketState=client.readyState?.();
      if(socketState==='OPEN')return client.disconnect();
      // Не вызываем disconnect для сокета, который не открывался или уже закрывается.
      return undefined;
    })
    .catch(error => {
      console.error('Ошибка отключения Twitch:', error?.message||'неизвестная ошибка');
    })
    .finally(() => {
      server.close(() => {
        clearTimeout(forceExit);
        process.exit(signal==='uncaughtException'?1:0);
      });

      setTimeout(() => {
        process.exit(signal==='uncaughtException'?1:0);
      }, 1500).unref();
    });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

process.on('uncaughtException', error => {
  console.error('Критическая ошибка:', error?.name || 'Error');
  shutdown('uncaughtException');
});

process.on('unhandledRejection', reason => {
  console.error('Необработанная ошибка Promise:', reason?.name || 'Error');
  shutdown('uncaughtException');
});
