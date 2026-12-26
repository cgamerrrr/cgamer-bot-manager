'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createUtilityCommands } = require('../chat-utility-commands');

function fixture(responseData) {
  const calls = [];
  const replies = [];
  const axios = {
    get: async (url, options) => {
      calls.push({ url, options });
      if (typeof responseData === 'function') return { data: responseData(url) };
      return { data: responseData };
    }
  };
  return {
    calls,
    replies,
    commands: createUtilityCommands({
      axios,
      say: message => replies.push(message),
      formatNumber: value => String(value)
    })
  };
}

test('currency and conversion commands reuse the cached Central Bank rates', async () => {
  const { calls, replies, commands } = fixture({
    Valute: {
      USD: { Name: 'Доллар США', Value: 90, Nominal: 1 }
    }
  });

  await commands.currencyCommand('viewer', 'доллар');
  await commands.convertCommand('viewer', '2,5', 'USD');

  assert.equal(calls.length, 1);
  assert.match(replies[0], /90\.00 RUB за 1 USD/);
  assert.match(replies[1], /2\.5 USD ≈ 225\.00 RUB/);
});

test('currency commands report unknown codes and reject invalid conversion amounts', async () => {
  const { calls, replies, commands } = fixture({ Valute: {} });

  await commands.currencyCommand('viewer', 'XYZ');
  await commands.convertCommand('viewer', '-5', 'USD');

  assert.equal(calls.length, 1);
  assert.match(replies[0], /XYZ не найдена/);
  assert.match(replies[1], /укажи корректную сумму/);
});

test('weather command encodes the city and formats current conditions', async () => {
  const { calls, replies, commands } = fixture({
    current_condition: [{
      lang_ru: [{ value: 'Облачно' }],
      temp_C: '8',
      FeelsLikeC: '5',
      humidity: '70',
      windspeedKmph: '12'
    }]
  });

  await commands.weatherCommand('viewer', 'Санкт-Петербург');

  assert.equal(calls[0].url, 'https://wttr.in/%D0%A1%D0%B0%D0%BD%D0%BA%D1%82-%D0%9F%D0%B5%D1%82%D0%B5%D1%80%D0%B1%D1%83%D1%80%D0%B3');
  assert.equal(calls[0].options.params.format, 'j1');
  assert.match(replies[0], /Облачно, температура 8°C/);
});

test('weather and time commands handle missing input and unknown cities', async () => {
  const { calls, replies, commands } = fixture({});

  await commands.weatherCommand('viewer', '');
  commands.timeCommand('viewer', 'Неизвестный город');

  assert.equal(calls.length, 0);
  assert.match(replies[0], /напиши город/);
  assert.match(replies[1], /отсутствует в списке часовых поясов/);
});

test('time command formats a supported city in its configured time zone', () => {
  const { replies, commands } = fixture({});
  commands.timeCommand('viewer', 'Лондон');
  assert.match(replies[0], /🕒 Лондон: \d{2}:\d{2}:\d{2}, \d{2}\.\d{2}\.\d{4}\./);
});
