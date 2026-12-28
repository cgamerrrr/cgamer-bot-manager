'use strict';
const semver = require('semver');

const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
function isNewerStable(current, candidate) {
  return !!(semver.valid(current) && semver.valid(candidate) && !semver.prerelease(candidate) && semver.gt(candidate, current));
}
function isNewerForChannel(current, candidate, channel = 'latest') {
  if (!semver.valid(current) || !semver.valid(candidate) || !semver.gt(candidate, current)) return false;
  const prerelease = !!semver.prerelease(candidate);
  return channel === 'beta' ? prerelease : !prerelease;
}

function createUpdateController({ app, updater, onState = () => {}, onReady = () => {}, beforeInstall = () => {}, getChannel = () => 'latest',
  schedule = setInterval, unschedule = clearInterval, setTimeoutFn = setTimeout, clearTimeoutFn = clearTimeout,
  checkTimeoutMs = 60 * 1000, sanitizeError=e=>e?.message||String(e) }) {
  let state = { status: 'idle', message: 'Проверка обновлений ещё не выполнялась.', version: null, percent: 0 };
  let timer = null, checkTimer = null, checking = false, installing = false, setup = false;
  function clearCheckTimer() {
    if (checkTimer !== null) clearTimeoutFn(checkTimer);
    checkTimer = null;
  }
  const current = () => app.getVersion();
  // Prerelease builds are pinned to the beta feed; stable releases are never offered to testers.
  const prereleaseBuild = () => !!semver.prerelease(current());
  let selectedChannel = prereleaseBuild() ? 'beta' : (getChannel() === 'beta' ? 'beta' : 'latest');
  const channel = () => selectedChannel;
  const isNew = version => isNewerForChannel(current(), version, channel());
  function update(status, message, extra = {}) {
    state = { status, message, version: null, percent: 0, ...extra };
    onState(state);
  }
  function noUpdate(info) {
    checking = false;
    const candidate = info?.version;
    if (channel() === 'latest' && semver.valid(current()) && semver.prerelease(current())) {
      const available = semver.valid(candidate) && !semver.prerelease(candidate) ? candidate : null;
      update('current', available && semver.gt(available, current())
        ? 'Установлена тестовая версия (' + current() + '). В стабильном канале доступна официальная версия ' + available + ', но она не является обновлением по номеру версии. Для перехода на неё требуется отдельная установка.'
        : 'Установлена тестовая версия (' + current() + '). Стабильный канал проверен: подходящего официального обновления для этой версии пока нет.',
        { version: current(), channel: 'latest' });
      return;
    }
    const older = semver.valid(candidate) && semver.valid(current()) && semver.lt(candidate, current());
    update('current', older
      ? 'Установленная версия (' + current() + ') новее опубликованной версии выбранного канала (' + candidate + ').'
      : 'Установлена актуальная версия (' + current() + ') для выбранного канала.', { version: current(), channel: channel() });
  }
  function fail(error) {
    clearCheckTimer();
    checking = false;
    const message = 'Ошибка обновления: ' + sanitizeError(error);
    if (state.status !== 'error' || state.message !== message) update('error', message);
  }
  function check() {
    if (!app.isPackaged) return { ok: false, message: 'Проверка обновлений доступна только в установленной версии.' };
    if (state.status === 'downloaded') return { ok: true, message: 'Обновление уже загружено. Нажми «Установить сейчас».' };
    if (checking || installing || ['checking', 'available', 'downloading'].includes(state.status)) {
      return { ok: true, message: 'Проверка или загрузка уже выполняется.' };
    }
    checking = true;
    clearCheckTimer();
    update('checking', channel() === 'beta' ? 'Проверяем тестовые предварительные версии…' : 'Проверяем официальные стабильные версии…', { channel: channel() });
    checkTimer = setTimeoutFn(() => {
      if (!checking || state.status !== 'checking') return;
      fail(new Error('Сервер обновлений не ответил за 60 секунд. Проверь подключение к интернету и повтори попытку.'));
    }, checkTimeoutMs);
    checkTimer?.unref?.();
    try {
      Promise.resolve(updater.checkForUpdates()).then(result => {
        if (result?.downloadPromise) Promise.resolve(result.downloadPromise).catch(fail);
        // electron-updater may resolve its promise before delivering update events.
        // Keep the request pending until an event arrives or the safety timeout fires.
      }, fail);
      return { ok: true, message: 'Проверка обновлений запущена.' };
    } catch (error) { fail(error); return { ok: false, message: state.message }; }
  }
  async function install() {
    if (state.status !== 'downloaded' || !isNew(state.version) || installing) {
      return { ok: false, message: 'Новое обновление ещё не загружено.' };
    }
    installing = true;
    try {
      await beforeInstall();
      updater.quitAndInstall(false, true);
      return { ok: true, message: 'Перезапуск для установки обновления.' };
    } catch (error) {
      installing = false; fail(error);
      return { ok: false, message: state.message };
    }
  }
  function applyChannel(value) {
    const selected = value === 'beta' ? 'beta' : 'latest';
    selectedChannel = selected;
    updater.channel = selected;
    updater.allowPrerelease = selected === 'beta';
    updater.allowDowngrade = false;
    return selected;
  }
  function setChannel(value) {
    if (prereleaseBuild() && value !== 'beta') {
      applyChannel('beta');
      return { ok: false, message: 'Тестовая сборка получает обновления только из тестового канала.' };
    }
    if (['checking', 'available', 'downloading', 'downloaded'].includes(state.status)) {
      return { ok: false, message: 'Сначала дождись завершения текущего обновления.' };
    }
    const selected = applyChannel(value);
    update('idle', selected === 'beta' ? 'Выбран тестовый канал: только предварительные сборки.' : 'Выбран стабильный канал: только официальные релизы.', { channel: selected });
    if (setup) check();
    return { ok: true, message: selected === 'beta' ? 'Включены тестовые предварительные обновления.' : 'Включены только официальные стабильные обновления.', channel: selected };
  }
  function start() {
    if (setup) return;
    setup = true;
    if (!app.isPackaged) { update('dev', 'Проверка обновлений доступна только в установленной версии.'); return; }
    updater.autoDownload = true;
    updater.autoInstallOnAppQuit = false;
    updater.allowDowngrade = false;
    updater.disableWebInstaller = true;
    applyChannel(channel());
    const baseSupports = updater.isUpdateSupported;
    updater.isUpdateSupported = info => isNew(info?.version) &&
      (typeof baseSupports === 'function' ? baseSupports.call(updater, info) : true);
    updater.on('update-available', info => {
      clearCheckTimer(); checking = false;
      if (!isNew(info?.version)) { noUpdate(info); return; }
      update('available', (channel() === 'beta' ? 'Найдена тестовая сборка ' : 'Найдена официальная версия ') + info.version + '. Начинается загрузка…', { version: info.version, channel: channel() });
    });
    updater.on('update-not-available', info => { clearCheckTimer(); noUpdate(info); });
    updater.on('download-progress', progress => {
      if (!isNew(state.version) || !['available', 'downloading'].includes(state.status)) return;
      const percent = Math.max(0, Math.min(100, Math.round(Number(progress.percent) || 0)));
      update('downloading', 'Загрузка обновления: ' + percent + '%', { version: state.version, percent, channel: channel() });
    });
    updater.on('update-downloaded', info => {
      clearCheckTimer(); checking = false;
      if (!isNew(info?.version)) { noUpdate(info); return; }
      update('downloaded', (channel() === 'beta' ? 'Тестовая сборка ' : 'Официальная версия ') + info.version + ' загружена. Можно установить обновление.', { version: info.version, percent: 100, channel: channel() });
      onReady(info, install);
    });
    updater.on('error', fail);
    check();
    timer = schedule(check, CHECK_INTERVAL_MS);
    timer?.unref?.();
  }
  function stop() {
    if (timer !== null) unschedule(timer);
    timer = null; clearCheckTimer(); checking = false;
  }
  return { start, check, install, stop, setChannel, getState: () => ({ ...state, channel: updater.channel || 'latest' }) };
}
module.exports = { createUpdateController, isNewerStable, isNewerForChannel, CHECK_INTERVAL_MS };
