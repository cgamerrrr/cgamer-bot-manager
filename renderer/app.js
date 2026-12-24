const $ = id => document.getElementById(id);
let logEntries=[];let clearedLogId=0;let ready=false;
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
function logRow(entry){const row=document.createElement('div');row.className='log-entry';for(const [cls,txt] of [['log-time',new Date(entry.time).toLocaleTimeString('ru-RU')],['log-level '+entry.level,entry.level],['log-message',entry.message]]){const span=document.createElement('span');span.className=cls;span.textContent=txt;row.append(span);}return row;}
function matchesLog(e){return ($('logLevel').value==='all'||e.level===$('logLevel').value)&&e.message.toLowerCase().includes($('logQuery').value.toLowerCase());}
function renderLogs(){const target=$('allLogs');target.replaceChildren(...logEntries.filter(e=>e.id>clearedLogId&&matchesLog(e)).map(logRow));if(!target.children.length)target.append(Object.assign(document.createElement('div'),{className:'empty',textContent:'Нет событий по фильтру.'}));target.scrollTop=target.scrollHeight;}
function addLog(entry){if(logEntries.some(e=>e.id===entry.id))return;logEntries.push(entry);logEntries.sort((a,b)=>a.id-b.id);if(logEntries.length>2000)logEntries.shift();const target=$('recentLogs');target.replaceChildren(...logEntries.slice(-5).map(logRow));renderLogs();}
$('logLevel').onchange=renderLogs;$('logQuery').oninput=renderLogs;
$('exportLogs').onclick=async()=>{try{toast((await window.cgamer.exportLogs({level:$('logLevel').value,query:$('logQuery').value})).message);}catch{toast('Не удалось экспортировать журнал.');}};
function updateStatus(s){currentStatus=s;$('channelBadge').textContent='● '+s.twitchChannel;$('channelName').textContent=s.twitchChannel;$('botName').textContent='Аккаунт бота: '+s.botUsername;$('welcomeBot').textContent=s.botUsername;const running=!!s.running;$('mainStatus').textContent=running?'Работает':'Остановлен';$('statusDetail').textContent=running?`Процесс PID: ${s.pid||'—'}`:'Ожидает запуска';$('statusLabel').textContent=running?(s.twitchState||'Подключение к Twitch…'):'Не подключён';$('mainDot').className='dot '+(running?(s.twitchConnected?'green':'blue'):'red');$('sideDot').className='dot '+(running?(s.twitchConnected?'green':'blue'):'red');$('sideStatus').textContent=running?'Бот работает':'Бот остановлен';$('startBtn').disabled=running;$('stopBtn').disabled=!running||s.connectionState==='stopping';$('restartBtn').disabled=!running||s.connectionState==='stopping';$('startBtn').style.opacity=running?'.5':'1';$('stopBtn').style.opacity=running? '1':'.5'}
function showPage(name){document.querySelectorAll('.page').forEach(p=>p.classList.toggle('active',p.id===`page-${name}`));document.querySelectorAll('.nav').forEach(n=>n.classList.toggle('active',n.dataset.page===name));const titles={overview:'Панель управления',commands:'Команды бота',translations:'Переводы чата',logs:'Журнал событий',settings:'Настройки'};$('pageTitle').textContent=titles[name]||'CGamer Bot Manager'}
document.querySelectorAll('.nav').forEach(b=>b.addEventListener('click',()=>showPage(b.dataset.page)));document.querySelectorAll('[data-goto]').forEach(b=>b.addEventListener('click',()=>showPage(b.dataset.goto)));
function renderCommands(settings){$('commandGrid').replaceChildren(...commandGroups.map(([cmd,desc])=>{
 const key=cmd.split(' ')[0];const item=document.createElement('div');item.className='command-item';
 const label=document.createElement('label');label.className='check';const box=document.createElement('input');box.type='checkbox';box.checked=!(settings.disabledCommands||[]).includes(key);box.dataset.command=key;
 const text=document.createElement('span');const code=document.createElement('code');code.textContent=cmd;const detail=document.createElement('small');detail.textContent=desc;text.append(code,detail);label.append(box,text);
 const delay=document.createElement('input');delay.type='number';delay.min=500;delay.max=60000;delay.step=500;delay.value=settings.commandCooldowns?.[key]??1500;delay.dataset.cooldown=key;delay.setAttribute('aria-label','Пауза '+key+' в миллисекундах');
 const wrapper=document.createElement('label');wrapper.textContent='Пауза, мс';wrapper.append(delay);item.append(label,wrapper);return item;
}));}
$('saveCommands').onclick=()=>{if(ready)$('saveSettings').click();};
function syncProviderFields(){const p=$('translationProvider').value;$('libreFields').hidden=p!=='libretranslate';$('providerKeyFields').hidden=p==='mymemory';$('providerKey').value='';}
$('translationProvider').onchange=syncProviderFields;
$('restartBtn').onclick=async()=>{try{toast((await window.cgamer.stop()).message);for(let i=0;i<60&&currentStatus.running;i++)await new Promise(r=>setTimeout(r,100));if(currentStatus.running)return toast('Бот ещё завершает работу.');toast((await window.cgamer.start()).message);}catch{toast('Ошибка перезапуска.');}};
$('startBtn').addEventListener('click',async()=>{const r=await window.cgamer.start();toast(r.message)});$('stopBtn').addEventListener('click',async()=>{const r=await window.cgamer.stop();toast(r.message)});
$('saveSettings').addEventListener('click', async () => {
  const btn = $('saveSettings');
  btn.disabled = true;
  const input = {
    oauth: $('oauth').value, botUsername:$('botUsername').value.trim(),twitchChannel:$('twitchChannel').value.trim(),autoReconnect:$('autoReconnect').checked,notificationsEnabled:$('notificationsEnabled').checked,
    translationProvider:$('translationProvider').value,libreEndpoint:$('libreEndpoint').value,providerKey:$('providerKey').value,
    disabledCommands:Array.from(document.querySelectorAll('[data-command]:not(:checked)'),x=>x.dataset.command),
    commandCooldowns:Object.fromEntries(Array.from(document.querySelectorAll('[data-cooldown]'),x=>[x.dataset.cooldown,Number(x.value)])), autoStartBot: $('autoStartBot').checked,
    autoRestartBot: $('autoRestartBot').checked, launchAtLogin: $('launchAtLogin').checked,
    startMinimized: $('startMinimized').checked,
    translationEnabled: $('translationEnabled').checked, translationTarget: $('translationTarget').value
  };
  try {
    const r = await window.cgamer.saveSettings(input);
    $('saveMessage').textContent = r.message;
    if (r.ok) {
      $('oauth').value = ''; $('providerKey').value='';
      $('tokenHint').textContent = r.hasToken ? 'OAuth-токен сохранён в защищённом хранилище Windows.' : 'Токен ещё не добавлен. Вставь значение, начинающееся с oauth:.';
      savedTranslation = { translationEnabled: input.translationEnabled, translationTarget: input.translationTarget };
      updateTranslationSummary();
    }
    toast(r.message);
  } catch (error) { toast('Не удалось сохранить настройки: ' + error.message); }
  finally { btn.disabled = false; }
});
$('backupBtn').addEventListener('click',async()=>{const r=await window.cgamer.backup();toast(r.message)});$('folderBtn').addEventListener('click',()=>window.cgamer.openDataFolder());$('openFolder').addEventListener('click',()=>window.cgamer.openDataFolder());$('clearLogs').addEventListener('click',()=>{clearedLogId=logEntries.at(-1)?.id||0;renderLogs();});
window.cgamer.onLog(addLog);window.cgamer.onStatus(updateStatus);
window.cgamer.initial().then(data => {
  updateStatus(data.status); updateUpdateUI(data.update);
  for(const key of ['botUsername','twitchChannel','translationProvider','libreEndpoint'])$(key).value=data.settings[key];
  for(const key of ['autoReconnect','notificationsEnabled'])$(key).checked=data.settings[key];
  renderCommands(data.settings);syncProviderFields();ready=true;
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
  if (data.logs.length) { for(const entry of data.logs)if(!logEntries.some(e=>e.id===entry.id))logEntries.push(entry); logEntries.sort((a,b)=>a.id-b.id);logEntries=logEntries.slice(-2000); $('recentLogs').replaceChildren(...logEntries.slice(-5).map(logRow));renderLogs(); }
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
