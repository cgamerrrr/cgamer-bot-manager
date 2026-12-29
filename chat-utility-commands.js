'use strict';

function createUtilityCommands({ axios, say, cleanText = value => String(value || '').trim(), formatNumber = value => Number(value).toLocaleString('ru-RU') } = {}) {
  if (!axios || typeof axios.get !== 'function' || typeof say !== 'function') {
    throw new TypeError('Utility commands require axios and say.');
  }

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

  return Object.freeze({ currencyCommand, convertCommand, weatherCommand, timeCommand });
}

module.exports = { createUtilityCommands };
