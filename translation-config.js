'use strict';

// Одна таблица для менеджера, детектора и ручных команд.
const LANGUAGES = Object.freeze([
  ['ru', 'Русский'], ['en', 'Английский'], ['de', 'Немецкий'],
  ['fr', 'Французский'], ['es', 'Испанский'], ['it', 'Итальянский'],
  ['pt', 'Португальский'], ['pl', 'Польский'], ['uk', 'Украинский'],
  ['be', 'Белорусский'], ['kk', 'Казахский'], ['tr', 'Турецкий'],
  ['zh-CN', 'Китайский (упрощённый)'], ['ja', 'Японский'], ['ko', 'Корейский'],
  ['ar', 'Арабский'], ['cs', 'Чешский'], ['nl', 'Нидерландский'],
  ['sv', 'Шведский'], ['el', 'Греческий'], ['hi', 'Хинди'],
  ['vi', 'Вьетнамский'], ['ro', 'Румынский'], ['fi', 'Финский'],
  ['no', 'Норвежский'], ['th', 'Тайский'], ['he', 'Иврит'],
  ['id', 'Индонезийский'], ['bg', 'Болгарский'], ['sr', 'Сербский'],
  ['sk', 'Словацкий'], ['hu', 'Венгерский'], ['da', 'Датский'],
  ['fa', 'Персидский'], ['ka', 'Грузинский'], ['hy', 'Армянский'],
  ['et', 'Эстонский'], ['lv', 'Латышский'], ['lt', 'Литовский'],
  ['af', 'Африкаанс'], ['is', 'Исландский'], ['mk','Македонский'], ['bn','Бенгальский'], ['ta','Тамильский'], ['ur','Урду'], ['tl','Филиппинский']
].map(([code, name]) => Object.freeze({ code, name })));

const codes = new Set(LANGUAGES.map(x => x.code));
const aliases = new Map(LANGUAGES.flatMap(({code, name}) => [
  [code.toLowerCase(), code], [name.toLowerCase(), code],
  [name.toLowerCase() + ' язык', code]
]));
for (const [alias, code] of Object.entries({
  'китайский': 'zh-CN', 'китайский язык': 'zh-CN', zh: 'zh-CN',
  'голландский': 'nl', 'голландский язык': 'nl', iw: 'he', in: 'id', nb: 'no', nn: 'no'
})) aliases.set(alias, code);

function languageCode(value) {
  return aliases.get(String(value || '').trim().toLowerCase()) || null;
}
function parseLanguageAndText(args) {
  for (let i = args.length - 1; i >= 1; i--) {
    const language = languageCode(args.slice(0, i).join(' '));
    if (language) return { language, message: args.slice(i).join(' ').trim() };
  }
  return null;
}
function normalizeTranslationSettings(value = {}) {
  return {
    translationEnabled: value.translationEnabled === true,
    translationTarget: codes.has(value.translationTarget) ? value.translationTarget : 'ru',
    translationToChat: value.translationToChat !== false,
    translationMinLength: Number.isFinite(Number(value.translationMinLength)) ? Math.max(2,Math.min(100,Math.round(Number(value.translationMinLength)))) : 2,
    translationIgnoredUsers: [...new Set((Array.isArray(value.translationIgnoredUsers)?value.translationIgnoredUsers:[]).map(x=>String(x).trim().toLowerCase()).filter(x=>/^[a-z0-9_]{1,25}$/.test(x)))].slice(0,100)
  };
}
module.exports = { LANGUAGES, languageCode, parseLanguageAndText, normalizeTranslationSettings };
