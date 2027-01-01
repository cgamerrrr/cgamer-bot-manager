'use strict';
const {createCityResolver,normalizeCity}=require('./city-locations');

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
    city = normalizeCity(cleanText(city));
  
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
      try {
        const place=await locations.resolve(city,{coordinates:true});
        if(!place||!Number.isFinite(place.latitude)||!Number.isFinite(place.longitude))throw new Error('Город не найден');
        const response=await axios.get('https://api.open-meteo.com/v1/forecast',{
          params:{latitude:place.latitude,longitude:place.longitude,current:'temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code'},timeout:8000
        });
        const c=response.data?.current;
        if(!Number.isFinite(c?.temperature_2m))throw new Error('Нет данных');
        const description=weatherDescription(c.weather_code);
        say(`🌤️ ${place.name}: ${description}, температура ${c.temperature_2m}°C, ощущается как ${c.apparent_temperature}°C, влажность ${c.relative_humidity_2m}%, ветер ${c.wind_speed_10m} км/ч.`);
      } catch {
        say(`@${username}, не удалось получить погоду для ${city}. Уточни город и страну или попробуй позже.`);
      }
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
    'берн': 'Europe/Zurich',
    'кишинёв': 'Europe/Chisinau',
    'кишинев': 'Europe/Chisinau',
    'тбилиси': 'Asia/Tbilisi',
    'ереван': 'Asia/Yerevan',
    'баку': 'Asia/Baku',
    'бишкек': 'Asia/Bishkek',
    'душанбе': 'Asia/Dushanbe',
    'белград': 'Europe/Belgrade',
    'барселона': 'Europe/Madrid',
    'милан': 'Europe/Rome',
    'мюнхен': 'Europe/Berlin',
    'гамбург': 'Europe/Berlin',
    'франкфурт': 'Europe/Berlin',
    'лос анджелес': 'America/Los_Angeles',
    'сан-франциско': 'America/Los_Angeles',
    'вашингтон': 'America/New_York',
    'майами': 'America/New_York',
    'бостон': 'America/New_York',
    'денвер': 'America/Denver',
    'мехико-сити': 'America/Mexico_City',
    'лима': 'America/Lima',
    'богота': 'America/Bogota',
    'сантьяго': 'America/Santiago',
    'каир': 'Africa/Cairo',
    'касабланка': 'Africa/Casablanca',
    'йоханнесбург': 'Africa/Johannesburg',
    'кейптаун': 'Africa/Johannesburg',
    'найроби': 'Africa/Nairobi',
    'катманду': 'Asia/Kathmandu',
    'коломбо': 'Asia/Colombo',
    'куала-лумпур': 'Asia/Kuala_Lumpur',
    'ханой': 'Asia/Ho_Chi_Minh',
    'хошимин': 'Asia/Ho_Chi_Minh',
    'окленд': 'Pacific/Auckland',
    'веллингтон': 'Pacific/Auckland',
    'брисбен': 'Australia/Brisbane',
    'аделаида': 'Australia/Adelaide',
  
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
  
  const locations=createCityResolver({axios,knownZones:cityTimeZones});

  function weatherDescription(code){
    if(code===0)return 'Ясно';
    if(code===1||code===2)return 'Переменная облачность';
    if(code===3)return 'Пасмурно';
    if(code===45||code===48)return 'Туман';
    if(code>=51&&code<=57)return 'Морось';
    if(code>=61&&code<=67)return 'Дождь';
    if(code>=71&&code<=77)return 'Снег';
    if(code>=80&&code<=82)return 'Ливень';
    if(code===85||code===86)return 'Снегопад';
    if(code>=95&&code<=99)return 'Гроза';
    return 'Погодные условия неизвестны';
  }

  async function timeCommand(username, city) {
    city = normalizeCity(cleanText(city));
  
    if (!city) {
      say(`@${username}, укажи город. Пример: !время Москва`);
      return;
    }
  
    try {
      const place=await locations.resolve(city);
      if(!place){say(`@${username}, город не найден. Укажи город и страну или часовой пояс, например Europe/Berlin.`);return;}
      const timeZone=place.timezone;
      const now = new Date(Date.now()+(place.offsetMinutes||0)*60000);
  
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
  
      const label=place.country?`${place.name}, ${place.country}`:city;
      say(`🕒 ${label}: ${time}, ${date}.`);
  
    } catch (error) {
      say(`@${username}, не удалось определить время. Попробуй позже или укажи часовой пояс, например Europe/Berlin.`);
    }
  }

  return Object.freeze({ currencyCommand, convertCommand, weatherCommand, timeCommand });
}

module.exports = { createUtilityCommands };
