'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { detectAll } = require('tinyld');
const { LANGUAGES, languageCode, parseLanguageAndText, normalizeTranslationSettings } = require('../translation-config');
const { createTranslator, createMyMemoryRequester, detectLanguage, isSpam, chatMessage, LIMITS } = require('../translator');
const samples = require('./language-samples');
const quiet = { warn() {} };

function fixture(overrides = {}) {
  let time = 100000;
  const sent = [], calls = [];
  const initial = { translationEnabled: true, translationTarget: 'ru' };
  const translator = createTranslator({
    detectAll, now: () => time, wait: async ms => { time += ms; },
    log: quiet, initial, publish: async entry => { sent.push(entry); },
    request: async (text, from, to) => { calls.push({ text, from, to, time }); return 'Перевод: ' + text; },
    ...overrides
  });
  return { translator, sent, calls, advance: ms => { time += ms; } };
}
test('46 supported languages and real local detection on representative text', () => {
  assert.equal(LANGUAGES.length, 46);
  assert.equal(new Set(LANGUAGES.map(x => x.code)).size, 46);
  for (const {code} of LANGUAGES) assert.equal(detectLanguage(samples[code], detectAll), code, samples[code]);
  assert.equal(detectLanguage('Hello', detectAll), 'en');
  assert.equal(detectLanguage('Привет, как дела?', detectAll), 'ru');
  assert.equal(detectLanguage('Bonjour tout le monde', detectAll), 'fr');
});
test('settings validation and existing manual language aliases', () => {
  assert.deepEqual(normalizeTranslationSettings(), { translationEnabled: false, translationTarget: 'ru', translationToChat:true, translationMinLength:2, translationIgnoredUsers:[] });
  assert.deepEqual(normalizeTranslationSettings({ translationEnabled: 'yes', translationTarget: 'invalid' }), { translationEnabled: false, translationTarget: 'ru', translationToChat:true, translationMinLength:2, translationIgnoredUsers:[] });
  assert.equal(languageCode('zh'), 'zh-CN');
  assert.deepEqual(parseLanguageAndText(['английский', 'язык', 'Привет', 'мир']), {language:'en', message:'Привет мир'});
});
test('auto translation is only for supported non-target languages', async () => {
  const {translator, calls, sent, advance} = fixture();
  assert.equal(await translator.auto({username:'viewer',text:samples.ru}), false);
  assert.equal(await translator.auto({username:'viewer',text:'Hello, how are you today?'}), true);
  assert.deepEqual(calls.map(({from,to})=>[from,to]), [['en','ru']]);
  assert.equal(sent[0].username, 'viewer');
  assert.equal(sent[0].translated, 'Перевод: Hello, how are you today?');
  assert.match(chatMessage(sent[0]), /@viewer.*en→ru/);
  translator.configure({translationEnabled:true,translationTarget:'en'});
  advance(15000);
  assert.equal(await translator.auto({username:'viewer',text:samples.en}), false);
  assert.equal(await translator.auto({username:'viewer',text:samples.ru}), true);
  assert.equal(calls.at(-1).to, 'en');
});
test('self, known bots, commands, emotes, links, repetitions and symbol spam are ignored', async () => {
  const {translator,calls} = fixture();
  for(const entry of [
    {username:'cgamer_bot',text:samples.en}, {username:'nightbot',text:samples.en},
    {username:'viewer',text:samples.en,self:true}, {username:'viewer',text:'!fish'},
    {username:'viewer',text:'/me hello'}, {username:'viewer',text:'Buy now https://spam.example'},
    {username:'viewer',text:'hello hello hello'}, {username:'viewer',text:'aaaaaaaaaaaaaaa'},
    {username:'viewer',text:'🎉🎉🎉 123'}, {username:'viewer',text:'Kappa',tags:{emotes:{25:['0-4']}}}
  ]) assert.equal(await translator.auto(entry), false);
  assert.equal(calls.length, 0);
  assert.equal(isSpam('😀😀😀'), true);
});
test('per-user, duplicate, and global chat cooldowns', async () => {
  const {translator,calls,advance} = fixture();
  assert.equal(await translator.auto({username:'a',text:samples.en}), true);
  assert.equal(await translator.auto({username:'b',text:samples.fr}), false);
  advance(3100);
  assert.equal(await translator.auto({username:'a',text:samples.fr}), false);
  assert.equal(await translator.auto({username:'b',text:samples.en}), false);
  assert.equal(await translator.auto({username:'b',text:samples.fr}), true);
  assert.equal(calls.length, 2);
  advance(46000);
  assert.equal(await translator.auto({username:'a',text:samples.en}), true);
  assert.equal(calls.length, 2, 'repeat served from cache after cooldown');
});
test('automatic translation cooldowns are isolated by platform connection', async () => {
  const {translator, sent, calls, advance} = fixture();
  const text = samples.en;
  assert.equal(await translator.auto({username:'same-viewer',text,scope:'twitch:twitch:primary'}), true);
  advance(3100);
  assert.equal(await translator.auto({username:'same-viewer',text,scope:'kick:kick:primary'}), true,
    'the same viewer and text on another platform must not be suppressed');
  assert.equal(await translator.auto({username:'same-viewer',text,scope:'kick:kick:primary'}), false,
    'the cooldown still applies within the same connection');
  assert.equal(calls.length, 1, 'the second platform can reuse the shared translation cache');
  assert.equal(sent.length, 2);
});

test('auto toggle immediately suppresses late results while manual translations remain available', async () => {
  let complete;
  const {translator,sent} = fixture({request:()=>new Promise(r=>{complete=r;})});
  const inProgress = translator.auto({username:'a',text:samples.en});
  translator.configure({translationEnabled:false,translationTarget:'ru'});
  complete('Перевод');
  assert.equal(await inProgress, false);
  assert.equal(sent.length, 0);
  assert.equal(await translator.auto({username:'b',text:samples.en}), false);
  assert.equal(await translator.manual('a',samples.en,'auto','ru'), true);
  assert.equal(sent[0].mode, 'manual');
});
test('changing target suppresses an in-flight translation', async () => {
  let complete;
  const {translator,sent} = fixture({request:()=>new Promise(r=>{complete=r;})});
  const inProgress = translator.auto({username:'a',text:samples.en});
  translator.configure({translationEnabled:true,translationTarget:'fr'});
  complete('Old result');
  assert.equal(await inProgress,false);
  assert.equal(sent.length,0);
});
test('cache keys preserve source, target, exact case and expiry; concurrent jobs deduplicate', async () => {
  const {translator,calls,advance} = fixture();
  await Promise.all([translator.translate('Hello there','en','ru'),translator.translate('Hello there','en','ru')]);
  assert.equal(calls.length,1);
  await translator.translate('Hello there','en','ru');
  await translator.translate('hello there','en','ru');
  await translator.translate('Hello there','en','fr');
  assert.equal(calls.length,3);
  assert.ok(calls.slice(1).every((x,i)=>x.time-calls[i].time>=LIMITS.interval));
  advance(LIMITS.ttl+1);
  await translator.translate('Hello there','en','ru');
  assert.equal(calls.length,4);
});
test('queue cap, 450 byte limit and rolling character budget', async () => {
  const {translator,calls} = fixture({limits:{...LIMITS,dailyChars:10}});
  assert.equal(await translator.translate('界'.repeat(151),'zh','ru'),null);
  assert.notEqual(await translator.translate('123456','en','ru'),null);
  assert.equal(await translator.translate('12345','en','ru'),null);
  assert.equal(calls.length,1);
  assert.notEqual(await translator.translate('123456','en','ru'),null);
  let release;
  const other = fixture({limits:{...LIMITS,queue:1},request:()=>new Promise(r=>{release=r;})}).translator;
  const one = other.translate('a long phrase','en','ru');
  assert.equal(await other.translate('another phrase','en','ru'),null);
  release('перевод');
  assert.equal(await one,'перевод');
});
test('provider 429 backs off and does not spam', async () => {
  let attempts = 0;
  const {translator,advance} = fixture({request:async()=>{attempts++; if(attempts===1)throw Object.assign(new Error('429'),{response:{status:429,headers:{'retry-after':'30'}}});return 'ok';}});
  assert.equal(await translator.translate('one','en','ru'),null);
  assert.equal(await translator.translate('two','en','ru'),null);
  assert.equal(attempts,1);
  advance(30001);
  assert.equal(await translator.translate('two','en','ru'),'ok');
});
test('MyMemory sends an explicit pair, rejects quota errors and avoids bad fuzzy matches', async () => {
  let observed;
  const requester = createMyMemoryRequester({get:async(url,opts)=>{
    observed={url,opts};
    return {data:{responseStatus:'200',responseData:{translatedText:'bad'},matches:[
      {segment:'Hello Anna',translation:'bad',quality:60,match:0.93},
      {segment:'Hello there',translation:'Привет &amp; всем',quality:80,match:0.91}
    ]}};
  }});
  assert.equal(await requester('Hello there','en','ru'),'Привет &amp; всем');
  assert.equal(observed.opts.params.langpair,'en|ru');
  assert.match(observed.url,/^https:/);
  const quota = createMyMemoryRequester({get:async()=>({data:{responseStatus:200,quotaFinished:true,responseData:{translatedText:'limit'}}})});
  await assert.rejects(()=>quota('Hello','en','ru'),e=>e.isRateLimit);
});
test('chat output does not split multibyte characters or exceed conservative IRC length', () => {
  const message = chatMessage({username:'viewer',from:'en',to:'ru',translated:'Привет😊'.repeat(100)});
  assert.ok(Buffer.byteLength(message)<=420);
  assert.ok(!message.includes('\uFFFD'));
});
test('stop rejects queued work and never outputs late network result', async () => {
  let release;
  const {translator,sent} = fixture({request:()=>new Promise(r=>{release=r;})});
  const inFlight=translator.auto({username:'a',text:samples.en});
  const queued=translator.translate('Another text','en','ru');
  translator.stop();
  assert.equal(await queued,null);
  release('late');
  assert.equal(await inFlight,false);
  assert.equal(sent.length,0);
});
