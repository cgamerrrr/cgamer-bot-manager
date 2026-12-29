'use strict';

const fs = require('node:fs');
const path = require('node:path');

const API = 'https://api.github.com';
const OWNER = 'cgamerrrr';
const REPO = 'cgamer-ui-diagnostics';

function createDiagnosticGitHub({ axios, safeStorage, dataDir, openExternal = async () => {} }) {
  const configPath = path.join(dataDir, 'github-diagnostics.json');
  const tokenPath = path.join(dataDir, 'github-diagnostics-token.bin');
  let deviceSession = null;
  let username = '';

  function readConfig() {
    try {
      const value = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      return { clientId: typeof value.clientId === 'string' ? value.clientId.slice(0, 100) : '' };
    } catch { return { clientId: '' }; }
  }
  function writeConfig(config) {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(configPath, JSON.stringify({ clientId: config.clientId }, null, 2), { mode: 0o600 });
  }
  function readToken() {
    try {
      if (!fs.existsSync(tokenPath) || !safeStorage.isEncryptionAvailable()) return '';
      return safeStorage.decryptString(fs.readFileSync(tokenPath));
    } catch { return ''; }
  }
  function writeToken(token) {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Защищённое хранилище Windows недоступно.');
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(tokenPath, safeStorage.encryptString(token), { mode: 0o600 });
  }
  function headers(token) {
    return { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  }
  async function validateToken(token) {
    const user = await axios.get(API + '/user', { headers: headers(token), timeout: 15000 });
    const repo = await axios.get(API + '/repos/' + OWNER + '/' + REPO, { headers: headers(token), timeout: 15000 });
    if (repo.data?.private !== true) throw new Error('Целевой репозиторий должен быть приватным.');
    if (!repo.data?.permissions?.push) throw new Error('У GitHub-аккаунта нет права записи в приватный репозиторий диагностики.');
    return { username: String(user.data?.login || ''), defaultBranch: String(repo.data?.default_branch || 'main') };
  }
  async function state() {
    const config = readConfig(), token = readToken();
    if (!token) return { configured: !!config.clientId, connected: false, username: '' };
    try {
      const identity = await validateToken(token);
      username = identity.username;
      return { configured: !!config.clientId, connected: true, username };
    } catch {
      return { configured: !!config.clientId, connected: false, username: '', needsReauthorization: true };
    }
  }
  async function startDeviceFlow(clientId) {
    const id = String(clientId || readConfig().clientId || '').trim();
    if (!/^[A-Za-z0-9]{10,100}$/.test(id)) throw new Error('Укажи корректный Client ID GitHub OAuth App.');
    writeConfig({ clientId: id });
    const response = await axios.post('https://github.com/login/device/code',
      new URLSearchParams({ client_id: id, scope: 'repo' }).toString(),
      { headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, timeout: 15000, maxRedirects: 0 });
    const data = response.data || {};
    if (!data.device_code || !data.user_code || !data.verification_uri) throw new Error('GitHub не выдал код авторизации. Проверь Client ID и настройку Device Flow.');
    deviceSession = { deviceCode: data.device_code, clientId: id, interval: Math.max(5, Number(data.interval) || 5), expiresAt: Date.now() + Math.max(60, Number(data.expires_in) || 900) * 1000, nextPollAt: 0 };
    return { userCode: data.user_code, verificationUri: data.verification_uri, interval: deviceSession.interval, expiresIn: Number(data.expires_in) || 900 };
  }
  async function pollDeviceFlow() {
    if (!deviceSession) throw new Error('Сначала запроси код подключения GitHub.');
    if (Date.now() >= deviceSession.expiresAt) { deviceSession = null; throw new Error('Код авторизации истёк. Запроси новый.'); }
    if (Date.now() < deviceSession.nextPollAt) return { pending: true, message: 'Подтверди доступ на странице GitHub и повтори проверку через несколько секунд.' };
    deviceSession.nextPollAt = Date.now() + deviceSession.interval * 1000;
    const response = await axios.post('https://github.com/login/oauth/access_token',
      new URLSearchParams({ client_id: deviceSession.clientId, device_code: deviceSession.deviceCode, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' }).toString(),
      { headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, timeout: 15000, maxRedirects: 0 });
    const data = response.data || {};
    if (data.error === 'authorization_pending') return { pending: true, message: 'Ожидаю подтверждения GitHub. Повтори проверку через несколько секунд.' };
    if (data.error === 'slow_down') { deviceSession.interval += 5; deviceSession.nextPollAt = Date.now() + deviceSession.interval * 1000; return { pending: true, message: 'GitHub попросил подождать немного дольше.' }; }
    if (data.error === 'expired_token' || data.error === 'access_denied') { const reason = data.error; deviceSession = null; throw new Error(reason === 'expired_token' ? 'Код авторизации истёк. Запроси новый.' : 'Авторизация GitHub отменена.'); }
    if (!data.access_token) throw new Error('GitHub не выдал токен авторизации.');
    const identity = await validateToken(data.access_token);
    writeToken(data.access_token);
    username = identity.username;
    deviceSession = null;
    return { connected: true, username };
  }
  async function disconnect() {
    deviceSession = null; username = '';
    try { if (fs.existsSync(tokenPath)) fs.unlinkSync(tokenPath); } catch {}
    return { ok: true };
  }
  async function uploadContent(token, branch, filePath, destination, message) {
    const buffer = fs.readFileSync(filePath);
    if (!buffer.length || buffer.length > 18 * 1024 * 1024) throw new Error('Файл ' + path.basename(filePath) + ' пустой или превышает лимит 18 МБ.');
    await axios.put(API + '/repos/' + OWNER + '/' + REPO + '/contents/' + destination, {
      message, content: buffer.toString('base64'), branch
    }, { headers: { ...headers(token), 'Content-Type': 'application/json' }, timeout: 60000, maxRedirects: 0 });
  }
  async function sendDiagnostic({ screenshotPath, screenshotPaths, reportPath, jsonPath, layoutPath, description, appVersion }) {
    const token = readToken();
    if (!token) throw new Error('Сначала подключи GitHub в настройках диагностики.');
    const identity = await validateToken(token);
    const screenshots = Array.isArray(screenshotPaths) && screenshotPaths.length ? screenshotPaths.filter(file => file && fs.existsSync(file)) : [screenshotPath];
    const required = [...screenshots, reportPath, jsonPath];
    if (required.some(file => !file || !fs.existsSync(file))) throw new Error('Не найдены файлы диагностики. Сделай скриншот и подготовь обращение заново.');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const folder = 'diagnostics/' + stamp;
    const files = [
      ...screenshots.map((file, index) => ({ path: file, name: 'screenshots/screenshot-' + String(index + 1).padStart(2, '0') + (path.extname(file).toLowerCase() || '.png') })),
      { path: reportPath, name: 'description.md' },
      { path: jsonPath, name: 'report.json' }
    ];
    if (layoutPath && fs.existsSync(layoutPath)) files.push({ path: layoutPath, name: 'layout-diagnostic.json' });
    for (const file of files) await uploadContent(token, identity.defaultBranch, file.path, folder + '/' + file.name, 'Добавить диагностику интерфейса ' + stamp);
    const links = files.map(file => '- [' + file.name + '](https://github.com/' + OWNER + '/' + REPO + '/blob/' + encodeURIComponent(identity.defaultBranch) + '/' + folder + '/' + file.name + ')').join('\n');
    const body = [
      '## Диагностика CGamer Bot Manager', '',
      '- Версия приложения: ' + String(appVersion || 'неизвестна'),
      '- Отправлено: ' + new Date().toISOString(),
      '- Отправитель: @' + identity.username, '',
      '## Описание проблемы', '',
      String(description || '').trim().slice(0, 3000), '',
      '## Файлы диагностики', '', links, '',
      '> Файлы загружены автоматически приложением в приватный репозиторий. Перед отправкой пользователь подтвердил проверку вложений.'
    ].join('\n');
    const issue = await axios.post(API + '/repos/' + OWNER + '/' + REPO + '/issues', {
      title: '[UI] Диагностика CGamer Bot Manager ' + String(appVersion || ''),
      body
    }, { headers: { ...headers(token), 'Content-Type': 'application/json' }, timeout: 30000, maxRedirects: 0 });
    return { ok: true, issueNumber: issue.data.number, issueUrl: issue.data.html_url, username: identity.username, files: files.map(file => file.name) };
  }
  async function openAuthorizationPage(url) {
    if (url !== 'https://github.com/login/device') throw new Error('Недопустимый адрес авторизации.');
    await openExternal(url);
    return { ok: true };
  }
  return { state, startDeviceFlow, pollDeviceFlow, disconnect, sendDiagnostic, openAuthorizationPage };
}

module.exports = { createDiagnosticGitHub };
