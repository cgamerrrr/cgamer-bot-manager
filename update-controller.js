'use strict';
const semver = require('semver');

const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
function isNewerStable(current, candidate) {
  // Beta releases are valid updates when their semantic version is newer.
  // This allows 1.5.0 -> 1.6.0-beta while still rejecting older versions.
  return !!(semver.valid(current) && semver.valid(candidate) && semver.gt(candidate, current));
}

function createUpdateController({ app, updater, onState = () => {}, onReady = () => {}, beforeInstall = () => {}, getChannel = () => 'latest',
  schedule = setInterval, unschedule = clearInterval, sanitizeError=e=>e?.message||String(e) }) {
  let state = { status: 'idle', message: 'Проверка обновлений ещё не выполнялась.', version: null, percent: 0 };
  let timer = null, checking = false, installing = false, setup = false;
  const current = () => app.getVersion();
  const isNew = version => isNewerStable(current(), version);
  function update(status, message, extra = {}) {
    state = { status, message, version: null, percent: 0, ...extra };
    onState(state);
  }
  function noUpdate(info) {
    const older = info?.version && semver.valid(info.version) && semver.valid(current()) && semver.lt(info.version, current());
    update('current', older
      ? 'Установленная версия (' + current() + ') новее опубликованной (' + info.version + ').'
      : 'Установлена актуальная версия (' + current() + ').', { version: current() });
  }
  function fail(error) {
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
    update('checking', 'Проверяем наличие новой версии…');
    try {
      Promise.resolve(updater.checkForUpdates()).then(result => {
        if (result?.downloadPromise) Promise.resolve(result.downloadPromise).catch(fail);
        checking = false;
        // Некоторые провайдеры возвращают null (например, неподдерживаемая среда).
        if (state.status === 'checking') update('idle', 'Сервис обновлений не вернул результат. Можно повторить проверку.');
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
      // Electron-updater проверяет собственные метаданные, хэш и подпись до установки.
      updater.quitAndInstall(false, true);
      return { ok: true, message: 'Перезапуск для установки обновления.' };
    } catch (error) {
      installing = false; fail(error);
      return { ok: false, message: state.message };
    }
  }
  function applyChannel(value) {
    const channel = value === 'beta' ? 'beta' : 'latest';
    updater.channel = channel;
    updater.allowPrerelease = channel === 'beta';
    // Setting updater.channel enables downgrade behavior in electron-updater; keep it disabled.
    updater.allowDowngrade = false;
    return channel;
  }
  function setChannel(value) {
    if (['checking', 'available', 'downloading', 'downloaded'].includes(state.status)) {
      return { ok: false, message: 'Сначала дождись завершения текущего обновления.' };
    }
    const channel = applyChannel(value);
    update('idle', channel === 'beta' ? 'Выбран канал тестовых обновлений.' : 'Выбран стабильный канал обновлений.', { channel });
    if (setup) check();
    return { ok: true, message: channel === 'beta' ? 'Включены тестовые обновления.' : 'Включены стабильные обновления.', channel };
  }
  function start() {
    if (setup) return;
    setup = true;
    if (!app.isPackaged) { update('dev', 'Проверка обновлений доступна только в установленной версии.'); return; }
    updater.autoDownload = true;
    updater.autoInstallOnAppQuit = false;
    // Keep stable installs on GitHub's /releases/latest endpoint.
    // Enabling prereleases switches electron-updater to the Releases Atom feed,
    // which can resolve an unsuitable release and produce broken asset URLs.
    updater.allowDowngrade = false;
    updater.disableWebInstaller = true;
    applyChannel(getChannel());
    const baseSupports = updater.isUpdateSupported;
    updater.isUpdateSupported = info => isNew(info?.version) &&
      (typeof baseSupports === 'function' ? baseSupports.call(updater, info) : true);
    // Сравнение версий и скачивание выполняет electron-updater.
    // Дополнительная проверка защищает интерфейс и ручную установку от старых/предварительных релизов.
    updater.on('update-available', info => {
      if (!isNew(info?.version)) { noUpdate(info); return; }
      update('available', 'Найдена версия ' + info.version + '. Начинается загрузка…', { version: info.version });
    });
    updater.on('update-not-available', noUpdate);
    updater.on('download-progress', progress => {
      if (!isNew(state.version) || !['available', 'downloading'].includes(state.status)) return;
      const percent = Math.max(0, Math.min(100, Math.round(Number(progress.percent) || 0)));
      update('downloading', 'Загрузка обновления: ' + percent + '%', { version: state.version, percent });
    });
    updater.on('update-downloaded', info => {
      if (!isNew(info?.version)) { noUpdate(info); return; }
      update('downloaded', 'Версия ' + info.version + ' загружена. Можно установить обновление.', { version: info.version, percent: 100 });
      onReady(info, install);
    });
    updater.on('error', fail);
    check();
    timer = schedule(check, CHECK_INTERVAL_MS);
    timer?.unref?.();
  }
  function stop() { if (timer !== null) unschedule(timer); timer = null; }
  return { start, check, install, stop, setChannel, getState: () => ({ ...state, channel: updater.channel || 'latest' }) };
}
module.exports = { createUpdateController, isNewerStable, CHECK_INTERVAL_MS };
