'use strict';

function createTranslationCommands({
  translator,
  say,
  validText,
  maxTranslateLength = 450,
  languageCode,
  now = Date.now,
  cooldown = 5000,
  getScope = () => 'legacy'
} = {}) {
  if (!translator || typeof translator.manual !== 'function' || typeof say !== 'function' ||
      typeof validText !== 'function' || typeof languageCode !== 'function') {
    throw new TypeError('Translation commands require translator, say, validText and languageCode.');
  }

  const manualTranslateUsers = new Map();

  function allowManualTranslation(username, message) {
    if (!validText(message)) {
      say(`@${username}, текст слишком длинный или пустой. Максимум ${maxTranslateLength} байт UTF-8.`);
      return false;
    }
    const time = now();
    const userKey = `${String(getScope() || 'legacy')}:${String(username || '').trim().toLowerCase()}`;
    if (time - (manualTranslateUsers.get(userKey) || 0) < cooldown) {
      say(`@${username}, подожди немного перед следующим переводом.`);
      return false;
    }
    for (const [user, stamp] of manualTranslateUsers) {
      if (time - stamp >= cooldown) manualTranslateUsers.delete(user);
      else break;
    }
    if (manualTranslateUsers.size >= 5000) manualTranslateUsers.delete(manualTranslateUsers.keys().next().value);
    manualTranslateUsers.set(userKey, time);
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

  return Object.freeze({ manualTranslateCommand, translateFromRussianCommand });
}

module.exports = { createTranslationCommands };
