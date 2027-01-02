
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
const EVENTSUB_USERNAME = String(process.env.TWITCH_EVENTSUB_USERNAME || CHANNEL).trim().toLowerCase();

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
let fishingStatsSnapshot = null;
let chatWatchTracker = null;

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

const fishingOverlayClients = new Set();

function publishFishingOverlay(eventName, payload) {
  const frame = `event: ${eventName}\\ndata: ${JSON.stringify(payload)}\\n\\n`;
  for (const response of fishingOverlayClients) {
    try { response.write(frame); } catch { fishingOverlayClients.delete(response); }
  }
}

const server = http.createServer((req, res) => {
  const requestPath = String(req.url || '').split('?')[0];
  if (requestPath === '/' || requestPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('cgamer_bot is online');
    return;
  }

  if (requestPath === '/overlay' || requestPath === '/overlay/') {
    const appRoot = fs.existsSync(path.join(__dirname, 'renderer')) ? __dirname : path.resolve(__dirname, '..');
    const overlayFile = path.join(appRoot, 'renderer', 'cgamer-fishing-overlay.html');
    try {
      const overlay = fs.readFileSync(overlayFile);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(overlay);
    } catch {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('CGamer Fishing overlay file is missing. Update or rebuild CGamer Bot Manager.');
    }
    return;
  }

  if (requestPath === '/overlay/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    res.write(': CGamer Fishing overlay connected\\n\\n');
    fishingOverlayClients.add(res);
    req.on('close', () => fishingOverlayClients.delete(res));
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

server.on('error', error => {
  console.error('Ошибка HTTP-сервера:', error.message);
});

server.listen(PORT, HOST, () => {
  const address = server.address();
  const activePort = address && address.port ? address.port : PORT;
  console.log(`HTTP-сервер запущен на ${HOST}:${activePort}`);
  console.log(`OBS Browser Source для CGamer Fishing: http://127.0.0.1:${activePort}/overlay`);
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
function sendTwitchChatDirect(message){
 const text=cleanText(message).replace(/[\r\x00-\x1f]/g,' ');
 if(!text||/^[!/]/.test(text)||isShuttingDown||outQueue.length>=12)return Promise.resolve(false);
 let bounded='';for(const ch of text){if(Buffer.byteLength(bounded+ch,'utf8')>450)break;bounded+=ch;}
 return new Promise(done=>{outQueue.push({text:bounded,done,at:Date.now()});void drainOutput();});
}
function sendChat(message){
 const text=cleanText(message).replace(/[\r\x00-\x1f]/g,' ');
 const target=replyContext.getStore();
 if(target?.connectionId){
  if(!text||/^[!/]/.test(text)||isShuttingDown||!process.connected)return Promise.resolve(false);
  let bounded='';for(const ch of text){if(Buffer.byteLength(bounded+ch,'utf8')>450)break;bounded+=ch;}
  return requestPlatformSend(target.connectionId,bounded);
 }
 return sendTwitchChatDirect(text);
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

    // Preserve legacy records while creating a namespaced Twitch copy once.
    for (const username of Object.keys(profiles)) {
      profiles[username] = normalizeProfile(profiles[username]);
      if (!username.startsWith('@v1:') && /^[a-z0-9_]{1,70}$/i.test(username)) {
        const twitchKey = profileStorageKey(username, 'twitch:twitch:primary');
        if (!Object.prototype.hasOwnProperty.call(profiles, twitchKey)) profiles[twitchKey] = { ...profiles[username] };
      }
    }
    if (process.env.CGAMER_PLATFORM_RUNTIME_BRIDGE === 'true' && !saveProfiles()) console.error('Не удалось сохранить миграцию профилей Twitch; исходные профили оставлены в памяти.');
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

function currentProfileScope() {
  const target = replyContext.getStore();
  if (!target?.platform || !target?.connectionId) return 'legacy';
  return `${String(target.platform).toLowerCase()}:${String(target.connectionId).toLowerCase()}`;
}

function profileStorageKey(username, scope = currentProfileScope()) {
  const name = cleanText(username).toLowerCase();
  return scope === 'legacy' ? name : `@v1:${scope}:${name}`;
}

function getProfilesForCurrentScope() {
  const scope = currentProfileScope();
  const prefix = scope === 'legacy' ? '' : `@v1:${scope}:`;
  const result = Object.create(null);
  for (const [key, profile] of Object.entries(profiles)) {
    if (scope === 'legacy') {
      if (!key.startsWith('@v1:')) result[key] = profile;
    } else if (key.startsWith(prefix)) result[key.slice(prefix.length)] = profile;
  }
  return result;
}

function getProfile(username) {
  const name = cleanText(username).toLowerCase();
  if (!name) throw new Error('Не удалось определить пользователя.');
  const key = profileStorageKey(name);
  if (!Object.prototype.hasOwnProperty.call(profiles, key)) {
    profiles[key] = createProfile();
    saveProfiles();
  }
  profiles[key] = normalizeProfile(profiles[key]);
  return profiles[key];
}

// ==================================================
// ОПЫТ И УРОВНИ
// ==================================================


const CHAT_XP_AMOUNT=5;
const CHAT_XP_COOLDOWN=60*1000;
const chatXpCooldowns=new Map();
function awardChatXP(username,now=Date.now()){
 const cooldownKey = `${currentProfileScope()}:${String(username).toLowerCase()}`;
 const last=chatXpCooldowns.get(cooldownKey)||0;
 if(now-last<CHAT_XP_COOLDOWN)return false;
 chatXpCooldowns.set(cooldownKey,now);
 if(chatXpCooldowns.size>10000){
  for(const [key,time] of chatXpCooldowns)if(now-time>=CHAT_XP_COOLDOWN)chatXpCooldowns.delete(key);
  while(chatXpCooldowns.size>10000)chatXpCooldowns.delete(chatXpCooldowns.keys().next().value);
 }
 addXP(username,CHAT_XP_AMOUNT);
 return true;
}

function addXP(username, amount) {
  const profile = getProfile(username);
  const xpAmount = Math.max(0, Math.floor(safeNumber(amount)));

  if (!xpAmount) return;

  const previousXP = profile.xp;
  const previousLevel = profile.level;
  profile.xp += xpAmount;

  let leveledUp = false;

  while (profile.xp >= profile.level * 100) {
    profile.xp -= profile.level * 100;
    profile.level++;
    leveledUp = true;
  }

  if (!saveProfiles()) {
    profile.xp = previousXP;
    profile.level = previousLevel;
    return false;
  }

  if (leveledUp) {
    say(`🎉 @${username}, новый уровень! Теперь у тебя ${profile.level}-й уровень!`);
  }
  return true;
}

// ==================================================
// РЫБА И УДОЧКИ
// ==================================================

// Рыбалка и магазин наград вынесены в отдельный модуль.
const { createGameRewardCommands } = require('./chat-game-reward-commands');
const {
  fishCommand, dailyCommand, shopCommand, rewardListCommand, addRewardCommand,
  removeRewardCommand, redeemRewardCommand, myRewardsCommand, buyRodCommand
} = createGameRewardCommands({
  getProfile, addXP, saveProfiles, rewardStore, say, channel: CHANNEL, cleanText,
  getScope: currentProfileScope, publishFishingOverlay
});

// Команды экономики вынесены в отдельный модуль; зависимости передаются явно.
const { createEconomyCommands } = require('./chat-economy-commands');
const {
  profileCommand, balanceCommand, transferCommand, economyHistoryCommand
} = createEconomyCommands({ getProfile, saveProfiles, economyLedger, say, getScope: currentProfileScope });

// РЕЙТИНГИ
// ==================================================

// Команды рейтингов вынесены в отдельный модуль.
const { createChatRankingCommands } = require('./chat-ranking-commands');
const { topCommand, levelTopCommand } = createChatRankingCommands({
  getProfiles: getProfilesForCurrentScope, normalizeProfile, say
});
const { createFishingChatCommands } = require('./fishing-chat-commands');
const { FISHING_COMMANDS } = require('./fishing-game/game-engine');
const { fishStatsCommand, fishDexCommand, fishTopCommand, fishRecentCommand, fishTournamentCommand } = createFishingChatCommands({
  getStats: () => fishingStatsSnapshot, say
});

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
  const source = replyContext.getStore();
  const event = { ...entry, platform: source?.platform || 'twitch', connectionId: source?.connectionId || 'twitch:primary', sentToChat, chatText: output };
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
    if(message?.type==='studio-game-result'){
      const finish=pendingStudioGames.get(String(message.id||''));
      if(finish){pendingStudioGames.delete(String(message.id));finish(message.reply||null);}
      return;
    }
    if (message?.type === 'viewer-history-result') {
      const finish = pendingViewerHistory.get(String(message.requestId || ''));
      if (finish) { pendingViewerHistory.delete(String(message.requestId)); finish(message.history || null); }
      return;
    }
    if (message?.type === 'fishing-stats-updated' && message.stats && typeof message.stats === 'object') { fishingStatsSnapshot = message.stats; return; }
    if (message?.type === 'platform-chat-message' && message.entry) {
      const entry=message.entry;
      void replyContext.run({platform:entry.platform,connectionId:entry.connectionId},()=>chatCommandEngine.handle(entry))
        .catch(()=>console.error('Ошибка обработки сообщения общего чата.'));
    }
    if (message?.type === 'twitch-platform-send') {
      const requestId=String(message.requestId||'');
      if(!/^[0-9]{1,40}$/.test(requestId))return;
      void sendTwitchChatDirect(message.text)
        .then(ok=>{if(process.connected)process.send({type:'twitch-platform-send-result',requestId,ok:ok===true},()=>{});})
        .catch(()=>{if(process.connected)process.send({type:'twitch-platform-send-result',requestId,ok:false},()=>{});});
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

const { createTranslationCommands } = require('./chat-translation-commands');
const { manualTranslateCommand, translateFromRussianCommand } = createTranslationCommands({
  translator, say, validText, MAX_TRANSLATE_LENGTH, languageCode,
  getScope: currentProfileScope
});

// ==================================================
// ВАЛЮТЫ ЦБ РФ
// ==================================================

// Погода, часовые пояса и курсы валют вынесены в отдельный модуль.
const { createUtilityCommands } = require('./chat-utility-commands');
const { currencyCommand, convertCommand, weatherCommand, timeCommand } = createUtilityCommands({
  axios, say, cleanText, formatNumber
});
const { createRandomEventCommands } = require('./chat-random-events');
const { luckCommand, rouletteCommand, fortuneCommand, duelCommand, skufCommand, biteCommand } = createRandomEventCommands({ say, botUsername: BOT_USERNAME });
const { createViewerStatCommand, createTwitchFollowLookup } = require('./chat-viewer-stat');
const pendingViewerHistory = new Map();
let viewerHistorySequence = 0;
function getViewerHistory(channel, username) {
  if (!process.connected) return Promise.resolve(null);
  return new Promise(resolve => {
    const requestId = String(++viewerHistorySequence);
    const timer = setTimeout(() => { pendingViewerHistory.delete(requestId); resolve(null); }, 2500);
    pendingViewerHistory.set(requestId, value => { clearTimeout(timer); resolve(value); });
    process.send({ type: 'viewer-history-request', requestId, channel, username }, () => {});
  });
}
const viewerStatCommand = createViewerStatCommand({
  say, getHistory: getViewerHistory,
  getFollow: createTwitchFollowLookup({ axios, clientId: TWITCH_CLIENT_ID, token: EVENTSUB_OAUTH })
});
const pendingStudioGames=new Map();
let studioGameSequence=0;
async function studioGameCommand(command,username,platform,args){
 if(!process.connected){say('@'+username+', студия недоступна.');return;}
 const reply=await new Promise(resolve=>{
  const id=String(++studioGameSequence),timer=setTimeout(()=>{pendingStudioGames.delete(id);resolve(null);},3000);
  pendingStudioGames.set(id,value=>{clearTimeout(timer);resolve(value);});
  process.send({type:'studio-game-request',id,command,username,platform,args:args.slice(0,2)},()=>{});
 });
 say(reply||'@'+username+', студия временно недоступна.');
}

// ==================================================
// ПОМОЩЬ
// ==================================================

function helpCommand() {
  say('📚 Команды: '+COMMAND_GROUPS.filter(group=>commandPolicy(group[0],runtime).enabled).map(group=>group[0]).join(', ')+'. Игровая рыбалка: '+FISHING_COMMANDS.join(', ')+'. Награды: !награды, !заказать номер, !моинаграды. Модераторы: !добавитьнаграду цена название, !удалитьнаграду номер.');
}

// ==================================================
// ЗАЩИТА ОТ СПАМА
// ==================================================

const { createCommandCooldowns } = require('./chat-command-cooldowns');
const commandCooldowns = createCommandCooldowns({ cooldown: COMMAND_COOLDOWN });
const isOnCooldown = commandCooldowns.isOnCooldown;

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

const { resolveChatCommand } = require('./chat-command-registry');

const { createChatCommandDispatcher } = require('./chat-command-dispatcher');

const dispatchChatCommand = createChatCommandDispatcher({
  handlers: {
    helpCommand, profileCommand, balanceCommand, transferCommand, economyHistoryCommand,
    fishCommand, dailyCommand, shopCommand, rewardListCommand, addRewardCommand,
    removeRewardCommand, redeemRewardCommand, myRewardsCommand, buyRodCommand,
    topCommand, levelTopCommand, fishTopCommand, fishStatsCommand, fishDexCommand, fishRecentCommand, fishTournamentCommand, weatherCommand, timeCommand,
    currencyCommand, convertCommand, manualTranslateCommand, translateFromRussianCommand,
    luckCommand, rouletteCommand, fortuneCommand, duelCommand, skufCommand, biteCommand, viewerStatCommand, studioGameCommand
  },
  say,
  parseLanguageAndText,
  onError: () => console.error("Не удалось выполнить команду.")
});

if (process.connected) process.send({ type: 'fishing-stats-request' }, () => {});

const chatCommandEngine = createChatCommandEngine({
  ignoredUsers: [...IGNORED_USERS, BOT_USERNAME],
  moderate: message => automation.chat(message.username, message.text, chatTags(message), currentProfileScope()),
  onChat: message => {
    metric('messages');
    const participantKey = `${currentProfileScope()}:${message.username}`;
    if (!participantNames.has(participantKey)) {
      participantNames.add(participantKey);
      if (participantNames.size > 50000) participantNames.delete(participantNames.values().next().value);
      stats.participants = participantNames.size;
    }
    // In runtime-bridge mode the manager already published this message
    // before dispatching it here. Do not emit the legacy chat IPC as well,
    // otherwise Twitch entries appear twice in the unified chat history.
    if (message.platform === 'twitch' && process.connected && process.env.CGAMER_PLATFORM_RUNTIME_BRIDGE !== 'true') process.send({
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
      self: false,
      scope: currentProfileScope()
    }).catch(() => console.error('Ошибка автоперевода.'));
  },
  beforeCommand: (message, command, args) =>
    automation.command(command, message.username, chatTags(message), args, currentProfileScope()),
  policyFor: command => commandPolicy(command, runtime),
  permits: (key, message) => automation.permits(key, chatTags(message), message.username),
  isOnCooldown,
  onMetric: metric,
  onCommand: dispatchChatCommand
});

const { normalizeTwitchChatMessage } = require('./twitch-chat-adapter');

client.on('message', (channel, tags, message, self) => {
  const entry = normalizeTwitchChatMessage({
    channel, tags, message, self, shuttingDown: isShuttingDown, expectedChannel: TWITCH_CHANNEL
  });
  if (!entry) return;
  if(process.env.CGAMER_PLATFORM_RUNTIME_BRIDGE==='true'&&process.connected){
    process.send({type:'twitch-chat-incoming',entry},()=>{});
    return;
  }
  void chatCommandEngine.handle(entry).catch(() => console.error('Ошибка обработки сообщения Twitch.'));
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
  const eventValidation=await validateTwitchToken(axios,EVENTSUB_OAUTH,EVENTSUB_USERNAME,['channel:read:subscriptions','bits:read','moderator:read:followers','channel:read:redemptions']);
  if(eventValidation.ok&&eventValidation.userId){
   if(!chatWatchTracker && EVENTSUB_USERNAME===CHANNEL && eventValidation.scopes?.includes('moderator:read:chatters')){
    const { createChatWatchTracker } = require('./chat-watch-tracker');
    chatWatchTracker=createChatWatchTracker({
     axios,clientId:TWITCH_CLIENT_ID,token:EVENTSUB_OAUTH,broadcasterId:eventValidation.userId,
     isConnected:()=>roomJoined&&!isShuttingDown,
     onSample:(usernames,time)=>{if(process.connected&&!isShuttingDown)process.send({type:'viewer-presence',channel:CHANNEL,usernames,time},()=>{});}
    });
    chatWatchTracker.start();
   }
   const requiredScopes=['channel:read:subscriptions','bits:read','moderator:read:followers','channel:read:redemptions'];
   const missing=requiredScopes.filter(scope=>!eventValidation.scopes?.includes(scope));
   if(!missing.length){
    eventSubClient=createEventSubClient({axios,token:EVENTSUB_OAUTH,clientId:TWITCH_CLIENT_ID,broadcasterId:eventValidation.userId,
     onEvent:publishTwitchEvent,
     onStatus:status=>{
      eventSubActive=status==='ready';
      if(process.connected&&!isShuttingDown){const normalized=status==='ready'?'ready':['subscription-error','unavailable','revoked'].includes(status)||String(status).startsWith('socket-closed:')?'error':status==='stopped'?'stopped':'connecting';process.send({type:'eventsub-status',status:normalized},()=>{});}
      if(status==='ready')console.log('Twitch EventSub подключён от имени владельца канала.');
      else if(status==='keepalive')console.log('Twitch EventSub: keepalive получен.');
      else if(status.startsWith('welcome:'))console.log('Twitch EventSub: WebSocket session welcome получен.');
      else if(status.startsWith('subscription-ok:'))console.log('Twitch EventSub: подписка подтверждена ('+status.slice(16)+').');
      else if(status==='server-reconnect')console.log('Twitch EventSub: сервер запросил перенос WebSocket-сессии.');
      else if(status.startsWith('socket-closed:'))console.error('Twitch EventSub: WebSocket закрыт ('+status.slice(13)+').');
     },
     onError:error=>{if(process.connected&&!isShuttingDown)process.send({type:'eventsub-status',status:'error'},()=>{});console.error('Twitch EventSub:',error.message)}});
    eventSubClient.start();
   }else console.log('EventSub не запущен: у аккаунта владельца канала отсутствуют разрешения '+missing.join(', ')+'.');
  }else console.log('EventSub не запущен: отдельно подключи аккаунт владельца канала '+EVENTSUB_USERNAME+'. IRC чат-бот продолжит работать.');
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
  chatWatchTracker?.stop();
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
