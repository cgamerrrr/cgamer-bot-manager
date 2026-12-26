'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createTranslationCommands } = require('../chat-translation-commands');

function fixture({ valid = true, result = true } = {}) {
  let time = 10000;
  const calls = [];
  const replies = [];
  let scope = 'twitch:twitch:primary';
  const translator = {
    manual: async (...args) => {
      calls.push(args);
      return result;
    }
  };
  const commands = createTranslationCommands({
    translator,
    say: message => replies.push(message),
    validText: () => valid,
    maxTranslateLength: 450,
    languageCode: value => ({ English: 'en', en: 'en' })[value] || null,
    now: () => time,
    cooldown: 5000,
    getScope: () => scope
  });
  return { calls, replies, commands, advance: ms => { time += ms; }, setScope: value => { scope = value; } };
}

test('manual translation detects source language and reports unavailable results', async () => {
  const { calls, replies, commands } = fixture({ result: false });
  await commands.manualTranslateCommand('viewer', 'Hello there');
  assert.deepEqual(calls, [['viewer', 'Hello there', 'auto', 'ru']]);
  assert.match(replies[0], /язык не определён или перевод временно недоступен/);
});

test('manual translation enforces validation and per-user cooldown', async () => {
  const invalid = fixture({ valid: false });
  await invalid.commands.manualTranslateCommand('viewer', 'x'.repeat(451));
  assert.equal(invalid.calls.length, 0);
  assert.match(invalid.replies[0], /Максимум 450 байт UTF-8/);

  const { calls, replies, commands, advance } = fixture();
  await commands.manualTranslateCommand('viewer', 'Hello');
  await commands.manualTranslateCommand('viewer', 'Again');
  assert.equal(calls.length, 1);
  assert.match(replies[0], /подожди немного/);
  advance(5000);
  await commands.manualTranslateCommand('viewer', 'Again');
  assert.equal(calls.length, 2);
});

test('translate-to validates target language before requesting translation', async () => {
  const { calls, replies, commands } = fixture();
  await commands.translateFromRussianCommand('viewer', 'unknown', 'Привет');
  assert.equal(calls.length, 0);
  assert.match(replies[0], /не удалось распознать поддерживаемый язык/);
});

test('translate-to sends Russian source and normalized target language', async () => {
  const { calls, replies, commands } = fixture({ result: false });
  await commands.translateFromRussianCommand('viewer', 'English', 'Привет');
  assert.deepEqual(calls, [['viewer', 'Привет', 'ru', 'en']]);
  assert.match(replies[0], /перевод временно недоступен/);
});


test('manual translation cooldown is isolated by platform connection', async () => {
  const f = fixture();
  await f.commands.manualTranslateCommand('viewer', 'Hello from Twitch');
  f.setScope('kick:kick:primary');
  await f.commands.manualTranslateCommand('viewer', 'Hello from Kick');
  assert.equal(f.calls.length, 2);
  await f.commands.manualTranslateCommand('viewer', 'Again on Kick');
  assert.equal(f.calls.length, 2);
  assert.match(f.replies.at(-1), /подожди немного/);
  f.setScope('twitch:twitch:primary');
  await f.commands.manualTranslateCommand('viewer', 'Again on Twitch');
  assert.equal(f.calls.length, 2);
});
