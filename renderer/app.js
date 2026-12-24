const $ = id => document.getElementById(id);
let currentStatus = { running: false };
let languageNames = new Map();
let translationIds = new Set();
let lastClearedId = 0;
let savedTranslation = { translationEnabled: false, translationTarget: 'ru' };
function updateTranslationSummary() {
  const enabled = savedTranslation.translationEnabled;
  const lang = languageNames.get(savedTranslation.translationTarget) || savedTranslation.translationTarget;
  $('translationDot').className = 'dot ' + (enabled ? 'green' : '');
  $('translationStatus').textContent = enabled ? `Автоперевод включён · ${lang}` : 'Автоперевод выключен';
}
function addTranslation(entry) {
  if (!entry || translationIds.has(entry.id) || entry.id <= lastClearedId) return;
  translationIds.add(entry.id);
  const target = $('translationFeed');
  target.querySelector('.empty')?.remove();
  const card = document.createElement('article');
  card.className = 'translation-entry';
  card.dataset.id = entry.id;
  const meta = document.createElement('div');
  meta.className = 'translation-meta';
  const author = document.createElement('b');
  author.textContent = '@' + entry.username;
  const pair = document.createElement('span');
  pair.className = 'translation-pair';
  pair.textContent = (languageNames.get(entry.from) || entry.from) + ' → ' + (languageNames.get(entry.to) || entry.to);
  const time = document.createElement('time');
  time.textContent = entry.time;
  meta.append(author, pair, time);
  const original = document.createElement('p');
  original.className = 'translation-original';
  original.textContent = entry.text;
  const translated = document.createElement('p');
  translated.className = 'translation-result';
  translated.textContent = entry.translated;
  const delivery = document.createElement('small');
  delivery.className = 'translation-delivery ' + (entry.sentToChat ? 'sent' : 'failed');
  delivery.textContent = (entry.mode === 'manual' ? 'Ручной перевод' : 'Автоперевод') + ' · ' + (entry.sentToChat ? 'Отправлен в Twitch' : 'Не удалось отправить в Twitch');
  card.append(meta, original, translated, delivery);
  // История и живые события могут прийти в разном порядке при запуске.
  const before = Array.from(target.children).find(el => Number(el.dataset.id) < entry.id);
  target.insertBefore(card, before || null);
  while (target.children.length > 200) {
    translationIds.delete(Number(target.lastElementChild.dataset.id));
    target.lastElementChild.remove();
  }
}
$('clearTranslations').addEventListener('click', () => {
  lastClearedId = Math.max(lastClearedId, ...translationIds);
  translationIds.clear();
  $('translationFeed').replaceChildren(Object.assign(document.createElement('div'), { className: 'empty', textContent: 'Экран очищен. Новые переводы появятся здесь.' }));
});
window.cgamer.onTranslation(addTranslation);
const commandGroups = [
  ['!помощь / !help','Список доступных команд'],['!профиль / !profile','Профиль игрока, уровень и улов'],['!баланс / !balance','Баланс монет и опыт'],['!рыбалка / !рыба / !fish','Поймать рыбу и получить награду'],['!ежедневно / !daily','Ежедневная награда'],['!магазин / !shop','Посмотреть магазин удочек'],['!купить / !buy','Купить улучшенную или золотую удочку'],['!топ / !top','Рейтинг по количеству монет'],['!топрыбаки / !fishtop','Рейтинг рыбаков'],['!погода / !weather [город]','Текущая погода'],['!время / !time [город]','Местное время в городе'],['!курс / !rate [валюта]','Курс валюты по данным ЦБ РФ'],['!конверт / !money [сумма] [валюта]','Конвертация валюты в рубли'],['!перевод / !translate [текст]','Перевод сообщения на русский'],['!на [язык] [текст]','Перевод с русского на выбранный язык']
];
function toast(text){const el=$('toast');el.textContent=text;el.classList.add('show');setTimeout(()=>el.classList.remove('show'),3500)}
function addLog(entry){const row=document.createElement('div');row.className='log-entry';for(const [cls,txt] of [['log-time',entry.time],['log-level '+entry.level,entry.level],['log-message',entry.message]]){const span=document.createElement('span');span.className=cls;span.textContent=txt;row.appendChild(span)}for(const id of ['allLogs','recentLogs']){const target=$(id);if(target.querySelector('.empty'))target.innerHTML='';target.appendChild(row.cloneNode(true));target.scrollTop=target.scrollHeight}while($('allLogs').children.length>800)$('allLogs').firstChild.remove();while($('recentLogs').children.length>5)$('recentLogs').firstChild.remove()}
function updateStatus(s){currentStatus=s;const running=!!s.running;$('mainStatus').textContent=running?'Работает':'Остановлен';$('statusDetail').textContent=running?`Процесс PID: ${s.pid||'—'}`:'Ожидает запуска';$('statusLabel').textContent=running?(s.twitchState||'Подключение к Twitch…'):'Не подключён';$('mainDot').className='dot '+(running?(s.twitchConnected?'green':'blue'):'red');$('sideDot').className='dot '+(running?(s.twitchConnected?'green':'blue'):'red');$('sideStatus').textContent=running?'Бот работает':'Бот остановлен';$('startBtn').disabled=running;$('stopBtn').disabled=!running;$('startBtn').style.opacity=running?'.5':'1';$('stopBtn').style.opacity=running? '1':'.5'}
function showPage(name){document.querySelectorAll('.page').forEach(p=>p.classList.toggle('active',p.id===`page-${name}`));document.querySelectorAll('.nav').forEach(n=>n.classList.toggle('active',n.dataset.page===name));const titles={overview:'Панель управления',commands:'Команды бота',translations:'Переводы чата',logs:'Журнал событий',settings:'Настройки'};$('pageTitle').textContent=titles[name]||'CGamer Bot Manager'}
document.querySelectorAll('.nav').forEach(b=>b.addEventListener('click',()=>showPage(b.dataset.page)));document.querySelectorAll('[data-goto]').forEach(b=>b.addEventListener('click',()=>showPage(b.dataset.goto)));
$('commandGrid').innerHTML=commandGroups.map(([cmd,desc])=>`<div class="command-item"><code>${cmd}</code><span>${desc}</span></div>`).join('');
$('startBtn').addEventListener('click',async()=>{const r=await window.cgamer.start();toast(r.message)});$('stopBtn').addEventListener('click',async()=>{const r=await window.cgamer.stop();toast(r.message)});
$('saveSettings').addEventListener('click', async () => {
  const btn = $('saveSettings');
  btn.disabled = true;
  const input = {
    oauth: $('oauth').value, autoStartBot: $('autoStartBot').checked,
    autoRestartBot: $('autoRestartBot').checked, launchAtLogin: $('launchAtLogin').checked,
    startMinimized: $('startMinimized').checked,
    translationEnabled: $('translationEnabled').checked, translationTarget: $('translationTarget').value
  };
  try {
    const r = await window.cgamer.saveSettings(input);
    $('saveMessage').textContent = r.message;
    if (r.ok) {
      $('oauth').value = '';
      $('tokenHint').textContent = r.hasToken ? 'OAuth-токен сохранён в защищённом хранилище Windows.' : 'Токен ещё не добавлен. Вставь значение, начинающееся с oauth:.';
      savedTranslation = { translationEnabled: input.translationEnabled, translationTarget: input.translationTarget };
      updateTranslationSummary();
    }
    toast(r.message);
  } catch (error) { toast('Не удалось сохранить настройки: ' + error.message); }
  finally { btn.disabled = false; }
});
$('backupBtn').addEventListener('click',async()=>{const r=await window.cgamer.backup();toast(r.message)});$('folderBtn').addEventListener('click',()=>window.cgamer.openDataFolder());$('openFolder').addEventListener('click',()=>window.cgamer.openDataFolder());$('clearLogs').addEventListener('click',()=>{$('allLogs').innerHTML='<div class="empty">Экран журнала очищен. Новые события появятся здесь.</div>'});
window.cgamer.onLog(addLog);window.cgamer.onStatus(updateStatus);
window.cgamer.initial().then(data => {
  updateStatus(data.status); updateUpdateUI(data.update);
  $('appVersion').textContent = `Версия ${data.version}`;
  $('currentVersion').textContent = `Установленная версия: ${data.version}`;
  $('autoStartBot').checked = data.settings.autoStartBot;
  $('autoRestartBot').checked = data.settings.autoRestartBot !== false;
  $('launchAtLogin').checked = data.settings.launchAtLogin;
  $('startMinimized').checked = data.settings.startMinimized;
  $('translationEnabled').checked = data.settings.translationEnabled;
  savedTranslation = { translationEnabled: data.settings.translationEnabled, translationTarget: data.settings.translationTarget };
  languageNames = new Map(data.languages.map(x => [x.code, x.name]));
  $('translationTarget').replaceChildren(...data.languages.map(({code, name}) => new Option(name, code)));
  $('translationTarget').value = savedTranslation.translationTarget;
  $('translationTarget').disabled = false;
  $('saveSettings').disabled = false;
  updateTranslationSummary();
  $('tokenHint').textContent = data.settings.hasToken ? 'OAuth-токен уже сохранён в защищённом хранилище Windows.' : 'Токен ещё не добавлен. Вставь значение, начинающееся с oauth:.';
  $('profileState').textContent = 'Локально';
  if (data.logs.length) { $('recentLogs').innerHTML = ''; $('allLogs').innerHTML = ''; data.logs.forEach(addLog); }
  data.translations.forEach(addTranslation);
}).catch(e => toast(`Ошибка интерфейса: ${e.message}`));

function updateUpdateUI(u) {
  if (!u) return;
  $('updateState').textContent = u.status === 'checking' ? 'Проверяем обновления…' :
    u.status === 'available' ? 'Доступно обновление' :
    u.status === 'downloading' ? `Загрузка обновления: ${u.percent || 0}%` :
    u.status === 'downloaded' ? 'Обновление загружено' :
    u.status === 'current' ? 'Приложение обновлено' :
    u.status === 'error' ? 'Ошибка обновления' :
    u.status === 'dev' ? 'Режим разработки' : 'Проверка обновлений';
  $('updateDetail').textContent = u.message || '';
  $('installUpdateRow').hidden = u.status !== 'downloaded';
  $('checkUpdatesBtn').disabled = ['checking', 'available', 'downloading', 'downloaded', 'dev'].includes(u.status);
}
$('checkUpdatesBtn').addEventListener('click', async () => {
  const r = await window.cgamer.checkUpdates();
  toast(r.message);
});
$('installUpdateBtn').addEventListener('click', async () => {
  const r = await window.cgamer.installUpdate();
  toast(r.message);
});
window.cgamer.onUpdateStatus(updateUpdateUI);
