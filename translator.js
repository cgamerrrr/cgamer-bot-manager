'use strict';
const { languageCode, normalizeTranslationSettings } = require('./translation-config');

const MAX_TRANSLATE_LENGTH = 450;
const LIMITS = Object.freeze({
  interval: 1500, queue: 25, cacheSize: 1000, ttl: 6 * 60 * 60 * 1000,
  userCooldown: 12000, duplicateTtl: 45000, outputInterval: 3000,
  errorPause: 60000, dailyChars: 5000, maxAutoAge: 30000
});
const IGNORED_USERS = new Set([
  'cgamer_bot', 'nightbot', 'streamelements', 'moobot', 'sery_bot', 'jeetbot',
  'streamlabs', 'fossabot', 'wizebot', 'botisimo'
]);
const clean = value => String(value || '').trim();
const comparable = value => clean(value).normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
function validText(text) {
  return !!text && text.length <= MAX_TRANSLATE_LENGTH && Buffer.byteLength(text, 'utf8') <= 450;
}
function translationSample(text, emotes = {}) {
  // Убираем Twitch emotes по диапазонам позиций (Unicode code points).
  const chars = Array.from(text);
  for (const positions of Object.values(emotes || {})) {
    if (!Array.isArray(positions)) continue;
    for (const range of positions) {
      const [start, end] = String(range).split('-').map(Number);
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end >= chars.length) continue;
      for (let i = start; i <= end; i++) chars[i] = ' ';
    }
  }
  return chars.join('').replace(/@[\p{L}\p{N}_]+/gu, ' ').replace(/\s+/g, ' ').trim();
}
function isSpam(text, tags = {}) {
  if (!validText(text) || /^[!/]/u.test(text) || /(?:https?:\/\/|www\.|\b(?:t\.me|discord\.gg|bit\.ly)\/)/iu.test(text)) return true;
  if (/(.)\1{5,}/u.test(text) || /(?:^|\s)(\S+)(?:\s+\1){2,}(?:\s|$)/iu.test(text)) return true;
  const sample = translationSample(text, tags.emotes);
  const letters = sample.match(/\p{L}/gu) || [];
  const min = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(sample) ? 2 : 4;
  return letters.length < min || new Set(letters.map(x => x.toLowerCase())).size < 2;
}
function detectLanguage(text, detectAll) {
  // TinyLD не содержит грузинский; его уникальная письменность распознаётся локально.
  const letters = text.match(/\p{L}/gu) || [];
  if (!letters.length) return null;
  if (letters.filter(ch => /\p{Script=Georgian}/u.test(ch)).length / letters.length >= 0.75) return 'ka';
  const greeting = comparable(text).replace(/[!?.¡¿。！？，,]+$/u, '');
  const greetings = { hello: 'en', bonjour: 'fr', hola: 'es', привет: 'ru', спасибо: 'ru',
    hallo: 'de', ciao: 'it', olá: 'pt', merhaba: 'tr', cześć: 'pl', привіт: 'uk' };
  if (Object.hasOwn(greetings, greeting)) return greetings[greeting];
  const [best, second] = detectAll(text) || [];
  if (!best || !best.lang || !Number.isFinite(best.accuracy)) return null;
  // Не переводим сомнительные фразы: это уменьшает ошибки на коротких сообщениях.
  if (best.accuracy < 0.1 || (second && (best.accuracy - second.accuracy < 0.025 || second.accuracy / best.accuracy > 0.78))) return null;
  return languageCode(best.lang);
}
function decodeTranslation(text) {
  const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", nbsp: ' ' };
  return clean(String(text || '').replace(/&(amp|lt|gt|quot|apos|#39|nbsp);/g, (_, key) => entities[key]))
    .replace(/[\r\n\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
}
function retryPause(error, now) {
  const value = error.response?.headers?.['retry-after'];
  const ms = /^\d+(\.\d+)?$/.test(String(value)) ? Number(value) * 1000 : Date.parse(value) - now;
  return Number.isFinite(ms) && ms > 0 ? Math.min(ms, 5 * 60 * 1000) : LIMITS.errorPause;
}
function createMyMemoryRequester(axios) {
  return async (text, from, to) => {
    const response = await axios.get('https://api.mymemory.translated.net/get', {
      params: { q: text, langpair: from + '|' + to },
      timeout: 12000, maxRedirects:0, headers: { 'User-Agent': 'cgamer_bot/translator' }
    });
    const status = Number(response.data?.responseStatus);
    const details = String(response.data?.responseDetails || '');
    const raw = response.data?.responseData?.translatedText;
    const quota = response.data?.quotaFinished === true || /quota|usage limit|available free translations|maximum number of requests|used all/i.test(details) || /MYMEMORY WARNING|YOU USED ALL AVAILABLE|AVAILABLE FREE TRANSLATIONS/i.test(String(raw || ''));
    if (status !== 200 || quota) {
      const error = new Error(quota || status === 429 ? 'Лимит MyMemory исчерпан' : 'MyMemory вернул статус ' + (status || 'неизвестен'));
      error.isRateLimit = quota || status === 429;
      error.response = response;
      throw error;
    }
    // MyMemory может вернуть неудачный приблизительный результат из памяти.
    // Предпочитаем точное совпадение или машинный ответ, а затем близкий
    // вариант с достаточным показателем качества.
    const matches = Array.isArray(response.data?.matches) ? response.data.matches : [];
    const suitable = matches.filter(match => clean(match.translation));
    const exact = suitable.filter(match => comparable(match.segment) === comparable(text) &&
      (Number(match.quality) >= 60 || /\bMT!|machine/i.test(String(match['created-by'] || ''))));
    const fuzzy = suitable.filter(match => Number(match.match) >= 0.9 && Number(match.quality) >= 70);
    const ranked = (exact.length ? exact : fuzzy).sort((a, b) =>
      Number(b.quality || 0) - Number(a.quality || 0) || Number(b.match || 0) - Number(a.match || 0));
    const result = ranked[0]?.translation || (!matches.length ? raw : null);
    if (!clean(result)) return null;
    return result;
  };
}

function createTranslator({
  detectAll, request, fallbackRequest, publish, onMetric = () => {}, log = console, initial = {},
  now = Date.now, wait = ms => new Promise(resolve => setTimeout(resolve, ms)),
  limits = LIMITS
}) {
  let config = normalizeTranslationSettings(initial);
  let generation = 0, stopped = false, worker = false, autoActive = false;
  let lastRequest = -Infinity, lastOutput = -Infinity, pauseUntil = 0, lastWarning = -Infinity;
  let budgetStart = now(), budgetUsed = 0, primaryPauseUntil=0;
  const cache = new Map(), pending = new Map(), queue = [], users = new Map(), duplicates = new Map();

  function warn(message) {
    if (now() - lastWarning >= 15000) { lastWarning = now(); log.warn(message); }
  }
  function prune(map, ttl, max = 5000) {
    const time = now();
    for (const [key, stamp] of map) {
      if (time - stamp >= ttl) map.delete(key);
      else break;
    }
    while (map.size >= max) map.delete(map.keys().next().value);
  }
  function configure(input) {
    const next = normalizeTranslationSettings(input);
    if (JSON.stringify(next) !== JSON.stringify(config)) {
      generation++;
      config = next;
      users.clear(); duplicates.clear();
    }
    return { ...config };
  }
  function cacheGet(key) {
    const item = cache.get(key);
    if (!item) return null;
    cache.delete(key);
    if (now() >= item.expires) return null;
    cache.set(key, item);
    return item.value;
  }
  function finish(job, value) {
    pending.delete(job.key);
    job.resolve(value);
  }
  async function drain() {
    if (worker) return;
    worker = true;
    try {
      while (queue.length) {
        const job = queue.shift();
        if (stopped || (!job.required && !job.isCurrent())) { finish(job, null); continue; }
        if (now() < pauseUntil) { finish(job, null); continue; }
        const delay = limits.interval - (now() - lastRequest);
        if (delay > 0) await wait(delay);
        if (stopped || (!job.required && !job.isCurrent())) { finish(job, null); continue; }
        if (now() < pauseUntil) { finish(job, null); continue; }
        if (now() - budgetStart >= 24 * 60 * 60 * 1000) { budgetUsed = 0; budgetStart = now(); }
        const cost = Array.from(job.text).length;
        if (budgetUsed + cost > limits.dailyChars) {
          warn('Локальный лимит переводчика за 24 часа исчерпан; доступны переводы из кэша.');
          finish(job, null); continue;
        }
        budgetUsed += cost;
        lastRequest = now();
        try {
          let raw;
          if(fallbackRequest&&now()<primaryPauseUntil){
            onMetric('requests',1);onMetric('characters',cost);onMetric('fallbacks',1);
            raw=await fallbackRequest(job.text,job.from,job.to);
          }else{
            onMetric('requests',1);onMetric('characters',cost);
            try {
              raw=await request(job.text,job.from,job.to);
              if(!raw&&fallbackRequest)throw new Error('Empty primary translation');
            }
            catch(error){
              if(!fallbackRequest||stopped||(!job.required&&!job.isCurrent())||budgetUsed+cost>limits.dailyChars)throw error;
              const rateLimited=error.isRateLimit||Number(error.response?.status)===429;
              primaryPauseUntil=now()+(rateLimited?retryPause(error,now()):limits.errorPause);
              await wait(Math.max(0,limits.interval-(now()-lastRequest)));
              if(stopped||(!job.required&&!job.isCurrent())){finish(job,null);continue;}
              budgetUsed+=cost;lastRequest=now();onMetric('requests',1);onMetric('characters',cost);onMetric('fallbacks',1);
              raw=await fallbackRequest(job.text,job.from,job.to);
            }
          }
          const value = decodeTranslation(raw);
          if (!value) { finish(job, null); continue; }
          if (!stopped) {
            while (cache.size >= limits.cacheSize) cache.delete(cache.keys().next().value);
            cache.set(job.key, { value, expires: now() + limits.ttl });
          }
          finish(job, stopped ? null : value);
        } catch (error) {
          // Never log URLs with viewer text or other provider request data.
          const rateLimited = error.isRateLimit || Number(error.response?.status) === 429;
          pauseUntil = now() + (rateLimited ? retryPause(error, now()) : limits.errorPause);
          warn(rateLimited ? 'Сервис перевода ограничил запросы. Временная пауза перевода.' : 'Сервис перевода недоступен. Временная пауза перевода.');
          finish(job, null);
        }
      }
    } finally { worker = false; }
  }
  function translate(text, from, to, options = {}) {
    text = clean(text);
    from = languageCode(from); to = languageCode(to);
    if (stopped || !validText(text) || !from || !to) return Promise.resolve(null);
    if (from === to) return Promise.resolve(text);
    const key = JSON.stringify([from, to, text]); // Preserve case and language pair.
    const existing = cacheGet(key);
    if (existing !== null) {onMetric("cacheHits",1);return Promise.resolve(existing); }
    if (pending.has(key)) {
      const job = pending.get(key);
      if (!options.isCurrent) job.required = true;
      return job.promise;
    }
    if (now() < pauseUntil || pending.size >= limits.queue) return Promise.resolve(null);
    let resolve;
    const promise = new Promise(r => { resolve = r; });
    const job = { key, text, from, to, promise, resolve, required: !options.isCurrent, isCurrent: options.isCurrent || (() => true) };
    pending.set(key, job); queue.push(job);
    void drain();
    return promise;
  }
  async function auto({ username, text, tags = {}, self = false, scope = 'legacy' }) {
    username = clean(username).toLowerCase(); text = clean(text);
    scope = clean(scope).toLowerCase().slice(0, 160) || 'legacy';
    if (stopped || !config.translationEnabled || self || !username || IGNORED_USERS.has(username) || config.translationIgnoredUsers.includes(username) || Array.from(text).length < config.translationMinLength || tags['message-type'] === 'whisper' || isSpam(text, tags)) return false;
    if (autoActive || now() - lastOutput < limits.outputInterval) return false;
    const userKey = `${scope}:${username}`;
    if (now() - (users.get(userKey) ?? -Infinity) < limits.userCooldown) return false;
    const signature = `${scope}:${comparable(text)}`;
    if (now() - (duplicates.get(signature) ?? -Infinity) < limits.duplicateTtl) return false;
    const from = detectLanguage(translationSample(text, tags.emotes), detectAll);
    const to = config.translationTarget;
    if (!from || from === to) return false;
    prune(users, limits.userCooldown); prune(duplicates, limits.duplicateTtl);
    users.set(userKey, now()); duplicates.set(signature, now());
    const revision = generation;
    const admittedAt = now();
    const isCurrent = () => !stopped && generation === revision && now() - admittedAt <= limits.maxAutoAge;
    autoActive = true;
    try {
      const translated = await translate(text, from, to, { isCurrent });
      if (!translated || !isCurrent() || comparable(translated) === signature) return false;
      lastOutput = now();
      await publish({ username, text, translated, from, to, mode: 'auto', managerOnly: !config.translationToChat });
      return true;
    } finally { autoActive = false; }
  }
  async function manual(username, text, from, to) {
    const source = from === 'auto' ? detectLanguage(clean(text), detectAll) : languageCode(from);
    const target = languageCode(to);
    if (!source || !target || stopped) return false;
    const translated = await translate(text, source, target);
    if (!translated || stopped) return false;
    await publish({ username, text: clean(text), translated, from: source, to: target, mode: 'manual' });
    return true;
  }
  function stop() {
    stopped = true; generation++;
    for (const job of queue.splice(0)) finish(job, null);
  }
  return { auto, manual, translate, configure, stop };
}
function truncateUtf8(text, maxBytes) {
  let out = '', size = 0;
  for (const ch of text) {
    const bytes = Buffer.byteLength(ch);
    if (size + bytes > maxBytes) break;
    out += ch; size += bytes;
  }
  return out;
}
function chatMessage({username, translated, from, to}) {
  const prefix = '🌐 @' + username + ' [' + from + '→' + to + ']: ';
  const maxBytes = 420;
  return truncateUtf8(prefix + translated, maxBytes);
}
module.exports = { createTranslator, createMyMemoryRequester, detectLanguage, isSpam, chatMessage, validText, LIMITS, MAX_TRANSLATE_LENGTH, IGNORED_USERS };
