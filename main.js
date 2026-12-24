'use strict';
const { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, safeStorage, dialog, Notification } = require('electron');
const { spawn } = require('child_process');
const { autoUpdater } = require('electron-updater');
const fs = require('fs');
const path = require('path');
const readline = require('node:readline');
const { LANGUAGES, normalizeTranslationSettings } = require('./translation-config');
const { createUpdateController } = require('./update-controller');

let win = null;
let tray = null;
let bot = null;
let restartTimer = null;
let restartAttempt = 0;
let quitting = false;
let stoppingByUser = false;
let backupTimer = null;
let twitchWasDisconnected = false;
let twitchConnected = false;
const notificationTimes = new Map();
let logBuffer = [];
let translationBuffer = [];
let translationId = 0;
const MAX_TRANSLATION_LINES = 200;
const MAX_LOG_LINES = 800;
const BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
const MAX_AUTO_BACKUPS = 7;

const dataDir = app.getPath('userData');
const configPath = path.join(dataDir, 'settings.json');
const profilesPath = path.join(dataDir, 'fish_data.json');
let settings = { autoStartBot: true, autoRestartBot: true, launchAtLogin: false, startMinimized: false, oauthEncrypted: '', ...normalizeTranslationSettings() };

function log(level, message) {
  const entry = { time: new Date().toLocaleTimeString('ru-RU'), level, message: String(message).slice(0, 2000) };
  logBuffer.push(entry);
  if (logBuffer.length > MAX_LOG_LINES) logBuffer.shift();
  if (win && !win.isDestroyed()) win.webContents.send('log-entry', entry);
  const lower = entry.message.toLowerCase();
  if (entry.level === 'error' && (lower.includes('ошибка twitch') || lower.includes('критическая ошибка') || lower.includes('ошибка запуска процесса'))) {
    notify('Ошибка CGamer Bot', entry.message, 'bot-error');
  }
  if (lower.includes('подключено к twitch')) {
    if (twitchWasDisconnected) notify('Twitch подключён', 'Связь с Twitch восстановлена.');
    twitchConnected = true;
    twitchWasDisconnected = false;
    sendStatus();
  } else if (lower.includes('отключение от twitch') || lower.includes('не удалось подключиться к twitch')) {
    twitchConnected = false;
    if (!twitchWasDisconnected) notify('Потеряно подключение Twitch', 'Бот пытается восстановить соединение автоматически.');
    twitchWasDisconnected = true;
    sendStatus();
  }
}
function notify(title, body, key = title) {
  if (!Notification.isSupported()) return;
  const now = Date.now();
  if (now - (notificationTimes.get(key) || 0) < 60_000) return;
  notificationTimes.set(key, now);
  try { new Notification({ title, body, silent: true }).show(); } catch (e) { log('warn', `Не удалось показать уведомление Windows: ${e.message}`); }
}
function createAutomaticBackup() {
  try {
    if (!fs.existsSync(profilesPath)) return false;
    const backupDir = path.join(dataDir, 'backups');
    fs.mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const destination = path.join(backupDir, `fish_data-${stamp}.json`);
    fs.copyFileSync(profilesPath, destination);
    const backups = fs.readdirSync(backupDir)
      .filter(name => /^fish_data-.*\.json$/.test(name))
      .map(name => ({ name, time: fs.statSync(path.join(backupDir, name)).mtimeMs }))
      .sort((a, b) => b.time - a.time);
    for (const old of backups.slice(MAX_AUTO_BACKUPS)) fs.unlinkSync(path.join(backupDir, old.name));
    log('info', `Автоматическая резервная копия создана: ${path.basename(destination)}`);
    return true;
  } catch (e) {
    log('error', `Не удалось создать автоматическую резервную копию: ${e.message}`);
    notify('Ошибка резервного копирования', e.message);
    return false;
  }
}
function startBackupSchedule() {
  createAutomaticBackup();
  clearInterval(backupTimer);
  backupTimer = setInterval(createAutomaticBackup, BACKUP_INTERVAL_MS);
  backupTimer.unref?.();
}
function loadSettings() {
  try {
    if (fs.existsSync(configPath)) settings = { ...settings, ...JSON.parse(fs.readFileSync(configPath, 'utf8')) };
  } catch (e) { log('error', `Не удалось прочитать настройки: ${e.message}`); }
  settings = { ...settings, ...normalizeTranslationSettings(settings) };
}
function saveSettings() {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(configPath, JSON.stringify(settings, null, 2), { mode: 0o600 });
}
function getToken() {
  if (!settings.oauthEncrypted) return '';
  try {
    if (!safeStorage.isEncryptionAvailable()) return '';
    return safeStorage.decryptString(Buffer.from(settings.oauthEncrypted, 'base64'));
  } catch (e) { log('error', `Не удалось расшифровать токен Twitch: ${e.message}`); return ''; }
}
function botFile() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'app.asar.unpacked', 'dist', 'bot.bundle.cjs')
    : path.join(__dirname, 'dist', 'bot.bundle.cjs');
}
function setLoginStartup(enabled) {
  try { app.setLoginItemSettings({ openAtLogin: !!enabled, path: process.execPath, args: settings.startMinimized ? ['--start-minimized'] : [] }); }
  catch (e) { log('error', `Не удалось настроить автозапуск Windows: ${e.message}`); }
}
function botStatus() { return { running: !!bot && bot.exitCode === null, pid: bot?.pid || null, autoStartBot: settings.autoStartBot, twitchConnected, twitchState: twitchConnected ? 'Подключён к Twitch' : (bot ? (twitchWasDisconnected ? 'Нет связи — переподключение…' : 'Подключение к Twitch…') : 'Бот остановлен') }; }
function startBot(isAutomaticRestart = false) {
  if (bot && bot.exitCode === null) return { ok: true, message: bot.killed ? 'Бот завершает остановку. Подожди несколько секунд.' : 'Бот уже работает.' };
  const token = getToken();
  if (!token) return { ok: false, message: 'Сначала добавь OAuth-токен Twitch в настройках.' };
  const file = botFile();
  if (!fs.existsSync(file)) return { ok: false, message: `Не найден файл бота: ${file}. Сначала собери приложение.` };
  stoppingByUser = false;
  clearTimeout(restartTimer);
  if (!isAutomaticRestart) restartAttempt = 0;
  twitchConnected = false;
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', TWITCH_OAUTH: token, DATA_FILE: profilesPath, PORT: '0', HOST: '127.0.0.1',
    CGAMER_AUTO_TRANSLATE: String(settings.translationEnabled),
    CGAMER_TRANSLATION_TARGET: settings.translationTarget
  };
  try {
    const child = spawn(process.execPath, [file], { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
    bot = child;
    const startedAt = Date.now();
    log('info', 'Запуск cgamer_bot…');
    // readline сохраняет UTF-8 и целые строки при разделении stdout на части.
    readline.createInterface({ input: child.stdout }).on('line', line => { if (line) log('info', line); });
    readline.createInterface({ input: child.stderr }).on('line', line => { if (line) log('error', line); });
    child.on('message', message => {
      if (child !== bot || message?.type !== 'translation' || !message.entry) return;
      const item = message.entry;
      const entry = {
        id: ++translationId, time: new Date().toLocaleTimeString('ru-RU'),
        username: String(item.username || '').slice(0, 50),
        text: String(item.text || '').slice(0, 500), translated: String(item.translated || '').slice(0, 4000),
        from: String(item.from || '').slice(0, 15), to: String(item.to || '').slice(0, 15),
        mode: item.mode === 'manual' ? 'manual' : 'auto', sentToChat: item.sentToChat === true,
        chatText: String(item.chatText || '').slice(0, 500)
      };
      translationBuffer.push(entry);
      if (translationBuffer.length > MAX_TRANSLATION_LINES) translationBuffer.shift();
      if (win && !win.isDestroyed()) win.webContents.send('translation-entry', entry);
    });
    child.on('error', e => { log('error', `Ошибка запуска процесса: ${e.message}`); notify('Ошибка запуска CGamer Bot', e.message); });
    child.on('exit', (code, signal) => {
      log(code === 0 ? 'info' : 'error', `Процесс бота завершился (код ${code}, сигнал ${signal || 'нет'}).`);
      const wasExpected = stoppingByUser || quitting;
      const crashed = code !== 0 && !wasExpected;
      if (bot === child) bot = null;
      twitchConnected = false;
      if (Date.now() - startedAt > 5 * 60 * 1000) restartAttempt = 0;
      if (crashed) notify('CGamer Bot аварийно завершился', 'Менеджер попробует автоматически перезапустить бота.');
      if (crashed && settings.autoRestartBot && !quitting) {
        const delay = Math.min(5000 * (2 ** restartAttempt), 60000);
        restartAttempt = Math.min(restartAttempt + 1, 4);
        log('warn', `Повторный запуск через ${Math.round(delay / 1000)} сек. (попытка ${restartAttempt})…`);
        restartTimer = setTimeout(() => startBot(true), delay);
      }
      sendStatus();
    });
    sendStatus();
    return { ok: true, message: 'Команда запуска отправлена.' };
  } catch (e) { log('error', `Не удалось запустить бота: ${e.message}`); return { ok: false, message: e.message }; }
}
function stopBot() {
  stoppingByUser = true;
  clearTimeout(restartTimer);
  if (!bot) return { ok: true, message: 'Бот уже остановлен.' };
  const current = bot;
  try { current.kill(); log('warn', 'Остановка бота по команде пользователя.'); }
  catch (e) { log('error', `Ошибка остановки: ${e.message}`); }
  sendStatus();
  return { ok: true, message: 'Команда остановки отправлена.' };
}
function sendStatus() { if (win && !win.isDestroyed()) win.webContents.send('bot-status', botStatus()); }
function createWindow() {
  win = new BrowserWindow({ width: 1180, height: 780, minWidth: 920, minHeight: 640, show: false, backgroundColor: '#0b1020', title: 'CGamer Bot Manager', webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => { if (!settings.startMinimized && !process.argv.includes('--start-minimized')) win.show(); });
  win.on('close', e => { if (!quitting) { e.preventDefault(); win.hide(); } });
}
function createTray() {
  const icon = nativeImage.createFromDataURL('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAJUlEQVQ4T2NkoBAwUqifgXH///8ZGBgY/jMwMDAwMDAwGg0MAAB0GgQBGZ8D2QAAAABJRU5ErkJggg==');
  tray = new Tray(icon);
  tray.setToolTip('CGamer Bot Manager');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Открыть панель', click: () => { win.show(); win.focus(); } },
    { label: 'Запустить бота', click: () => { const r = startBot(); if (!r.ok) log('warn', r.message); } },
    { label: 'Остановить бота', click: () => stopBot() },
    { type: 'separator' },
    { label: 'Выход', click: () => { quitting = true; stopBot(); app.quit(); } }
  ]));
  tray.on('double-click', () => { win.show(); win.focus(); });
}


const updates = createUpdateController({
  app, updater: autoUpdater,
  onState(state) {
    if (state.status !== 'downloading') log(state.status === 'error' ? 'error' : 'info', `[Обновление] ${state.message}`);
    if (win && !win.isDestroyed()) win.webContents.send('update-status', state);
  },
  onReady(info, install) {
    if (!win || win.isDestroyed()) return;
    dialog.showMessageBox(win, {
      type: 'info', title: 'Обновление готово',
      message: `CGamer Bot Manager ${info.version} загружен.`,
      detail: 'Приложение будет перезапущено для установки обновления.',
      buttons: ['Установить и перезапустить', 'Позже'], defaultId: 0, cancelId: 1
    }).then(({ response }) => { if (response === 0) install(); })
      .catch(e => log('error', `Не удалось показать диалог обновления: ${e.message}`));
  },
  beforeInstall() {
    quitting = true;
    stopBot();
  }
});
ipcMain.handle('get-initial', () => ({
  version: app.getVersion(), status: botStatus(), update: updates.getState(),
  logs: logBuffer, translations: translationBuffer, languages: LANGUAGES,
  settings: {
    autoStartBot: settings.autoStartBot, autoRestartBot: settings.autoRestartBot,
    launchAtLogin: settings.launchAtLogin, startMinimized: settings.startMinimized,
    hasToken: !!settings.oauthEncrypted, ...normalizeTranslationSettings(settings)
  },
  profileFile: profilesPath
}));
ipcMain.handle('update-check', () => updates.check());
ipcMain.handle('update-install', () => updates.install());
ipcMain.handle('bot-start', () => startBot());
ipcMain.handle('bot-stop', () => stopBot());
ipcMain.handle('settings-save', (_e, input) => {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, message: 'Некорректные настройки.' };
  if (!LANGUAGES.some(language => language.code === input.translationTarget)) {
    return { ok: false, message: 'Выбери поддерживаемый язык перевода.' };
  }
  const previous = { ...settings };
  if (typeof input.oauth === 'string' && input.oauth.trim()) {
    const token = input.oauth.trim();
    if (!/^oauth:[A-Za-z0-9]+$/i.test(token)) return { ok: false, message: 'Неверный формат токена. Вставь Twitch OAuth-токен, начинающийся с oauth:.' };
    if (!safeStorage.isEncryptionAvailable()) return { ok: false, message: 'Защищённое хранилище Windows недоступно. Токен не сохранён.' };
    settings.oauthEncrypted = safeStorage.encryptString(token).toString('base64');
  }
  settings.autoStartBot = input.autoStartBot === true;
  settings.autoRestartBot = input.autoRestartBot !== false;
  settings.launchAtLogin = input.launchAtLogin === true;
  settings.startMinimized = input.startMinimized === true;
  Object.assign(settings, normalizeTranslationSettings(input));
  try { saveSettings(); setLoginStartup(settings.launchAtLogin); }
  catch (e) { settings = previous; return { ok: false, message: `Не удалось сохранить настройки: ${e.message}` }; }
  const changed = previous.translationEnabled !== settings.translationEnabled || previous.translationTarget !== settings.translationTarget;
  if (changed && bot && !bot.killed) {
    if (!bot.connected) return { ok: true, hasToken: !!settings.oauthEncrypted, message: 'Настройки сохранены. Перезапусти бота для применения перевода.' };
    bot.send({ type: 'translation-settings', settings: normalizeTranslationSettings(settings) }, error => {
      if (error) log('warn', 'Не удалось применить настройки перевода к процессу. Перезапусти бота.');
    });
  }
  return { ok: true, hasToken: !!settings.oauthEncrypted, message: 'Настройки сохранены.' };
});
ipcMain.handle('backup-create', async () => {
  if (!fs.existsSync(profilesPath)) return { ok: false, message: 'Файл профилей пока не создан.' };
  const { filePath, canceled } = await dialog.showSaveDialog(win, { title: 'Сохранить резервную копию профилей', defaultPath: `cgamer-profiles-${new Date().toISOString().slice(0,10)}.json`, filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (canceled || !filePath) return { ok: false, message: 'Сохранение отменено.' };
  fs.copyFileSync(profilesPath, filePath); return { ok: true, message: `Резервная копия сохранена: ${filePath}` };
});
ipcMain.handle('open-data-folder', () => require('electron').shell.openPath(dataDir));

app.whenReady().then(() => {
  loadSettings();
  createWindow(); createTray(); setLoginStartup(settings.launchAtLogin);
  startBackupSchedule();
  updates.start();
  if (settings.autoStartBot && getToken()) startBot();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); else { win.show(); win.focus(); } });
});
app.on('before-quit', () => { quitting = true; stoppingByUser = true; clearTimeout(restartTimer); clearInterval(backupTimer); updates.stop(); if (bot) { try { bot.kill(); } catch {} } });
app.on('window-all-closed', () => {});
