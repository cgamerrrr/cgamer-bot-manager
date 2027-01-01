const $ = id => document.getElementById(id);
let logEntries=[];let clearedLogId=0;let ready=false;
let currentStatus = { running: false };
let managerEventEntries=[];let managerEventIds=new Set();let clearedManagerEventId=0;let dailyStatsData={};
let notificationReadIds=new Set();try{const saved=JSON.parse(localStorage.getItem('cgamer-notification-read')||'[]');if(Array.isArray(saved))notificationReadIds=new Set(saved.filter(Number.isSafeInteger).slice(-500));}catch{}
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
  const platformName = ({twitch:'Twitch',kick:'Kick',vk:'VK Видео Live',youtube:'YouTube Live',goodgame:'GoodGame'})[entry.platform] || 'Twitch';
  delivery.textContent = (entry.mode === 'manual' ? 'Ручной перевод' : 'Автоперевод') + ' · ' + (entry.managerOnly ? 'Только в менеджере' : entry.sentToChat ? 'Отправлен в ' + platformName : 'Не удалось отправить в ' + platformName);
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
  ['!скуф [@ник] / !skuf [@ник]','Шуточный случайный процент скуфа для себя или зрителя'],
  ['!кусь @ник / !kus @ник','Случайный кусь зрителя или шуточный ответ про зубы при попытке укусить бота'],
  ['!стат / !stats / !статистика','Первое сообщение, срок фоллова и примерное время в чате эфира'],
  ['!помощь / !help','Список доступных команд'],['!профиль / !profile','Профиль игрока, уровень и улов'],['!баланс / !balance','Баланс монет и опыт'],['!рыбалка / !рыба / !fish','Поймать рыбу и получить награду'],['!ежедневно / !daily','Ежедневная награда'],['!магазин / !shop','Посмотреть магазин удочек'],['!купить / !buy','Купить улучшенную или золотую удочку'],['!топ / !top','Рейтинг по количеству монет'],['!топрыбаки / !fishtop','Рейтинг рыбаков'],['!турнир / !fishtournament','Недельный турнир рыбалки'],['!погода / !weather [город]','Текущая погода'],['!время / !time [город]','Местное время в городе'],['!курс / !rate [валюта]','Курс валюты по данным ЦБ РФ'],['!конверт / !money [сумма] [валюта]','Конвертация валюты в рубли'],['!перевод / !translate [текст]','Перевод сообщения на русский'],['!на [язык] [текст]','Перевод с русского на выбранный язык'],['!повезет / !повезёт','Случайный прогноз: повезёт или нет'],['!рулетка','Случайный игровой результат рулетки'],['!удача','Случайный процент удачи и настроение'],['!дуэль @ник','Шуточная случайная дуэль со зрителем']
];
function toast(text){const el=$('toast');el.textContent=text;el.classList.add('show');setTimeout(()=>el.classList.remove('show'),3500)}
function logRow(entry){const row=document.createElement('div');row.className='log-entry';for(const [cls,txt] of [['log-time',new Date(entry.time).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'})],['log-level '+entry.level,entry.level],['log-message',entry.message]]){const span=document.createElement('span');span.className=cls;span.textContent=txt;row.append(span);}return row;}
function matchesLog(e){return ($('logLevel').value==='all'||e.level===$('logLevel').value)&&e.message.toLowerCase().includes($('logQuery').value.toLowerCase());}
function renderLogs(){const target=$('allLogs');target.replaceChildren(...logEntries.filter(e=>e.id>clearedLogId&&matchesLog(e)).map(logRow));if(!target.children.length)target.append(Object.assign(document.createElement('div'),{className:'empty',textContent:'Нет событий по фильтру.'}));target.scrollTop=target.scrollHeight;}
function addLog(entry){if(logEntries.some(e=>e.id===entry.id))return;logEntries.push(entry);logEntries.sort((a,b)=>a.id-b.id);if(logEntries.length>2000)logEntries.shift();const target=$('recentLogs');target.replaceChildren(...logEntries.slice(-5).map(logRow));if($('page-logs')?.classList.contains('active')&&!document.hidden)renderLogs();}
window.addEventListener('cgamer-page-changed',event=>{if(event.detail==='logs')renderLogs();if(event.detail==='multichat')renderPlatformChat();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)return;if($('page-logs')?.classList.contains('active'))renderLogs();if($('page-multichat')?.classList.contains('active'))renderPlatformChat();});

function managerEventSummary(event){
 const p=event.payload||{};
 switch(event.type){
  case 'connection.changed':return 'Состояние подключения: '+String(p.state||'неизвестно');
  case 'chat.message':return '@'+String(p.username||'зритель')+': '+String(p.text||'');
  case 'chat.cleared':return 'Очищена история чата: '+String(p.platform||'платформа');
  case 'twitch.subscription':return 'Новая подписка: @'+String(p.username||'зритель')+' · уровень '+String(p.tier||'—');
  case 'twitch.resubscription':return 'Продление подписки: @'+String(p.username||'зритель')+' · месяцев: '+Number(p.months||0);
  case 'twitch.subscription.gift':return 'Подарочная подписка от @'+String(p.username||'зритель')+' для @'+String(p.recipient||'зритель');
  case 'twitch.subscription.gift-bomb':return 'Подарено подписок: '+Number(p.count||0)+' · @'+String(p.username||'зритель');
  case 'twitch.cheer':return 'Cheer: '+Number(p.bits||0)+' Bits от @'+String(p.username||'зритель');
  case 'twitch.raid':return 'Рейд от @'+String(p.username||'канал')+' · зрителей: '+Number(p.viewers||0);
  case 'twitch.follow':return 'Новый фолловер: @'+String(p.username||'зритель');
  case 'platforms.changed':return 'Обновлено состояние подключённых платформ';
  case 'settings.changed':return 'Изменены настройки: '+(Array.isArray(p.keys)?p.keys.length:0)+' · '+(Array.isArray(p.keys)?p.keys.join(', '):'');
  case 'bot.modules.changed':return 'Изменены модули бота · отключено: '+(Array.isArray(p.disabled)&&p.disabled.length?p.disabled.join(', '):'нет');
  case 'automation.schedule.executed':return 'Расписание выполнено: '+(p.action==='stop'?'остановка':'запуск')+' бота';
  case 'metrics.updated':return 'Сообщений: '+Number(p.messages||0)+' · участников: '+Number(p.participants||0)+' · команд: '+Number(p.commands||0);
  case 'log.created':{
   const kind=window.cgamerRuntimeMessages?.classify(p.message);
   const level=kind==='warn'?'warn':kind==='trace'?'info':String(p.level||'info');
   return '['+level+'] '+(window.cgamerRuntimeMessages?.summary(p.message)??String(p.message||''));
  }
  default:return 'Событие получено';
 }
}
function managerEventSeverity(event){
 if(event?.type==='log.created'&&window.cgamerRuntimeMessages){
  const kind=window.cgamerRuntimeMessages.classify(event.payload?.message);
  if(kind==='trace')return 'info';
  if(kind==='warn')return 'warning';
 }
 const level=String(event?.payload?.level||'').toLowerCase(),type=String(event?.type||''),state=String(event?.payload?.state||'');
 if(level==='error'||level==='fatal'||type.includes('error')||type.includes('failed')||state==='auth-error')return 'error';
 if(level==='warn'||level==='warning'||(type==='connection.changed'&&state==='disconnected'))return 'warning';
 return 'info';
}
function isNotificationEvent(event){
 if(event?.type==='log.created'&&window.cgamerRuntimeMessages?.classify(event.payload?.message)==='trace')return false;
 const type=String(event?.type||'');
 return managerEventSeverity(event)!=='info'||type==='settings.changed'||type.startsWith('twitch.')||(type==='connection.changed'&&event?.payload?.state!=='connected');
}
function persistNotificationReadIds(){
 try{localStorage.setItem('cgamer-notification-read',JSON.stringify([...notificationReadIds].slice(-500)));}catch{}
}
function markNotificationRead(id){
 const event=managerEventEntries.find(item=>item.id===Number(id));if(!event||!isNotificationEvent(event))return;
 notificationReadIds.add(Number(id));persistNotificationReadIds();renderManagerEvents();
}
function notificationPreview(){
 const events=managerEventEntries.filter(e=>e.id>clearedManagerEventId&&isNotificationEvent(e));
 return {unread:events.filter(e=>!notificationReadIds.has(e.id)).length,
  items:events.slice(-8).reverse().map(e=>({id:e.id,summary:managerEventSummary(e),time:e.time,severity:managerEventSeverity(e),read:notificationReadIds.has(e.id)}))};
}
function openNotification(id){
 const event=managerEventEntries.find(e=>e.id===Number(id)&&e.id>clearedManagerEventId);
 if(!event||!isNotificationEvent(event))return;
 markNotificationRead(id);showManagerEventDetails(event);
}
let notificationSignature='';
function managerEventRow(event){
 const row=document.createElement('article');row.className='manager-event-card category-'+managerEventCategory(event)+' severity-'+managerEventSeverity(event);
 row.tabIndex=0;row.setAttribute('role','button');row.dataset.eventId=String(event.id);row.setAttribute('aria-label','Подробности: '+event.type);
 const time=document.createElement('time');time.className='manager-event-time';const parsed=Date.parse(event.time);time.textContent=Number.isFinite(parsed)?new Date(parsed).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'}):'Время неизвестно';
 const type=document.createElement('span');type.className='manager-event-type';type.textContent=event.type;
 const severity=document.createElement('span');severity.className='manager-event-severity';severity.textContent=({error:'Ошибка',warning:'Предупреждение',info:'Событие'})[managerEventSeverity(event)];
 const message=document.createElement('p');message.className='manager-event-message';message.textContent=managerEventSummary(event);
 const hint=document.createElement('small');hint.className='manager-event-hint';hint.textContent='Нажми, чтобы открыть подробности';
 const header=document.createElement('div');header.className='manager-event-header';const labels=document.createElement('div');labels.className='manager-event-labels';labels.append(type,severity);if(isNotificationEvent(event)&&!notificationReadIds.has(event.id)){const unread=document.createElement('span');unread.className='manager-event-unread';unread.textContent='Новое';labels.append(unread);}header.append(labels,time);row.append(header,message,hint);return row;
}
function showManagerEventDetails(event){
 if(!event)return;
 $('managerEventDetailsTitle').textContent=event.type;
 $('managerEventDetailsTime').textContent=Number.isFinite(Date.parse(event.time))?new Date(event.time).toLocaleString('ru-RU'):'Время неизвестно';
 $('managerEventDetailsSummary').textContent=managerEventSummary(event);
 $('managerEventDetailsPayload').textContent=JSON.stringify(event.payload||{},null,2);
 $('managerEventDetails').dataset.eventId=String(event.id);$('managerEventDetails').hidden=false;$('managerEventDetailsClose').focus();
}
function managerEventCategory(event){
 const type=String(event?.type||'');
 if(type.startsWith('twitch.'))return 'twitch';
 if(type.startsWith('chat.'))return 'chat';
 if(type==='settings.changed')return 'settings';
 if(type.includes('connection')||type.includes('platform'))return 'connections';
 if(type.includes('analytics')||type==='metrics.updated')return 'analytics';
 if(type==='log.created')return 'logs';
 return 'system';
}
function renderManagerEvents(){
 const target=$('managerEventFeed');if(!target)return;
 const filter=$('managerEventFilter')?.value||'all';
 const category=$('managerEventCategory')?.value||'all';
 const severityFilter=$('managerEventSeverityFilter')?.value||'all';
 const query=($('managerEventQuery')?.value||'').trim().toLocaleLowerCase('ru-RU');
 const rows=managerEventEntries.filter(event=>{
  if(event.id<=clearedManagerEventId)return false;
  if(filter!=='all'&&event.type!==filter)return false;
  if(category!=='all'&&managerEventCategory(event)!==category)return false;
  if(severityFilter!=='all'&&managerEventSeverity(event)!==severityFilter)return false;
  if(query){const haystack=[event.type,managerEventSummary(event),JSON.stringify(event.payload||{})].join(' ').toLocaleLowerCase('ru-RU');if(!haystack.includes(query))return false;}
  if($('managerEventUnreadOnly')?.checked&&(!isNotificationEvent(event)||notificationReadIds.has(event.id)))return false;
  return true;
 });
 const visibleEvents=managerEventEntries.filter(event=>event.id>clearedManagerEventId);
 const total=visibleEvents.length;
 const errors=visibleEvents.filter(event=>managerEventSeverity(event)==='error').length;
 const warnings=visibleEvents.filter(event=>managerEventSeverity(event)==='warning').length;
 const count=$('managerEventCount');if(count)count.textContent=rows.length+' из '+total+' · ошибок: '+errors+' · предупреждений: '+warnings;
 const unread=visibleEvents.filter(event=>isNotificationEvent(event)&&!notificationReadIds.has(event.id)).length;
 const unreadCount=$('managerEventUnreadCount');if(unreadCount)unreadCount.textContent='Непрочитано: '+unread;
 const markAll=$('managerEventMarkAllRead');if(markAll)markAll.disabled=unread===0;
 const preview=notificationPreview(),signature=JSON.stringify(preview);
 if(signature!==notificationSignature){notificationSignature=signature;window.dispatchEvent(new CustomEvent('cgamer-notifications-changed',{detail:preview}));}
 if(!$('page-events')?.classList.contains('active'))return;
 target.replaceChildren(...rows.slice().reverse().slice(0,500).map(managerEventRow));
 if(!target.children.length)target.append(Object.assign(document.createElement('div'),{className:'empty',textContent:'Нет событий по выбранным фильтрам. Измени поиск или категорию.'}));
 if($('managerEventAutoScroll')?.checked)target.scrollTop=0;
}
window.addEventListener('cgamer-page-changed',event=>{if(event.detail==='events')renderManagerEvents();});
function renderViewerAnalytics(data){
 const target=$('viewerAnalytics');if(!target)return;
 const summary=data&&typeof data==='object'?data:{};
 const overview=document.createElement('p');overview.className='analytics-summary';overview.textContent='Участников в истории: '+Number(summary.trackedViewers||0).toLocaleString('ru-RU')+' · активны за 7 дней: '+Number(summary.activeLast7Days||0).toLocaleString('ru-RU')+' · сообщений всего: '+Number(summary.totalMessages||0).toLocaleString('ru-RU');
 const rows=Array.isArray(summary.topViewers)?summary.topViewers:[];
 const tools=document.createElement('div');tools.className='viewer-tools';
 const search=document.createElement('input');search.type='search';search.placeholder='Найти зрителя…';search.setAttribute('aria-label','Поиск зрителя в рейтинге');
 const exportButton=document.createElement('button');exportButton.type='button';exportButton.className='btn secondary';exportButton.textContent='Экспорт CSV';
 tools.append(search,exportButton);
 const filteredRows=()=>rows.filter(viewer=>String(viewer.username||'').toLocaleLowerCase('ru').includes(search.value.trim().toLocaleLowerCase('ru')));
 function csvEscape(value){return '"'+String(value??'').replace(/"/g,'""')+'"';}
 function exportRows(){
  const visible=filteredRows();
  const lines=[['Зритель','Сообщения за 7 дней','Всего сообщений','Последняя активность'],...visible.map(viewer=>[viewer.username,Number(viewer.last7Days||0),Number(viewer.totalMessages||0),viewer.lastSeen?new Date(viewer.lastSeen).toISOString():''])];
  const csv='\ufeff'+lines.map(line=>line.map(csvEscape).join(',')).join('\r\n');
  try{const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download='cgamer-viewer-analytics.csv';link.click();URL.revokeObjectURL(url);}
  catch{toast('Не удалось экспортировать рейтинг.');}
 }
 function draw(){
  const visible=filteredRows();
  const table=document.createElement('table');table.className='data-table';const head=document.createElement('tr');
  for(const label of ['Зритель','Сообщения за 7 дней','Всего сообщений','Последняя активность']){const th=document.createElement('th');th.textContent=label;head.append(th);}table.append(head);
  for(const viewer of visible){const row=document.createElement('tr');for(const value of [viewer.username,Number(viewer.last7Days||0).toLocaleString('ru-RU'),Number(viewer.totalMessages||0).toLocaleString('ru-RU'),viewer.lastSeen?new Date(viewer.lastSeen).toLocaleString('ru-RU'):'—']){const cell=document.createElement('td');cell.textContent=value;row.append(cell);}table.append(row);}
  const wrapper=document.createElement('div');wrapper.className='viewer-table-wrap';wrapper.append(table);
  const empty=document.createElement('div');empty.className='empty';empty.textContent=rows.length?'По запросу ничего не найдено.':'Рейтинг появится после сообщений зрителей.';
  target.replaceChildren(overview,tools,visible.length?wrapper:empty);
 }
 search.addEventListener('input',draw);exportButton.addEventListener('click',exportRows);
 draw();
}
function addManagerEvent(event){
 if(event?.type==='viewer.analytics.updated'&&event.payload)renderViewerAnalytics(event.payload);
 if(event?.type==='twitch.analytics.updated'&&event.payload&&typeof event.payload==='object'){dailyStatsData[new Date().toISOString().slice(0,10)]={...(dailyStatsData[new Date().toISOString().slice(0,10)]||{}),...event.payload};renderDailyStats(dailyStatsData);}
 if(!event||!Number.isSafeInteger(event.id)||managerEventIds.has(event.id)||event.id<=clearedManagerEventId)return;
 managerEventIds.add(event.id);managerEventEntries.push(event);
 managerEventEntries.sort((x,y)=>x.id-y.id);
 while(managerEventEntries.length>500){const removed=managerEventEntries.shift();managerEventIds.delete(removed.id);}
 renderManagerEvents();
}
$('managerEventFilter').onchange=renderManagerEvents;
$('managerEventCategory').onchange=renderManagerEvents;
$('managerEventSeverityFilter').onchange=renderManagerEvents;
$('managerEventUnreadOnly').onchange=renderManagerEvents;
$('managerEventMarkAllRead').onclick=()=>{for(const event of managerEventEntries)if(event.id>clearedManagerEventId&&isNotificationEvent(event))notificationReadIds.add(event.id);persistNotificationReadIds();renderManagerEvents();};
$('managerEventQuery').oninput=renderManagerEvents;
$('exportManagerEvents').onclick=()=>{
 const events=managerEventEntries.filter(event=>event.id>clearedManagerEventId);
 const blob=new Blob([JSON.stringify(events,null,2)],{type:'application/json;charset=utf-8'});
 const url=URL.createObjectURL(blob),link=document.createElement('a');
 link.href=url;link.download='cgamer-events-'+new Date().toISOString().slice(0,10)+'.json';
 document.body.append(link);link.click();link.remove();URL.revokeObjectURL(url);
 toast('Экспортировано событий: '+events.length);
};
$('managerEventFeed').addEventListener('click',event=>{const card=event.target.closest('[data-event-id]');if(card){markNotificationRead(Number(card.dataset.eventId));showManagerEventDetails(managerEventEntries.find(item=>String(item.id)===card.dataset.eventId));}});
$('managerEventFeed').addEventListener('keydown',event=>{if(event.key!=='Enter'&&event.key!==' ')return;const card=event.target.closest('[data-event-id]');if(card){event.preventDefault();markNotificationRead(Number(card.dataset.eventId));showManagerEventDetails(managerEventEntries.find(item=>String(item.id)===card.dataset.eventId));}});
$('managerEventDetailsClose').onclick=()=>{$('managerEventDetails').hidden=true;};
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!$('managerEventDetails').hidden)$('managerEventDetails').hidden=true;});
$('managerEventDetails').addEventListener('click',event=>{if(event.target===$('managerEventDetails'))$('managerEventDetails').hidden=true;});
$('managerEventDetailsCopy').onclick=async()=>{try{await navigator.clipboard.writeText($('managerEventDetailsPayload').textContent);toast('Подробности события скопированы.');}catch{toast('Не удалось скопировать. Выдели текст вручную.');}};
$('managerEventDetailsFilter').onclick=()=>{const id=$('managerEventDetails').dataset.eventId;const item=managerEventEntries.find(entry=>String(entry.id)===id);if(item){if(!Array.from($('managerEventFilter').options).some(option=>option.value===item.type))$('managerEventFilter').add(new Option(item.type,item.type));$('managerEventFilter').value=item.type;$('managerEventCategory').value='all';$('managerEventQuery').value='';$('managerEventUnreadOnly').checked=false;renderManagerEvents();}$('managerEventDetails').hidden=true;};
$('clearManagerEvents').onclick=()=>{clearedManagerEventId=Math.max(clearedManagerEventId,...managerEventEntries.map(event=>event.id));managerEventEntries=[];managerEventIds.clear();renderManagerEvents();};

$('logLevel').onchange=renderLogs;$('logQuery').oninput=renderLogs;
$('exportLogs').onclick=async()=>{try{toast((await window.cgamer.exportLogs({level:$('logLevel').value,query:$('logQuery').value})).message);}catch{toast('Не удалось экспортировать журнал.');}};

function setDashboardPlatform(id,status,detail,tone=''){
 const statusEl=$('dashboard'+id+'Status'),detailEl=$('dashboard'+id+'Detail'),dot=$('dashboard'+id+'Dot');
 if(statusEl)statusEl.textContent=status;
 if(detailEl)detailEl.textContent=detail;
 if(dot)dot.className='platform-overview-dot dot'+(tone?' '+tone:'');
}
function renderDashboardPlatforms(){
 const s=platformState||{},tw=s.twitch||{},yt=s.youtube||{},kick=s.kick||{},gg=s.goodgame||{},vk=s.vk||{};
 const twitchLive=!!currentStatus?.twitchConnected;
 setDashboardPlatform('Twitch',twitchLive?'Чат подключён':currentStatus?.running?(currentStatus.twitchState||'Подключение…'):tw.hasToken?'Аккаунт сохранён':'Не подключён',tw.hasToken?(tw.username||'OAuth сохранён'):'Добавь OAuth в настройках',twitchLive?'green':currentStatus?.running?'blue':'');
 const ytStates={waiting:['Подключение чата','Live Chat запускается','blue'],receiving:['Чат активен','Сообщения поступают','green'],error:['Ошибка чата','Проверь авторизацию и доступ','red'],stopped:['Чат остановлен','Можно запустить в настройках','']};
 const ytView=ytStates[yt.chatStatus]||[yt.hasToken?'Аккаунт подключён':'Не подключён',yt.hasToken?(yt.username||'Google OAuth сохранён'):'Подключи Google-аккаунт',yt.hasToken?'blue':''];
 setDashboardPlatform('Youtube',ytView[0],ytView[1],ytView[2]);
 const kickStates={waiting:['Ожидание событий','Локальный приём запущен','blue'],receiving:['Приём активен','Подписанные события поступают','green'],stopped:['Приём остановлен','Можно запустить в настройках','']};
 const kickView=kickStates[kick.listenerStatus]||[kick.hasToken?'Аккаунт привязан':'Не подключён',kick.hasToken?(kick.username||'Kick OAuth сохранён'):'Подключи Kick-аккаунт',kick.hasToken?'blue':''];
 setDashboardPlatform('Kick',kickView[0],kickView[1],kickView[2]);
 const ggChannels=(s.channels||[]).filter(item=>item.platform==='goodgame');
 const ggReceiving=ggChannels.filter(item=>item.status==='receiving');
 const ggAuthenticatedReceiving=ggReceiving.filter(item=>item.hasCredential);
 const ggBusy=ggChannels.filter(item=>['resolving','connecting','joining','reconnecting','connected'].includes(item.status));
 const ggErrors=ggChannels.filter(item=>item.status==='error');
 let ggView;
 if(ggReceiving.length){const guestCount=ggReceiving.length-ggAuthenticatedReceiving.length;const detail=ggAuthenticatedReceiving.length&&guestCount?'OAuth: '+ggAuthenticatedReceiving.length+' · гостевых: '+guestCount:ggAuthenticatedReceiving.length?'Авторизованный чат · отправка доступна':'Гостевой приём сообщений · только чтение';ggView=['Активно: '+ggReceiving.length+' канал(а)',detail,'green'];}
 else if(ggBusy.length)ggView=['Подключение: '+ggBusy.length+' канал(а)','Проверь статусы в списке каналов','blue'];
 else if(ggErrors.length)ggView=['Ошибка: '+ggErrors.length+' канал(а)','Открой список каналов для подробностей','red'];
 else if(ggChannels.length)ggView=['Добавлено: '+ggChannels.length+' канал(а)','Нажми «Подключить» в нужной строке',''];
 else {const legacy={connecting:['Подключение…','Отдельный ручной чат','blue'],joining:['Вход в чат…','Отдельный ручной чат','blue'],receiving:['Чат активен','Отдельный ручной чат · только чтение','green'],reconnecting:['Переподключение','Отдельный ручной чат','blue'],error:['Ошибка чата',gg.lastError||'Отдельный ручной чат','red'],stopped:['Не подключён','Добавь GoodGame в список каналов ниже','']};ggView=legacy[gg.status]||legacy.stopped;}
 setDashboardPlatform('Goodgame',ggView[0],ggView[1],ggView[2]);
 setDashboardPlatform('Vk',vk.hasToken?'API-токен сохранён':'Не подключён',vk.hasToken?(vk.channel||'Канал задан'):'Добавь API-токен в настройках',vk.hasToken?'blue':'');
}
function updateStatus(s){currentStatus=s;renderDashboardPlatforms();$('channelBadge').textContent='● '+s.twitchChannel;$('channelName').textContent=s.twitchChannel;$('botName').textContent='Аккаунт бота: '+s.botUsername;$('welcomeBot').textContent=s.botUsername;const running=!!s.running;$('mainStatus').textContent=running?'Работает':'Остановлен';$('statusDetail').textContent=running?`Процесс PID: ${s.pid||'—'}`:'Ожидает запуска';$('statusLabel').textContent=running?(s.twitchState||'Подключение к Twitch…'):'Не подключён';$('mainDot').className='dot '+(running?(s.twitchConnected?'green':'blue'):'red');$('sideDot').className='dot '+(running?(s.twitchConnected?'green':'blue'):'red');$('sideStatus').textContent=running?'Бот работает':'Бот остановлен';$('startBtn').disabled=running;$('stopBtn').disabled=!running||s.connectionState==='stopping';$('restartBtn').disabled=!running||s.connectionState==='stopping';$('startBtn').style.opacity=running?'.5':'1';$('stopBtn').style.opacity=running? '1':'.5';const dashboardState=$('dashboardProcessState');if(dashboardState)dashboardState.textContent=running?'● Бот работает':'○ Бот остановлен';document.querySelectorAll('[data-dashboard-action="startBtn"]').forEach(button=>button.disabled=running);document.querySelectorAll('[data-dashboard-action="stopBtn"],[data-dashboard-action="restartBtn"]').forEach(button=>button.disabled=!running||s.connectionState==='stopping');window.dispatchEvent(new CustomEvent('cgamer-runtime-status',{detail:{running:!!s.running,twitchConnected:!!s.twitchConnected}}));}
function updateConfiguredIdentity(settings){if(!settings||typeof settings!=='object')return;updateStatus({...currentStatus,botUsername:settings.botUsername??currentStatus.botUsername,twitchChannel:settings.twitchChannel??currentStatus.twitchChannel});}
function showPage(name){const target=$(`page-${name}`);if(!target)return;document.querySelectorAll('.page').forEach(p=>{const active=p===target;p.classList.toggle('active',active);p.style.display=active?'block':'none';p.style.position='relative';p.style.inset='auto';p.style.marginBlockStart='0';});document.querySelectorAll('.nav').forEach(n=>{const active=n.dataset.page===name;n.classList.toggle('active',active);if(active)n.setAttribute('aria-current','page');else n.removeAttribute('aria-current');});const main=document.querySelector('.main');if(main)main.scrollTop=0;target.scrollTop=0;document.documentElement.scrollTop=0;document.body.scrollTop=0;window.scrollTo({top:0,left:0,behavior:'auto'});const titles={overview:'Главная',commands:'Команды',translations:'Переводчик',automation:'Автоматизация',logs:'Журнал',events:'События',settings:'Настройки',bot:'Twitch / CGamer Bot',analytics:'Аналитика',platforms:'Интеграции',multichat:'Мультичат',fishing:'Рыбалка для зрителей',admin:'Администрирование'};$('pageTitle').textContent=titles[name]||'CGamer Bot Manager';window.dispatchEvent(new CustomEvent('cgamer-page-changed',{detail:name}));}
document.querySelectorAll('.nav').forEach(b=>b.addEventListener('click',()=>showPage(b.dataset.page)));
const diagnosticScreenshotQueue=[];
function renderDiagnosticScreenshotQueue(){
 const preview=$('diagnosticScreenshotPreview');if(!preview)return;
 preview.replaceChildren();
 if(!diagnosticScreenshotQueue.length){const empty=document.createElement('div');empty.className='empty';empty.textContent='Очередь скриншотов пока пуста.';preview.append(empty);}
 diagnosticScreenshotQueue.forEach((item,index)=>{
  const card=document.createElement('figure');card.className='diagnostic-shot-item';card.dataset.shot=String(index);
  const image=document.createElement('img');image.src=item.dataUrl;image.alt=(item.altText||'Скриншот')+' №'+(index+1);
  const caption=document.createElement('figcaption');caption.textContent='Скриншот №'+(index+1)+' · '+new Date(item.metadata?.capturedAt||Date.now()).toLocaleTimeString('ru-RU');
  const actions=document.createElement('div');actions.className='diagnostic-shot-actions';
  const left=document.createElement('button');left.type='button';left.className='btn secondary';left.textContent='← Влево';left.dataset.shotAction='left';left.disabled=index===0;
  const right=document.createElement('button');right.type='button';right.className='btn secondary';right.textContent='Вправо →';right.dataset.shotAction='right';right.disabled=index===diagnosticScreenshotQueue.length-1;
  const remove=document.createElement('button');remove.type='button';remove.className='btn danger';remove.textContent='Удалить';remove.dataset.shotAction='remove';
  actions.append(left,right,remove);card.append(image,caption,actions);preview.append(card);
 });
 window.diagnosticScreenshotCount=diagnosticScreenshotQueue.length;
 const sendButton=$('sendDiagnosticReport');if(sendButton)sendButton.disabled=true;
 const saveButton=$('saveDiagnosticReport');if(saveButton)saveButton.disabled=!diagnosticScreenshotQueue.length;
 const meta=$('diagnosticScreenshotMeta');
 const latest=diagnosticScreenshotQueue[diagnosticScreenshotQueue.length-1];
 if(meta&&latest?.metadata){const m=latest.metadata;meta.textContent='В очереди: '+diagnosticScreenshotQueue.length+' скриншот(ов) · Последний создан: '+new Date(m.capturedAt).toLocaleString('ru-RU')+' · Версия: '+m.version+' · Билд: '+(m.buildInfo?.buildNumber??'—')+' · Commit: '+(m.buildInfo?.commit||'—')+' · Размер: '+m.imageSize.width+' × '+m.imageSize.height+' px'+(m.captureMode==='selected-region'?' · Выделенная область':m.captureMode==='scroll-sequence'?' · Верх / середина / низ':' · Всё окно');}
}
async function syncDiagnosticScreenshotQueue(){
 const result=await window.cgamer.updateDiagnosticScreenshotQueue(diagnosticScreenshotQueue.map(item=>item.fileName));
 if(!result?.ok)throw Error(result?.message||'Не удалось обновить очередь скриншотов.');
}
function displayDiagnosticScreenshot(result,altText='Предварительный просмотр скриншота окна'){
 if(!result?.fileName||!result?.dataUrl)return;
 window.latestDiagnosticReportReady=false;window.latestDiagnosticScreenshot=true;window.latestDiagnosticMeta=result.metadata||null;
 diagnosticScreenshotQueue.push({fileName:result.fileName,dataUrl:result.dataUrl,metadata:result.metadata||null,altText});
 renderDiagnosticScreenshotQueue();
 $('saveDiagnosticReport').disabled=false;
}
$('diagnosticScreenshotPreview')?.addEventListener('click',async event=>{
 const button=event.target.closest('button[data-shot-action]');if(!button)return;
 const card=button.closest('.diagnostic-shot-item'),index=Number(card?.dataset.shot);if(!Number.isInteger(index)||!diagnosticScreenshotQueue[index])return;
 if(button.dataset.shotAction==='remove')diagnosticScreenshotQueue.splice(index,1);
 else if(button.dataset.shotAction==='left'&&index>0)[diagnosticScreenshotQueue[index-1],diagnosticScreenshotQueue[index]]=[diagnosticScreenshotQueue[index],diagnosticScreenshotQueue[index-1]];
 else if(button.dataset.shotAction==='right'&&index<diagnosticScreenshotQueue.length-1)[diagnosticScreenshotQueue[index+1],diagnosticScreenshotQueue[index]]=[diagnosticScreenshotQueue[index],diagnosticScreenshotQueue[index+1]];
 else return;
 try{await syncDiagnosticScreenshotQueue();renderDiagnosticScreenshotQueue();window.latestDiagnosticReportReady=false;updateDiagnosticSendButton?.();$('diagnosticReportStatus').textContent='Порядок очереди обновлён. Подготовь пакет заново.';}
 catch(error){toast(error.message||'Не удалось изменить очередь.');}
});
async function startRegionScreenshot(){
 const status=$('diagnosticReportStatus'),overlay=$('screenshotRegionOverlay'),stage=$('screenshotRegionStage'),shot=$('screenshotRegionImage'),selection=$('screenshotRegionSelection'),confirm=$('confirmRegionScreenshot'),cancel=$('cancelRegionScreenshot'),ink=$('screenshotRegionInk'),pencil=$('toggleRegionPencil'),clearInk=$('clearRegionDrawing');
 status.textContent='Подготавливаю снимок текущей страницы…';
 const root=document.scrollingElement||document.documentElement;
 const canScroll=el=>{if(!el)return false;const s=getComputedStyle(el);return /(auto|scroll)/.test(s.overflowY)&&el.scrollHeight>el.clientHeight+24;};
 const mainScroller=document.querySelector('.main');
 const pageScroller=document.querySelector('.page.active');
 const nestedCandidates=[...document.querySelectorAll('.page.active *')].filter(canScroll).sort((a,b)=>(b.scrollHeight-b.clientHeight)-(a.scrollHeight-a.clientHeight));
 // Prefer the document/workspace scroller over nested feeds. Otherwise a long
 // event/chat feed is scrolled while the entire page is stitched, duplicating
 // static headers and breaking the region-selection preview.
 const target=root.scrollHeight>root.clientHeight+24?root:
  (canScroll(mainScroller)?mainScroller:(canScroll(pageScroller)?pageScroller:(nestedCandidates[0]||null)));
 const main=document.querySelector('.main')||document.body,topbar=document.querySelector('.main .topbar');
 const wait=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(resolve,130))));
 let dataUrl='';
 if(target){
  const original=target.scrollTop,max=Math.max(0,target.scrollHeight-target.clientHeight);
  const frames=[];
  const captureAt=async position=>{
   target.scrollTop=position;
   if(target===root)window.scrollTo(0,position);
   await wait();
   const result=await window.cgamer.captureDiagnosticScreenshot({persist:false});
   if(!result?.ok||!result.dataUrl)throw Error(result?.message||'Не удалось захватить часть страницы.');
   const img=new Image();img.src=result.dataUrl;
   await new Promise((ok,bad)=>{img.onload=ok;img.onerror=()=>bad(Error('Не удалось обработать кадр скриншота.'));});
   return img;
  };
  try{
   const first=await captureAt(0);
   const scaleX=first.naturalWidth/window.innerWidth,scaleY=first.naturalHeight/window.innerHeight;
   const mr=main.getBoundingClientRect(),tr=topbar?.getBoundingClientRect();
   const left=Math.max(0,Math.round(mr.left*scaleX));
   const top=Math.max(0,Math.round((tr?tr.bottom:mr.top)*scaleY));
   const width=Math.min(first.naturalWidth-left,Math.round(mr.width*scaleX));
   const viewH=Math.max(1,Math.min(first.naturalHeight-top,Math.round((window.innerHeight-(tr?tr.bottom:mr.top))*scaleY)));
   frames.push({img:first,position:0});
   const viewCss=Math.max(1,viewH/scaleY),step=Math.max(1,viewCss-48);
   const positions=[];
   for(let p=step;p<max;p+=step)positions.push(Math.round(p));
   if(max>0&&(positions.length===0||positions[positions.length-1]!==max))positions.push(max);
   for(let i=0;i<positions.length;i++){
    frames.push({img:await captureAt(positions[i]),position:positions[i]});
    status.textContent='Собираю страницу без чёрных промежутков: '+(i+2)+'/'+(positions.length+1)+'…';
   }
   const canvas=document.createElement('canvas');
   canvas.width=Math.max(1,width);
   canvas.height=Math.max(1,Math.min(16000,viewH+Math.round(max*scaleY)));
   const ctx=canvas.getContext('2d');if(!ctx)throw Error('Не удалось собрать снимок страницы.');
   ctx.fillStyle=getComputedStyle(document.body).backgroundColor||'#0b1220';
   ctx.fillRect(0,0,canvas.width,canvas.height);
   let coveredTo=viewH;
   for(let i=0;i<frames.length;i++){
    const frame=frames[i],positionPx=Math.round(frame.position*scaleY);
    if(i===0){ctx.drawImage(frame.img,left,top,width,viewH,0,0,width,viewH);continue;}
    const overlap=Math.max(0,coveredTo-positionPx);
    const sourceY=top+overlap,drawHeight=Math.max(0,viewH-overlap);
    if(drawHeight>0)ctx.drawImage(frame.img,left,sourceY,width,drawHeight,0,coveredTo,width,drawHeight);
    coveredTo+=drawHeight;
 
   }
   dataUrl=canvas.toDataURL('image/png');
  }finally{
   target.scrollTop=original;
   if(target===root)window.scrollTo(0,original);
   await wait();
  }
 }else{
  const r=await window.cgamer.captureDiagnosticScreenshot({persist:false});if(!r?.ok||!r.dataUrl)throw Error(r?.message||'Не удалось сделать скриншот.');dataUrl=r.dataUrl;
 }
 await captureLayoutDiagnostic();
 shot.onload=null;shot.onerror=null;shot.src=dataUrl;
 await new Promise((ok,bad)=>{if(shot.complete&&shot.naturalWidth)ok();else{shot.onload=ok;shot.onerror=()=>bad(Error('Не удалось открыть снимок.'));}});
 overlay.hidden=false;confirm.disabled=true;selection.hidden=true;
 ink.width=shot.naturalWidth;ink.height=shot.naturalHeight;ink.style.width=shot.clientWidth+'px';ink.style.height=shot.clientHeight+'px';ink.style.pointerEvents='none';
 const inkCtx=ink.getContext('2d');inkCtx.clearRect(0,0,ink.width,ink.height);let drawing=false,last=null,pencilMode=false,start=null,current=null,pointerId=null;
 const clamp=(v,max)=>Math.max(0,Math.min(max,v));
 const point=e=>{const r=stage.getBoundingClientRect();return{x:clamp(e.clientX-r.left+stage.scrollLeft,shot.clientWidth),y:clamp(e.clientY-r.top+stage.scrollTop,shot.clientHeight)};};
 const inkPoint=e=>{const p=point(e);return{x:p.x*(ink.width/shot.clientWidth),y:p.y*(ink.height/shot.clientHeight)};};
 const drawSelection=()=>{if(!start||!current)return;const x=Math.min(start.x,current.x),y=Math.min(start.y,current.y),w=Math.abs(current.x-start.x),h=Math.abs(current.y-start.y);Object.assign(selection.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});selection.hidden=false;confirm.disabled=w<8||h<8;};
 const down=e=>{if(e.button!==0||overlay.hidden||pencilMode)return;e.preventDefault();pointerId=e.pointerId;start=point(e);current=start;drawSelection();};
 const move=e=>{if(pointerId===null||e.pointerId!==pointerId)return;current=point(e);drawSelection();};
 const up=e=>{if(pointerId===null||e.pointerId!==pointerId)return;current=point(e);drawSelection();pointerId=null;};
 const inkDown=e=>{if(!pencilMode||e.button!==0)return;e.preventDefault();drawing=true;last=inkPoint(e);inkCtx.beginPath();inkCtx.moveTo(last.x,last.y);};
 const inkMove=e=>{if(!drawing||!pencilMode)return;const p=inkPoint(e);inkCtx.strokeStyle='#ff4d5e';inkCtx.lineWidth=Math.max(4,ink.width/450);inkCtx.lineCap='round';inkCtx.lineJoin='round';inkCtx.lineTo(p.x,p.y);inkCtx.stroke();last=p;};
 const inkUp=()=>{drawing=false;last=null;};
 const togglePencil=()=>{pencilMode=!pencilMode;ink.style.pointerEvents=pencilMode?'auto':'none';ink.style.cursor=pencilMode?'crosshair':'default';pencil?.classList.toggle('active',pencilMode);if(pencil)pencil.textContent=pencilMode?'✓ Рисование включено':'✎ Карандаш';stage.style.cursor=pencilMode?'crosshair':'crosshair';status.textContent=pencilMode?'Рисуй красным по снимку. Нажми «Карандаш» ещё раз, чтобы выделить область.':'Теперь можно выделить область снимка.';};
 const clearDrawing=()=>{inkCtx.clearRect(0,0,ink.width,ink.height);status.textContent='Пометки очищены.';};
 const key=e=>{if(e.key==='Escape'){e.preventDefault();cleanup();status.textContent='Выбор области отменён.';}};
 const cleanup=()=>{stage.removeEventListener('pointerdown',down);window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',up);ink.removeEventListener('pointerdown',inkDown);window.removeEventListener('pointermove',inkMove);window.removeEventListener('pointerup',inkUp);window.removeEventListener('keydown',key);cancel.onclick=null;confirm.onclick=null;if(pencil)pencil.onclick=null;if(clearInk)clearInk.onclick=null;overlay.hidden=true;};
 stage.addEventListener('pointerdown',down);window.addEventListener('pointermove',move);window.addEventListener('pointerup',up);window.addEventListener('pointercancel',up);ink.addEventListener('pointerdown',inkDown);window.addEventListener('pointermove',inkMove);window.addEventListener('pointerup',inkUp);window.addEventListener('keydown',key);
 if(pencil)pencil.onclick=togglePencil;if(clearInk)clearInk.onclick=clearDrawing;
 status.textContent='Прокручивай страницу внутри снимка. Можно включить карандаш и отметить проблему.';
 cancel.onclick=()=>{cleanup();status.textContent='Выбор области отменён.';};
 confirm.onclick=async()=>{if(!start||!current||confirm.disabled)return;confirm.disabled=true;status.textContent='Сохраняю выделенную область…';try{
  const x=Math.min(start.x,current.x),y=Math.min(start.y,current.y),w=Math.abs(current.x-start.x),h=Math.abs(current.y-start.y),scaleX=shot.naturalWidth/shot.clientWidth,scaleY=shot.naturalHeight/shot.clientHeight;
  const sx=Math.max(0,Math.min(shot.naturalWidth-1,Math.floor(x*scaleX))),sy=Math.max(0,Math.min(shot.naturalHeight-1,Math.floor(y*scaleY))),sw=Math.max(1,Math.min(shot.naturalWidth-sx,Math.round(w*scaleX))),sh=Math.max(1,Math.min(shot.naturalHeight-sy,Math.round(h*scaleY)));
  const source=document.createElement('canvas');source.width=shot.naturalWidth;source.height=shot.naturalHeight;const sourceCtx=source.getContext('2d');sourceCtx.drawImage(shot,0,0);sourceCtx.drawImage(ink,0,0);
  const crop=document.createElement('canvas');crop.width=sw;crop.height=sh;const cropCtx=crop.getContext('2d');cropCtx.drawImage(source,sx,sy,sw,sh,0,0,sw,sh);
  const result=await window.cgamer.saveDiagnosticScreenshotCrop(crop.toDataURL('image/png'));if(!result?.ok)throw Error(result?.message||'Не удалось сохранить область.');
  cleanup();displayDiagnosticScreenshot(result,'Выделенная область с пометками');showPage('admin');status.textContent='Область с пометками сохранена. Проверь предпросмотр перед отправкой.';
 }catch(error){status.textContent=error.message||'Не удалось сохранить область.';toast(status.textContent);confirm.disabled=false;}};
}
$('captureDiagnosticScreenshot').addEventListener('click',async()=>{
  const button=$('captureDiagnosticScreenshot'),status=$('diagnosticReportStatus');
  button.disabled=true;status.textContent='Создаю скриншот…';
  try{
   const result=await window.cgamer.captureDiagnosticScreenshot();
   if(!result?.ok)throw Error(result?.message||'Не удалось сделать скриншот.');
   displayDiagnosticScreenshot(result);await captureLayoutDiagnostic();status.textContent='Скриншот и диагностика интерфейса готовы. Проверь изображение и сведения.';
  }catch(error){status.textContent=error.message||'Не удалось сделать скриншот.';toast(status.textContent);}
  finally{button.disabled=false;}
 });
 async function startScrolledScreenshot(){
 const button=$('captureScrolledDiagnosticScreenshot'),status=$('diagnosticReportStatus');
 if(button)button.disabled=true;
 status.textContent='Определяю прокручиваемую область…';
 const root=document.scrollingElement||document.documentElement;
 const page=document.querySelector('.page.active');
 const scrollable=[...document.querySelectorAll('.main,.page.active,.page.active *')]
  .filter(el=>{const s=getComputedStyle(el);return /(auto|scroll)/.test(s.overflowY)&&el.scrollHeight>el.clientHeight+24;})
  .sort((a,b)=>(b.scrollHeight-b.clientHeight)-(a.scrollHeight-a.clientHeight))[0];
 const target=root.scrollHeight>root.clientHeight+24?root:scrollable;
 if(!target){if(button)button.disabled=false;throw Error('На текущем экране не найдена прокручиваемая область.');}
 const original=target.scrollTop,max=Math.max(0,target.scrollHeight-target.clientHeight);
 const positions=[0,Math.round(max/2),max],labels=['ВЕРХ','СЕРЕДИНА','НИЗ'],shots=[];
 const waitForPaint=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(resolve,120))));
 try{
  for(let i=0;i<positions.length;i++){
   target.scrollTop=positions[i];
   if(target===root)window.scrollTo(0,positions[i]);
   await waitForPaint();
   const shot=await window.cgamer.captureDiagnosticScreenshot({persist:false});
   if(!shot?.ok||!shot.dataUrl)throw Error(shot?.message||'Не удалось захватить кадр '+labels[i].toLowerCase()+'.');
   shots.push({dataUrl:shot.dataUrl,label:labels[i]});
   status.textContent='Захват: '+labels[i].toLowerCase()+' ('+(i+1)+'/3)…';
  }
 }finally{
  target.scrollTop=original;
  if(target===root)window.scrollTo(0,original);
  await waitForPaint();
 }
 try{
  const images=await Promise.all(shots.map(({dataUrl})=>new Promise((resolve,reject)=>{
   const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(new Error('Не удалось обработать один из кадров.'));image.src=dataUrl;
  })));
  const width=images[0].naturalWidth,height=images[0].naturalHeight;
  if(images.some(image=>image.naturalWidth!==width||image.naturalHeight!==height))throw Error('Размеры кадров различаются. Повтори захват.');
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height*images.length;
  const context=canvas.getContext('2d');
  images.forEach((image,index)=>{
   const y=index*height;context.drawImage(image,0,y,width,height);
   context.fillStyle='rgba(15,23,42,.78)';context.fillRect(12,y+12,160,34);
   context.fillStyle='#fff';context.font='bold 18px sans-serif';context.fillText(shots[index].label,24,y+35);
  });
  const result=await window.cgamer.saveDiagnosticScreenshotCrop(canvas.toDataURL('image/png'),'scroll-sequence');
  if(!result?.ok)throw Error(result?.message||'Не удалось сохранить составной скриншот.');
  displayDiagnosticScreenshot(result,'Составной скриншот: верх, середина и низ');
  // Capture layout metadata before returning to the diagnostics page, so it describes
  // the page shown in the screenshot rather than the admin page opened afterwards.
  await captureLayoutDiagnostic();
  showPage('admin');
  status.textContent='Готово: три кадра объединены в один PNG без уменьшения исходного разрешения. Проверь предпросмотр.';
 }finally{if(button)button.disabled=false;}
}
$('captureScrolledDiagnosticScreenshot').addEventListener('click',async()=>{
 try{await startScrolledScreenshot();}catch(error){$('diagnosticReportStatus').textContent=error.message||'Не удалось сделать прокручиваемый скриншот.';toast($('diagnosticReportStatus').textContent);}
});
async function captureLayoutDiagnostic(){
  const button=$('saveLayoutDiagnostic'),status=$('diagnosticReportStatus');
  button.disabled=true;status.textContent='Собираю размеры и CSS интерфейса…';
  try{
   const measure=selector=>{
    const element=document.querySelector(selector);if(!element)return null;
    const rect=element.getBoundingClientRect(),style=getComputedStyle(element);
    return {rect:{x:Math.round(rect.x),y:Math.round(rect.y),width:Math.round(rect.width),height:Math.round(rect.height)},size:{clientWidth:element.clientWidth,clientHeight:element.clientHeight,scrollWidth:element.scrollWidth,scrollHeight:element.scrollHeight},style:{display:style.display,position:style.position,width:style.width,minWidth:style.minWidth,maxWidth:style.maxWidth,gridTemplateColumns:style.gridTemplateColumns,gridColumn:style.gridColumn,gridRow:style.gridRow,flex:style.flex,overflow:style.overflow,overflowX:style.overflowX,overflowY:style.overflowY,transform:style.transform}};
   };
   const data={capturedAt:new Date().toISOString(),viewport:{innerWidth:window.innerWidth,innerHeight:window.innerHeight,devicePixelRatio:window.devicePixelRatio,visualViewport:window.visualViewport?{width:Math.round(window.visualViewport.width),height:Math.round(window.visualViewport.height),scale:window.visualViewport.scale}:null},activePage:document.querySelector('.page.active')?.id||null,activeNavigation:Array.from(document.querySelectorAll('.nav.active')).map(x=>x.dataset.page),layout:{shell:measure('.app-shell'),sidebar:measure('.sidebar'),main:measure('.main'),activePage:measure('.page.active')},stylesheets:Array.from(document.styleSheets).map(sheet=>({href:sheet.href?new URL(sheet.href,location.href).pathname:'inline',disabled:sheet.disabled}))};
   const result=await window.cgamer.saveLayoutDiagnostic(data);
   if(!result?.ok)throw Error(result?.message||'Не удалось сохранить диагностику интерфейса.');
   status.textContent='Диагностика интерфейса сохранена: '+result.fileName;toast('Диагностика интерфейса скопирована и сохранена.');
  }catch(error){status.textContent=error.message||'Ошибка диагностики интерфейса.';toast(status.textContent);}
  finally{button.disabled=false;}
 }
$('saveLayoutDiagnostic').addEventListener('click',()=>{window.latestLayoutDiagnosticPromise=captureLayoutDiagnostic();});
$('selectDiagnosticScreenshot').addEventListener('click',async()=>{
  const button=$('selectDiagnosticScreenshot'),status=$('diagnosticReportStatus');
  button.disabled=true;status.textContent='Выбираю изображение…';
  try{
   const result=await window.cgamer.selectDiagnosticScreenshot();
   if(result?.canceled){status.textContent='Выбор изображения отменён.';return;}
   if(!result?.ok)throw Error(result?.message||'Не удалось загрузить изображение.');
   displayDiagnosticScreenshot(result,'Выбранный скриншот');
   await captureLayoutDiagnostic();
   status.textContent='Изображение добавлено в очередь. Проверь предпросмотр.';
  }catch(error){status.textContent=error.message||'Не удалось загрузить изображение.';toast(status.textContent);}
  finally{button.disabled=false;}
 });
 window.latestDiagnosticReportReady=false;
window.diagnosticGitHubConnected=false;
function updateDiagnosticSendButton(){
 const consent=$('diagnosticPrivacyConsent')?.checked===true;
 $('sendDiagnosticReport').disabled=!(window.latestDiagnosticReportReady&&window.diagnosticGitHubConnected&&consent);
}
$('diagnosticPrivacyConsent').addEventListener('change',updateDiagnosticSendButton);
$('saveDiagnosticReport').addEventListener('click',async()=>{
  const button=$('saveDiagnosticReport'),status=$('diagnosticReportStatus');
  button.disabled=true;status.textContent='Подготавливаю безопасный пакет…';
  try{
   const result=await window.cgamer.saveDiagnosticReport($('diagnosticDescription').value);
   if(!result?.ok)throw Error(result?.message||'Не удалось подготовить обращение.');
   window.latestDiagnosticReportReady=true;updateDiagnosticSendButton();
   status.textContent='Пакет готов: '+result.screenshotCount+' скриншот(ов), '+result.fileName+', '+result.jsonFileName+'. Проверь все изображения и отметь согласие на отправку.';
   toast('Пакет диагностики подготовлен.');
  }catch(error){status.textContent=error.message||'Не удалось подготовить обращение.';toast(status.textContent);}
  finally{button.disabled=false;}
 });
async function refreshDiagnosticGitHubState(){
 try{
  const state=await window.cgamer.diagnosticGitHubState();
  window.diagnosticGitHubConnected=!!state?.connected;
  $('diagnosticGitHubStatus').textContent=state?.connected?'GitHub подключён: @'+state.username+'. Можно отправлять диагностику.':state?.needsReauthorization?'Сессия GitHub недействительна. Подключи аккаунт заново.':'GitHub не подключён.';
  $('disconnectDiagnosticGitHub').hidden=!state?.connected;
  updateDiagnosticSendButton();
 }catch{$('diagnosticGitHubStatus').textContent='Не удалось проверить подключение GitHub.';}
}
$('startDiagnosticGitHubAuth').addEventListener('click',async()=>{
 const button=$('startDiagnosticGitHubAuth'),status=$('diagnosticGitHubStatus');
 button.disabled=true;status.textContent='Запрашиваю код авторизации GitHub…';
 try{
  const result=await window.cgamer.diagnosticGitHubStart($('diagnosticGitHubClientId').value);
  if(!result?.userCode||!result?.verificationUri||!Number.isFinite(Number(result.expiresIn))){
   $('diagnosticGitHubDeviceCode').hidden=true;
   $('openDiagnosticGitHubAuth').disabled=true;$('checkDiagnosticGitHubAuth').disabled=true;
   status.textContent=result?.message||'GitHub не вернул код авторизации. Проверь Client ID и включённый Device Flow в настройках OAuth App.';
   return;
  }
  $('diagnosticGitHubDeviceCode').hidden=false;
  $('diagnosticGitHubDeviceCode').textContent='Код GitHub: '+result.userCode+' · Введи его на github.com/login/device. Код действует около '+Math.ceil(Number(result.expiresIn)/60)+' мин.';
  $('openDiagnosticGitHubAuth').disabled=false;$('checkDiagnosticGitHubAuth').disabled=false;
  status.textContent='Код создан. Открой GitHub, введи код и подтверди доступ к приватному репозиторию.';
 }catch(error){status.textContent=error.message||'Не удалось начать авторизацию.';}
 finally{button.disabled=false;}
});
$('openDiagnosticGitHubAuth').addEventListener('click',async()=>{
 const result=await window.cgamer.diagnosticGitHubOpenAuth();
 if(!result?.ok)toast(result?.message||'Не удалось открыть GitHub.');
});
$('checkDiagnosticGitHubAuth').addEventListener('click',async()=>{
 const button=$('checkDiagnosticGitHubAuth'),status=$('diagnosticGitHubStatus');
 button.disabled=true;status.textContent='Проверяю подтверждение GitHub…';
 try{
  const result=await window.cgamer.diagnosticGitHubPoll();
  if(result?.connected){window.diagnosticGitHubConnected=true;$('diagnosticGitHubDeviceCode').hidden=true;status.textContent='GitHub успешно подключён: @'+result.username+'.';toast('GitHub подключён.');}
  else status.textContent=result?.message||'Ожидаю подтверждения GitHub. Повтори проверку через несколько секунд.';
  await refreshDiagnosticGitHubState();
 }catch(error){status.textContent=error.message||'Не удалось проверить авторизацию.';}
 finally{button.disabled=false;}
});
$('disconnectDiagnosticGitHub').addEventListener('click',async()=>{
 await window.cgamer.diagnosticGitHubDisconnect();window.diagnosticGitHubConnected=false;await refreshDiagnosticGitHubState();
});
$('sendDiagnosticReport').addEventListener('click',async()=>{
 const button=$('sendDiagnosticReport'),status=$('diagnosticReportStatus');
 if(!window.latestDiagnosticReportReady||!window.diagnosticGitHubConnected||!$('diagnosticPrivacyConsent').checked)return;
 button.disabled=true;status.textContent='Загружаю скриншот и диагностику в приватный GitHub-репозиторий…';
 try{
  const result=await window.cgamer.diagnosticGitHubSend($('diagnosticDescription').value);
  if(!result?.ok)throw Error(result?.message||'GitHub не подтвердил отправку.');
  status.textContent='Отправлено! Обращение #'+result.issueNumber+' создано. GitHub: '+result.issueUrl;
  const link=document.createElement('a');link.href=result.issueUrl;link.target='_blank';link.rel='noreferrer';link.textContent='Открыть обращение #'+result.issueNumber;link.className='diagnostic-issue-link';status.append(document.createTextNode(' '),link);
  toast('Диагностика отправлена в приватный репозиторий.');
 }catch(error){status.textContent=error.message||'Не удалось отправить диагностику.';toast(status.textContent);}
 finally{updateDiagnosticSendButton();}
});
void refreshDiagnosticGitHubState();
 const topShotButton=$('topScreenshotButton'),topShotMenu=$('topScreenshotMenu');
topShotButton.addEventListener('click',()=>{topShotMenu.hidden=!topShotMenu.hidden;topShotButton.setAttribute('aria-expanded',String(!topShotMenu.hidden));});
$('topScreenshotFull').addEventListener('click',async()=>{topShotMenu.hidden=true;topShotButton.setAttribute('aria-expanded','false');try{
 const result=await window.cgamer.captureDiagnosticScreenshot();if(!result?.ok)throw Error(result?.message||'Не удалось сделать скриншот.');
 await captureLayoutDiagnostic();showPage('admin');displayDiagnosticScreenshot(result);$('diagnosticReportStatus').textContent='Скриншот всего приложения готов. Проверь предпросмотр и сведения.';
 }catch(error){toast(error.message||'Не удалось сделать скриншот.');}});
$('topScreenshotRegion').addEventListener('click',async()=>{topShotMenu.hidden=true;topShotButton.setAttribute('aria-expanded','false');try{await startRegionScreenshot();}catch(error){$('diagnosticReportStatus').textContent=error.message||'Не удалось сделать скриншот.';toast($('diagnosticReportStatus').textContent);}});
$('topScreenshotScroll').addEventListener('click',async()=>{topShotMenu.hidden=true;topShotButton.setAttribute('aria-expanded','false');try{await startScrolledScreenshot();}catch(error){$('diagnosticReportStatus').textContent=error.message||'Не удалось сделать прокручиваемый скриншот.';toast($('diagnosticReportStatus').textContent);}});
document.addEventListener('pointerdown',event=>{if(!topShotMenu.hidden&&!topShotMenu.contains(event.target)&&!topShotButton.contains(event.target)){topShotMenu.hidden=true;topShotButton.setAttribute('aria-expanded','false');}});
$('openDiagnosticsFolder').addEventListener('click',()=>window.cgamer.openDiagnosticsFolder());
function openWorkspaceSection(id){
 const target=document.getElementById(id);if(!target)return;
 if(!target.hasAttribute('tabindex'))target.setAttribute('tabindex','-1');
 target.scrollIntoView?.({block:'start',behavior:'auto'});target.focus({preventScroll:true});
}
document.querySelectorAll('[data-goto]').forEach(b=>b.addEventListener('click',()=>{
 showPage(b.dataset.goto);if(b.dataset.gotoTarget)openWorkspaceSection(b.dataset.gotoTarget);
}));
document.querySelectorAll('[data-twitch-section]').forEach(b=>b.addEventListener('click',()=>openWorkspaceSection(b.dataset.twitchSection)));
document.querySelectorAll('[data-save-manager-settings]').forEach(button=>button.addEventListener('click',()=>{
 if(!$('saveSettings').disabled)$('saveSettings').click();
}));
new MutationObserver(()=>{
 document.querySelectorAll('[data-settings-result]').forEach(el=>el.textContent=$('saveMessage').textContent);
}).observe($('saveMessage'),{childList:true,subtree:true,characterData:true});
document.querySelectorAll('[data-dashboard-action]').forEach(button=>button.addEventListener('click',()=>{const target=$(button.dataset.dashboardAction);if(target)target.click();}));
function syncDashboardDiagnostic(){const source=$('diagnosticResult'),target=$('dashboardDiagnosticResult');if(!source||!target)return;target.replaceChildren(...Array.from(source.childNodes,node=>node.cloneNode(true)));}
const diagnosticSource=$('diagnosticResult');if(diagnosticSource){new MutationObserver(syncDashboardDiagnostic).observe(diagnosticSource,{childList:true,subtree:true,characterData:true});syncDashboardDiagnostic();}

function roleSelect(value='all'){const el=document.createElement('select');for(const [v,t] of [['all','Все'],['subscriber','Подписчики'],['moderator','Модераторы'],['owner','Владелец']])el.add(new Option(t,v));el.value=value||'all';return el;}
function field(label,control){const el=document.createElement('label');el.append(document.createTextNode(label),control);return el;}
function control(type,value,options={}){const el=document.createElement('input');el.type=type;if(type==='checkbox')el.checked=!!value;else el.value=value??'';Object.assign(el,options);return el;}
function eventTypeSelect(value){const el=document.createElement('select');for(const [v,label] of [['twitch.follow','Новый Follows'],['twitch.subscription','Новая подписка'],['twitch.resubscription','Продление'],['twitch.subscription.gift','Подарочная подписка'],['twitch.subscription.gift-bomb','Набор подарков'],['twitch.cheer','Bits'],['twitch.raid','Рейд']]){const o=document.createElement('option');o.value=v;o.textContent=label;el.append(o);}el.value=value||'twitch.follow';return el;}
function rowEditor(type,row={}){
 const el=document.createElement('div');el.className='editor-row '+(type==='timer'?'timer-row':'');
 const fields=type==='timer'?{text:control('text',row.text,{maxLength:350}),minutes:control('number',row.minutes??10,{min:2,max:1440}),minMessages:control('number',row.minMessages??5,{min:0,max:1000}),activityWindow:control('number',row.activityWindow??5,{min:1,max:60}),enabled:control('checkbox',row.enabled??false)}:type==='event'?{type:eventTypeSelect(row.type),reply:control('text',row.reply,{maxLength:350}),cooldown:control('number',row.cooldown??30000,{min:5000,max:600000}),enabled:control('checkbox',row.enabled??false)}:{name:control('text',row.name,{placeholder:'!discord',maxLength:33}),reply:control('text',row.reply,{maxLength:350}),role:roleSelect(row.role),cooldown:control('number',row.cooldown??5000,{min:1000,max:600000}),enabled:control('checkbox',row.enabled??true)};
 const labels={name:'Команда',type:'Событие',reply:'Ответ в чат',role:'Доступ',cooldown:'Пауза, мс',text:'Сообщение',minutes:'Минуты',minMessages:'Сообщений',activityWindow:'Окно, мин',enabled:'Вкл.'};
 for(const [key,input] of Object.entries(fields)){input.dataset.field=key;el.append(field(labels[key],input));}
 const remove=document.createElement('button');remove.className='btn secondary';remove.type='button';remove.textContent='Удалить';remove.onclick=()=>el.remove();el.append(remove);return el;
}
function readRows(id){return Array.from($(id).children,row=>Object.fromEntries(Array.from(row.querySelectorAll('[data-field]'),el=>[el.dataset.field,el.type==='checkbox'?el.checked:el.type==='number'?Number(el.value):el.value])));}
let scheduleRows=[];
function readSchedules(){return scheduleRows.map(row=>({...row,days:[...row.days]}));}
function renderSchedules(rows){
 scheduleRows=Array.isArray(rows)?rows.map(row=>({id:String(row.id),action:row.action==='stop'?'stop':'start',time:/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(row.time)?row.time:'09:00',days:Array.isArray(row.days)?[...row.days]:[],enabled:row.enabled===true,lastRun:String(row.lastRun||'')})):[];
 const target=$('scheduleList');
 if(!scheduleRows.length){target.replaceChildren(Object.assign(document.createElement('div'),{className:'empty',textContent:'Расписаний пока нет.'}));return;}
 const dayNames=['Вс','Пн','Вт','Ср','Чт','Пт','Сб'];
 target.replaceChildren(...scheduleRows.map(row=>{
  const item=document.createElement('div');item.className='editor-row schedule-row';item.dataset.scheduleId=row.id;
  const copy=document.createElement('div');copy.className='schedule-copy';
  const title=document.createElement('b');title.textContent=(row.action==='start'?'Запуск':'Остановка')+' · '+row.time;
  const days=document.createElement('small');days.textContent=row.days.slice().sort((a,b)=>a-b).map(day=>dayNames[day]).join(', ')+' · '+(row.lastRun?'последнее выполнение '+row.lastRun:'ещё не выполнялось');
  copy.append(title,days);
  const enabledLabel=document.createElement('label');enabledLabel.className='check';const enabled=document.createElement('input');enabled.type='checkbox';enabled.checked=row.enabled;enabled.dataset.scheduleEnabled=row.id;const enabledText=document.createElement('span');enabledText.textContent='Вкл.';enabledLabel.append(enabled,enabledText);
  const remove=document.createElement('button');remove.type='button';remove.className='btn secondary';remove.textContent='Удалить';remove.dataset.scheduleRemove=row.id;
  item.append(copy,enabledLabel,remove);return item;
 }));
}
$('addSchedule').addEventListener('click',()=>{
 if(scheduleRows.length>=30)return toast('Достигнут лимит расписаний (30).');
 const days=Array.from($('scheduleDays').querySelectorAll('input:checked'),input=>Number(input.value));
 if(!days.length){$('scheduleStatus').textContent='Выбери хотя бы один день недели.';return;}
 const time=$('scheduleTime').value;if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)){$('scheduleStatus').textContent='Укажи корректное время.';return;}
 scheduleRows.push({id:'schedule-'+Date.now().toString(36),action:$('scheduleAction').value==='stop'?'stop':'start',time,days,enabled:true,lastRun:''});
 renderSchedules(scheduleRows);$('scheduleStatus').textContent='Расписание добавлено. Нажми «Сохранить автоматизацию», чтобы сохранить его.';
});
$('scheduleList').addEventListener('change',event=>{
 const id=event.target.dataset.scheduleEnabled;if(!id)return;
 const row=scheduleRows.find(item=>item.id===id);if(row)row.enabled=event.target.checked;
 $('scheduleStatus').textContent='Изменение готово к сохранению.';
});
$('scheduleList').addEventListener('click',event=>{
 const id=event.target.dataset.scheduleRemove;if(!id)return;
 scheduleRows=scheduleRows.filter(row=>row.id!==id);renderSchedules(scheduleRows);$('scheduleStatus').textContent='Расписание удалено из черновика. Сохрани автоматизацию.';
});

function addRow(id,type,max){if($(id).children.length>=max)return toast('Достигнут лимит записей.');$(id).append(rowEditor(type));}
$('addCustom').onclick=()=>addRow('customCommands','command',50);
$('addTimer').onclick=()=>addRow('timers','timer',10);
$('addEventRule').onclick=()=>addRow('eventRules','event',20);
for(const id of ['saveAutomation','saveCustom'])$(id).onclick=()=>{if(ready)$('saveSettings').click();};
function populateExtra(s){
 $('followThanksEnabled').checked=s.followThanksEnabled!==false;
 $('followThanksLanguage').value=['ru','en','both'].includes(s.followThanksLanguage)?s.followThanksLanguage:'both';
 for(const id of ['antiSpam','ignoreLinks','greetEnabled','wordFilterEnabled','translationToChat','closeToTray'])$(id).checked=!!s[id];
 $('blockedWords').value=(s.blockedWords||[]).join('\n');
 for(const id of ['greetText','translationMinLength','fallbackProvider','theme','zoom'])$(id).value=s[id];
 $('translationIgnoredUsers').value=(s.translationIgnoredUsers||[]).join(', ');
 $('customCommands').replaceChildren(...(s.customCommands||[]).map(x=>rowEditor('command',x)));
 $('timers').replaceChildren(...(s.timers||[]).map(x=>rowEditor('timer',x)));
 $('eventRules').replaceChildren(...(s.eventRules||[]).map(x=>rowEditor('event',x)));
 renderSchedules(s.schedules||[]);
 document.documentElement.dataset.theme=s.theme||'dark';
}
async function saveAppearance(){document.documentElement.dataset.theme=$('theme').value;if(!ready)return;try{const r=await window.cgamer.saveAppearance({theme:$('theme').value,zoom:Number($('zoom').value)});if(!r.ok)toast(r.message);}catch{toast('Не удалось сохранить внешний вид.');}}
$('theme').onchange=saveAppearance;$('zoom').onchange=saveAppearance;

// Конструктор оформления: настройки темы хранятся локально и не затрагивают параметры бота.
(()=>{
 const root=document.documentElement, presets=['cyber','premium','glass','minimal','purple'];
 const defaults={preset:'cyber',accent:'#32cfff',density:'comfortable',glow:true};
 let state={...defaults};
 try{const saved=JSON.parse(localStorage.getItem('cgamer.uiAppearance')||'null');if(saved&&presets.includes(saved.preset))state={...defaults,...saved};}catch{}
 function apply(){
  root.dataset.uiPreset=state.preset;root.dataset.uiDensity=state.density;root.dataset.uiGlow=state.glow?'on':'off';
  root.style.setProperty('--ui-accent',state.accent);
  root.style.setProperty('--ui-accent-strong',state.accent);
  const color=$('uiAccentColor'),density=$('uiDensity'),glow=$('uiGlow');
  if(color)color.value=state.accent;if(density)density.value=state.density;if(glow)glow.checked=state.glow;
  document.querySelectorAll('[data-ui-preset]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.uiPreset===state.preset)));
  const labels={cyber:'Cyber Style',premium:'Premium Dark',glass:'Glass Style',minimal:'Minimal',purple:'Purple Dream'};
  const status=$('appearanceStatus');if(status)status.textContent=labels[state.preset]+' · настройки применены';
 }
 function persist(){apply();try{localStorage.setItem('cgamer.uiAppearance',JSON.stringify(state));}catch{}}
 document.querySelectorAll('[data-ui-preset]').forEach(button=>button.addEventListener('click',()=>{state.preset=button.dataset.uiPreset;persist();}));
 $('uiAccentColor').addEventListener('input',event=>{state.accent=event.target.value;persist();});
 $('uiDensity').addEventListener('change',event=>{state.density=event.target.value;persist();});
 $('uiGlow').addEventListener('change',event=>{state.glow=event.target.checked;persist();});
 $('resetAppearance').addEventListener('click',()=>{state={...defaults};persist();toast('Оформление сброшено.');});
 apply();
})();

const quickKeys=['commandsEnabled','timersEnabled','translationEnabled','greetEnabled','antiSpam','notificationsEnabled'];
const quickId=key=>'quick'+key[0].toUpperCase()+key.slice(1);
let disabledCommandModules=[];
function syncCommandModules(settings){
 disabledCommandModules=Array.isArray(settings?.disabledCommandModules)?settings.disabledCommandModules.slice():[];
 for(const input of document.querySelectorAll('[data-command-module]')){input.checked=!disabledCommandModules.includes(input.dataset.commandModule);input.disabled=!ready;}
}
for(const input of document.querySelectorAll('[data-command-module]'))input.addEventListener('change',async()=>{
 const previous=disabledCommandModules.slice(),next=Array.from(document.querySelectorAll('[data-command-module]:not(:checked)'),item=>item.dataset.commandModule);
 for(const control of document.querySelectorAll('[data-command-module]'))control.disabled=true;
 try{
  const result=await window.cgamer.saveCommandModules(next);
  if(result.ok){disabledCommandModules=Array.isArray(result.disabledModules)?result.disabledModules:next;$('commandModulesStatus').textContent=result.message;}
  else{syncCommandModules({disabledCommandModules:previous});$('commandModulesStatus').textContent=result.message||'Не удалось сохранить модули.';}
 }catch{syncCommandModules({disabledCommandModules:previous});$('commandModulesStatus').textContent='Не удалось сохранить модули.';}
 finally{for(const control of document.querySelectorAll('[data-command-module]'))control.disabled=!ready;}
});
let quickValues={},quickBusy=false,saving=false;
function syncQuick(s){for(const key of quickKeys){quickValues[key]=!!s[key];$(quickId(key)).checked=quickValues[key];}}
function lockQuick(){for(const key of quickKeys)$(quickId(key)).disabled=!ready||quickBusy||saving;$('saveSettings').disabled=!ready||quickBusy||saving;}
for(const key of quickKeys){
 $(quickId(key)).onchange=async()=>{
  const el=$(quickId(key));const requested=el.checked;quickBusy=true;lockQuick();
  try{const r=await window.cgamer.quickSettings({[key]:requested});
   if(r.ok){quickValues[key]=r.value;if($(key))$(key).checked=r.value;if(key==='translationEnabled'){savedTranslation.translationEnabled=r.value;updateTranslationSummary();}}
   toast(r.message);
  }catch{toast('Не удалось сохранить настройку.');}
  finally{el.checked=quickValues[key];quickBusy=false;lockQuick();}
 };
}
let latestMetrics={};
function setMetricText(id,value){const el=$(id);if(el&&el.textContent!==value)el.textContent=value;}
function renderMetrics(m){latestMetrics=m||{};
 if(!document.hidden&&$('page-analytics')?.classList.contains('active')){
  for(const k of ['messages','participants','commands','translations','ignored','reconnects','requests','characters','cacheHits','fallbacks'])
   setMetricText('stat'+k[0].toUpperCase()+k.slice(1),(m?.[k]||0).toLocaleString('ru-RU'));
  setMetricText('statLatency',Number.isFinite(m?.latency)?m.latency+' мс':'—');
  renderUptime();
 }
 if(!document.hidden&&$('page-overview')?.classList.contains('active')){
  for(const [id,key] of [['dashboardMessages','messages'],['dashboardParticipants','participants'],['dashboardCommands','commands']])
   setMetricText(id,(m?.[key]||0).toLocaleString('ru-RU'));
  setMetricText('dashboardLatency',Number.isFinite(m?.latency)?m.latency+' мс':'—');
 }
}
function renderUptime(){const n=latestMetrics.connectionSince?Math.floor(Math.max(0,Date.now()-latestMetrics.connectionSince)/1000):null;$('statUptime').textContent=n===null?'—':Math.floor(n/3600)+'ч '+Math.floor(n%3600/60)+'м';}
let uptimeTimer=null;
function syncUptimeTimer(){
 clearTimeout(uptimeTimer);uptimeTimer=null;
 if(document.hidden)return;
 renderMetrics(latestMetrics);
 if(!$('page-analytics')?.classList.contains('active'))return;
 uptimeTimer=setTimeout(syncUptimeTimer,60000);
}
document.addEventListener('visibilitychange',syncUptimeTimer);
window.addEventListener('cgamer-page-changed',syncUptimeTimer);
syncUptimeTimer();window.cgamer.onMetrics(renderMetrics);
function renderActivityPeriod(){
 const target=$('activityPeriodSummary'),status=$('activityPeriodStatus'),select=$('activityPeriod');
 if(!target||!status||!select)return;
 const result=window.cgamerActivityPeriod.compare(dailyStatsData,select.value);
 status.textContent=result.daysWithData?'Дней с данными: '+result.daysWithData+(result.previous?' · в предыдущем периоде: '+result.previousDays:' · нет данных для сравнения'):'За выбранный период данных пока нет.';
 const labels={messages:'Сообщения',commands:'Команды',translations:'Переводы',participants:'Пик участников за день',follows:'Новые Follows',subscriptions:'Подписки',bits:'Bits',raids:'Рейды'};
 target.replaceChildren(...Object.entries(labels).map(([key,label])=>{
  const tile=document.createElement('div');tile.className='stat-tile';
  const title=document.createElement('small');title.textContent=label;
  const value=document.createElement('strong');value.textContent=result.current[key].toLocaleString('ru-RU');
  const change=document.createElement('small'),before=result.previous?.[key],difference=result.current[key]-before;
  change.textContent=before===undefined?'Нет сравнения':before===0?'Ранее 0':(difference>0?'+':'')+Math.round(difference/before*100)+'% к прошлому периоду';
  tile.append(title,value,change);return tile;
 }));
}
$('activityPeriod').onchange=renderActivityPeriod;
function renderAnalyticsCharts(rows){
 const target=$('analyticsCharts');if(!target)return;const entries=Object.entries(rows||{}).sort(([a],[b])=>a.localeCompare(b)).slice(-14);
 if(!entries.length){target.textContent='Графики появятся после получения статистики от бота.';return;}
 const specs=[['messages','Сообщения'],['commands','Команды'],['participants','Участники'],['follows','Новые Follows'],['subscriptions','Новые подписки'],['bits','Bits'],['raids','Рейды']];
 target.replaceChildren(...specs.map(([key,label])=>{const card=document.createElement('section');card.className='analytics-card';const heading=document.createElement('h4');heading.textContent=label;const chart=document.createElement('div');chart.className='analytics-bars';const max=Math.max(1,...entries.map(([,v])=>Number(v[key])||0));for(const [day,values] of entries){const column=document.createElement('div');column.className='analytics-column';const value=Number(values[key])||0;const bar=document.createElement('div');bar.className='analytics-bar '+key;bar.style.height=Math.max(3,Math.round(value/max*100))+'%';bar.title=day+': '+value.toLocaleString('ru-RU');const number=document.createElement('small');number.textContent=value.toLocaleString('ru-RU');const date=document.createElement('span');date.textContent=day.slice(5);column.append(number,bar,date);chart.append(column);}card.append(heading,chart);return card;}));
}
function aggregateMonthlyStats(rows){
 const additive=['messages','commands','translations','follows','subscriptions','resubscriptions','giftedSubscriptions','giftBombs','cheers','bits','raids','raidViewers'];
 const grouped={};
 for(const [day,values] of Object.entries(rows||{})){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))continue;
  const month=day.slice(0,7),entry=grouped[month]||(grouped[month]={days:0,participantsPeak:0});
  entry.days++;
  for(const key of additive){const value=Number(values?.[key]);if(Number.isFinite(value)&&value>=0)entry[key]=(entry[key]||0)+value;}
  const participants=Number(values?.participants);if(Number.isFinite(participants)&&participants>=0)entry.participantsPeak=Math.max(entry.participantsPeak,participants);
 }
 return Object.entries(grouped).sort(([a],[b])=>a.localeCompare(b)).slice(-12);
}
function renderMonthlyStats(rows){
 const entries=aggregateMonthlyStats(rows).slice().reverse(),target=$('monthlyStats'),charts=$('monthlyAnalyticsCharts');
 if(!entries.length){target.textContent='Месячная сводка появится после получения статистики.';charts.textContent='Месячные графики появятся после накопления статистики.';return;}
 const format=month=>new Date(month+'-01T00:00:00Z').toLocaleDateString('ru-RU',{month:'long',year:'numeric',timeZone:'UTC'});
 const groups=[
  {title:'Активность и аудитория',description:'Дни со статистикой, сообщения, команды и пик участников.',columns:[['days','Дней со статистикой'],['messages','Сообщения'],['commands','Команды'],['translations','Переводы'],['participantsPeak','Пик участников/день']]},
  {title:'Подписки и поддержка',description:'Новые Follows, подписки, подарки, Bits и рейды.',columns:[['follows','Follows'],['subscriptions','Подписки'],['giftedSubscriptions','Подарочные'],['bits','Bits'],['raids','Рейды']]}
 ];
 target.replaceChildren(...groups.map(group=>renderGroupedStatsTable(group.title,group.description,entries.map(([month,v])=>[format(month),v]),group.columns,'monthly-stats-table')));
 const chartSpecs=[['messages','Сообщения за месяц'],['commands','Команды за месяц'],['bits','Bits за месяц'],['subscriptions','Подписки за месяц']];
 charts.replaceChildren(...chartSpecs.map(([key,label])=>{const card=document.createElement('section');card.className='analytics-card';const heading=document.createElement('h4');heading.textContent=label;const chart=document.createElement('div');chart.className='analytics-bars';const max=Math.max(1,...entries.map(([,v])=>Number(v[key])||0));for(const [month,values] of entries){const column=document.createElement('div');column.className='analytics-column';const value=Number(values[key])||0;const bar=document.createElement('div');bar.className='analytics-bar '+key;bar.style.height=Math.max(3,Math.round(value/max*100))+'%';bar.title=month+': '+value.toLocaleString('ru-RU');const number=document.createElement('small');number.textContent=value.toLocaleString('ru-RU');const date=document.createElement('span');date.textContent=month.slice(2);column.append(number,bar,date);chart.append(column);}card.append(heading,chart);return card;}));
}
function renderGroupedStatsTable(title,description,entries,columns,tableClass='stats-data-table'){
 const card=document.createElement('section');card.className='stats-group-card';
 const heading=document.createElement('div');heading.className='stats-group-heading';
 const titleEl=document.createElement('h3');titleEl.textContent=title;
 const descriptionEl=document.createElement('p');descriptionEl.textContent=description||'';
 heading.append(titleEl,descriptionEl);
 const wrap=document.createElement('div');wrap.className='stats-table-wrap';
 const table=document.createElement('table');table.className='stats-data-table '+tableClass;
 const thead=document.createElement('thead'),headRow=document.createElement('tr');
 const periodHead=document.createElement('th');periodHead.scope='col';periodHead.textContent='Период';headRow.append(periodHead);
 for(const [,label] of columns){const th=document.createElement('th');th.scope='col';th.textContent=label;headRow.append(th);}
 thead.append(headRow);
 const tbody=document.createElement('tbody');
 for(const [period,values] of entries){const row=document.createElement('tr');const periodCell=document.createElement('th');periodCell.scope='row';periodCell.textContent=period;row.append(periodCell);
  for(const [key] of columns){const cell=document.createElement('td');const value=Number(values?.[key]??0);cell.textContent=Number.isFinite(value)?value.toLocaleString('ru-RU'):'0';row.append(cell);}
  tbody.append(row);
 }
 table.append(thead,tbody);wrap.append(table);card.append(heading,wrap);return card;
}
function renderDailyStats(rows){
 dailyStatsData=rows&&typeof rows==='object'?rows:{};renderActivityPeriod();renderAnalyticsCharts(dailyStatsData);renderMonthlyStats(dailyStatsData);
 const target=$('dailyStats');if(!target)return;const entries=Object.entries(dailyStatsData).sort(([a],[b])=>b.localeCompare(a));
 if(!entries.length){target.textContent='История появится после получения статистики от бота.';return;}
 const format=day=>new Date(day+'T00:00:00').toLocaleDateString('ru-RU',{day:'2-digit',month:'short',year:'numeric'});
 const groups=[
  {title:'Активность чата',description:'Основные показатели общения и работы бота.',columns:[['messages','Сообщения'],['participants','Участники'],['commands','Команды'],['translations','Переводы']]},
  {title:'Аудитория и подписки',description:'Новые зрители, подписки и подарки.',columns:[['follows','Новые Follows'],['subscriptions','Новые подписки'],['resubscriptions','Продления'],['giftedSubscriptions','Подарочные подписки'],['giftBombs','Gift bombs']]},
  {title:'Поддержка канала',description:'Cheer, Bits и рейдовая активность.',columns:[['cheers','Cheer'],['bits','Bits'],['raids','Рейды'],['raidViewers','Зрители рейдов']]}
 ];
 target.replaceChildren(...groups.map(group=>renderGroupedStatsTable(group.title,group.description,entries.map(([day,v])=>[format(day),v]),group.columns,'daily-stats-table')));
}
$('exportStats').onclick=async()=>{try{const r=await window.cgamer.exportStats();toast(r.message);}catch{toast('Не удалось экспортировать статистику.');}};
function renderFaults(rows){const el=$('faultHistory');if(!rows?.length){el.textContent='Нет сохранённых сбоев.';return;}el.replaceChildren(...rows.slice().reverse().map(r=>{const row=document.createElement('div');row.className='fault-row';const time=document.createElement('span');time.textContent=new Date(r.time).toLocaleString('ru-RU');const name=document.createElement('b');name.textContent=({crash:'Аварийное завершение',disconnected:'Разрыв соединения','auth-error':'Ошибка авторизации'})[r.kind]||'Сбой';row.append(name,time);return row;}));}
$('refreshFaults').onclick=async()=>{try{renderFaults(await window.cgamer.getFaults());}catch{toast('Не удалось прочитать историю.');}};
const action=(id,fn)=>{$(id).onclick=async()=>{const b=$(id);b.disabled=true;try{const r=await fn();if(r?.message)toast(r.message);}catch{toast('Операция не выполнена.');}finally{b.disabled=false;}};};
action('settingsBackup',()=>window.cgamer.settingsBackup());
action('runDiagnostic',async()=>{
 const [r,data]=await Promise.all([window.cgamer.twitchDiagnostic(),window.cgamer.initial()]);
 const labels={connected:'Подключён',stopped:'Остановлен',connecting:'Подключение',reconnecting:'Переподключение',disconnected:'Нет связи','auth-error':'Ошибка авторизации',stopping:'Остановка'};
 const platforms=data?.platforms||platformState||{},lines=[];
 if(r?.ok){
  const d=r.result;
  lines.push('Twitch · '+(d.token?.message||'Токен не проверен'),'Процесс / IRC: '+(labels[d.state]||'Неизвестно'),'Вход в канал: '+(d.joined?'Подтверждён':'Не подтверждён'),'Задержка: '+(d.latency===null?'Нет измерения':d.latency+' мс'));
  if(d.token?.ok)lines.push('Срок токена: '+(d.token.expiresIn>0?Math.floor(d.token.expiresIn/60)+' мин.':'Не указан'));
  lines.push(d.advice||'');
 }else lines.push('Twitch · активная проверка не выполнена: '+(r?.message||'нет ответа'));
 const eventSub=platforms.eventSubStatus||'stopped',eventSubAccounts=data?.settings?.eventSubAccounts||platforms.eventSubAccounts||[];
 lines.push('Twitch EventSub · '+(eventSub==='ready'?'подключён':eventSub==='connecting'?'подключается':eventSub==='error'?'ошибка — смотри журнал':eventSubAccounts.length?'аккаунт сохранён, соединение не подтверждено':'аккаунт владельца не подключён'));
 const yt=platforms.youtube||{},ytStatus={receiving:'чат активен',waiting:'ожидание сообщений',error:'ошибка чата',stopped:yt.hasToken?'аккаунт сохранён, чат остановлен':'не подключён'};
 lines.push('YouTube · '+(ytStatus[yt.chatStatus]|| (yt.hasToken?'аккаунт сохранён':'не подключён'))+' (статус подключения, без повторной OAuth-проверки)');
 const kick=platforms.kick||{},kickStatus={receiving:'приём событий активен',waiting:'ожидание событий',stopped:kick.hasToken?'аккаунт сохранён, приём остановлен':'не подключён',error:'ошибка приёма'};
 lines.push('Kick · '+(kickStatus[kick.listenerStatus]||(kick.hasToken?'аккаунт сохранён':'не подключён'))+' (экспериментальная интеграция)');
 const gg=platforms.goodgame||{},ggStatus={receiving:'публичный чат активен',connecting:'подключение',joining:'вход в чат',reconnecting:'переподключение',error:'ошибка: '+(gg.lastError||'смотри журнал'),stopped:'публичный чат остановлен'};
 lines.push('GoodGame · '+(ggStatus[gg.status]||'статус не получен')+' (только чтение)');
 const vk=platforms.vk||{};
 lines.push('VK Видео Live · '+(vk.hasToken?'API-токен сохранён; чат в этой версии не реализован':'API-токен не подключён'));
 lines.push('Проверено: '+new Date().toLocaleTimeString('ru-RU'));
 $('diagnosticResult').replaceChildren(...lines.filter(Boolean).map(line=>Object.assign(document.createElement('div'),{textContent:line})));
 return {message:'Сводка подключений обновлена. OAuth активно проверен для Twitch; для остальных платформ показан последний известный статус.'};
});
$('toggleOauth').onclick=()=>{const field=$('oauth');const visible=field.type==='password';field.type=visible?'text':'password';$('toggleOauth').textContent=visible?'Скрыть':'Показать';$('toggleOauth').setAttribute('aria-label',visible?'Скрыть токен':'Показать токен');$('toggleOauth').setAttribute('aria-pressed',String(visible));};
action('tokenTest',async()=>{const r=await window.cgamer.tokenTest({oauth:$('oauth').value,botUsername:$('botUsername').value.trim()});$('savedTokenStatus').textContent=r.ok?'Токен действителен и принадлежит '+$('botUsername').value.trim()+'.':r.message||'Проверка не пройдена.';return r;});
window.cgamer.onTwitchDeviceCode(v=>{if(v.complete){$('deviceCodeStatus').textContent='Авторизация cgamer_bot завершена.';return;}$('deviceCodeStatus').textContent='Открой '+v.verificationUri+' и введи код: '+v.userCode;});
action('twitchDeviceConnect',async()=>{ $('deviceCodeStatus').textContent='Запрашиваю код для cgamer_bot…'; const r=await window.cgamer.twitchDeviceConnect(); if(r.ok){$('savedTokenStatus').textContent='cgamer_bot подключён. Токен сохранён защищённо.';$('tokenHint').textContent='Токен IRC-бота обновляется автоматически.';$('setupPrompt').hidden=true;} else $('deviceCodeStatus').textContent=r.message||'Не удалось подключить cgamer_bot.'; return r;});
function renderTwitchChannelSetupHint(){const hint=$('twitchChannelSetupHint');if(!hint)return;const channel=$('twitchChannel').value.trim().replace(/^#/,'').toLowerCase();const accounts=Array.from($('eventSubAccountSelect').options).map(option=>option.value.toLowerCase());const active=$('eventSubAccountSelect').value.toLowerCase();if(!channel){hint.textContent='Укажи логин канала Twitch.';hint.classList.remove('connected');return;}if(!accounts.includes(channel)){hint.textContent='Для канала '+channel+' ещё не добавлен вход владельца. Нажми «Добавить / авторизовать владельца» ниже и войди именно как '+channel+'. Авторизация чат-бота находится выше и выполняется отдельно.';hint.classList.remove('connected');return;}if(active!==channel){hint.textContent='Аккаунт владельца '+channel+' уже сохранён. Выбери '+channel+' в списке «Активный аккаунт владельца канала» прямо здесь, затем перезапусти EventSub.';hint.classList.remove('connected');return;}hint.textContent='✓ Аккаунт владельца '+channel+' добавлен и выбран. Сохрани параметры Twitch и перезапусти EventSub.';hint.classList.add('connected');}
function renderEventSubAccounts(names,active){const select=$('eventSubAccountSelect');select.replaceChildren(...(names||[]).map(name=>new Option(name,name)));select.disabled=!(names||[]).length;select.value=active||'';$('twitchEventSubLogout').disabled=!(names||[]).length;$('eventSubRestartBtn').disabled=!(names||[]).length||!active;renderEventSubStatus(platformState?.eventSubStatus||'stopped',active);renderTwitchChannelSetupHint();}
function renderEventSubStatus(status,username){const el=$('eventSubAccountStatus');const ready=status==='ready';el.classList.toggle('connected',ready);el.textContent=ready?'✓ EventSub подключён · владелец канала: '+(username||'выбранный аккаунт'):status==='connecting'?'⏳ EventSub подключается…':status==='error'?'✕ Ошибка EventSub · смотри журнал событий':username?'Аккаунт выбран: '+username+' · требуется перезапуск бота':'Аккаунт владельца канала не подключён.';}
$('twitchChannel').addEventListener('input',renderTwitchChannelSetupHint);
$('eventSubAccountSelect').addEventListener('change',async()=>{const r=await window.cgamer.twitchEventSubSelect($('eventSubAccountSelect').value);if(r.ok){$('eventSubRestartBtn').disabled=false;renderEventSubStatus('stopped',r.username);renderTwitchChannelSetupHint();toast('Аккаунт выбран. Нажми «Перезапустить EventSub», чтобы применить его.');}else toast(r.message);});
window.cgamer.onTwitchEventSubDeviceCode(v=>{if(v.complete){$('eventSubDeviceCodeStatus').textContent='Аккаунт добавлен в список EventSub.';return;}$('eventSubDeviceCodeStatus').textContent='Открой '+v.verificationUri+' и введи код: '+v.userCode;});
action('twitchEventSubConnect',async()=>{ $('eventSubDeviceCodeStatus').textContent='Запрашиваю код для нового Twitch-аккаунта…';const r=await window.cgamer.twitchEventSubDeviceConnect();if(r.ok){$('eventSubAccountStatus').textContent=r.message;const data=await window.cgamer.initial();renderEventSubAccounts(data.settings.eventSubAccounts,data.settings.activeEventSubUsername);}else $('eventSubDeviceCodeStatus').textContent=r.message||'Не удалось подключить EventSub.';return r;});
action('twitchEventSubLogout',async()=>{const r=await window.cgamer.twitchEventSubLogout();if(r.ok){const data=await window.cgamer.initial();renderEventSubAccounts(data.settings.eventSubAccounts,data.settings.activeEventSubUsername);}return r;});
action('eventSubRestartBtn',async()=>{renderEventSubStatus('connecting',$('eventSubAccountSelect').value);if(currentStatus.running){const stopped=await window.cgamer.stop();if(!stopped.ok)return stopped;for(let i=0;i<100&&currentStatus.running;i++)await new Promise(r=>setTimeout(r,100));if(currentStatus.running)return {ok:false,message:'Бот ещё завершает работу. Повтори перезапуск через несколько секунд.'};}const started=await window.cgamer.start();if(!started.ok){renderEventSubStatus('error',$('eventSubAccountSelect').value);return started;}return {ok:true,message:'Бот запущен. Ожидаю подтверждения EventSub от Twitch…'};});
action('providerTest',()=>window.cgamer.providerTest());
action('copyDiagnostic',()=>window.cgamer.copyDiagnostic());
action('copyLogs',()=>window.cgamer.copyLogs({level:$('logLevel').value,query:$('logQuery').value}));
action('exportSettings',()=>window.cgamer.exportSettings());action('importSettings',()=>window.cgamer.importSettings());
action('restoreProfiles',()=>window.cgamer.restoreProfiles());action('releaseHistory',()=>window.cgamer.releaseHistory());
$('rollbackSettingsBtn').onclick=async()=>{
 if(!window.confirm('Восстановить настройки из копии перед последним обновлением? Текущие настройки будут сохранены в резервной копии.'))return;
 const button=$('rollbackSettingsBtn');button.disabled=true;
 try{
  const result=await window.cgamer.settingsRollback();$('updateDetail').textContent=result.message||'';
  if(result.ok&&result.settings){
   const s=result.settings;updateConfiguredIdentity(s);
   for(const key of ['botUsername','twitchChannel','translationProvider','libreEndpoint'])if($(key))$(key).value=s[key]??'';
   renderEventSubAccounts(s.eventSubAccounts,s.activeEventSubUsername);
   for(const key of ['autoReconnect','notificationsEnabled','autoStartBot','autoRestartBot','launchAtLogin','startMinimized'])if($(key))$(key).checked=key==='autoRestartBot'?s[key]!==false:!!s[key];
   renderCommands(s);populateExtra(s);syncQuick(s);syncCommandModules(s);syncProviderFields();
   $('updateChannel').value=s.updateChannel==='beta'?'beta':'latest';
   $('updateChannelHint').textContent=$('updateChannel').value==='beta'?'Тестовый канал: доступны предварительные сборки. Возможны ошибки.':'Стабильный канал получает только проверенные официальные версии.';
   savedTranslation={translationEnabled:!!s.translationEnabled,translationTarget:s.translationTarget||savedTranslation.translationTarget};
   $('translationEnabled').checked=!!s.translationEnabled;
   $('translationTarget').value=savedTranslation.translationTarget;
  }
  toast(result.message||'Откат настроек завершён.');
 }catch{toast('Не удалось восстановить настройки.');}
 finally{button.disabled=false;}
};

function renderCommands(settings){$('commandGrid').replaceChildren(...commandGroups.map(([cmd,desc])=>{
 const key=cmd.split(' ')[0];const item=document.createElement('div');item.className='command-item';
 const label=document.createElement('label');label.className='check';const box=document.createElement('input');box.type='checkbox';box.checked=!(settings.disabledCommands||[]).includes(key);box.dataset.command=key;
 const text=document.createElement('span');const code=document.createElement('code');code.textContent=cmd;const detail=document.createElement('small');detail.textContent=desc;text.append(code,detail);label.append(box,text);
 const delay=document.createElement('input');delay.type='number';delay.min=500;delay.max=60000;delay.step=500;delay.value=settings.commandCooldowns?.[key]??1500;delay.dataset.cooldown=key;delay.setAttribute('aria-label','Пауза '+key+' в миллисекундах');
 const wrapper=document.createElement('label');wrapper.textContent='Пауза, мс';wrapper.append(delay);const role=roleSelect(settings.commandRoles?.[key]);role.dataset.role=key;const roleWrap=document.createElement('label');roleWrap.textContent='Доступ';roleWrap.append(role);item.append(label,wrapper,roleWrap);return item;
}));}
$('saveCommands').onclick=()=>{if(ready)$('saveSettings').click();};
function syncProviderFields(){const p=$('translationProvider').value;$('libreFields').hidden=p!=='libretranslate';$('providerKeyFields').hidden=p==='mymemory';$('providerKey').value='';}
$('translationProvider').onchange=syncProviderFields;
$('restartBtn').onclick=async()=>{try{toast((await window.cgamer.stop()).message);for(let i=0;i<60&&currentStatus.running;i++)await new Promise(r=>setTimeout(r,100));if(currentStatus.running)return toast('Бот ещё завершает работу.');toast((await window.cgamer.start()).message);}catch{toast('Ошибка перезапуска.');}};
$('startBtn').addEventListener('click',async()=>{try{const r=await window.cgamer.start();toast(r.message);}catch{toast('Не удалось запустить бота.');}});$('stopBtn').addEventListener('click',async()=>{try{const r=await window.cgamer.stop();toast(r.message);}catch{toast('Не удалось остановить бота.');}});
let restartTwitchAfterSave=false;
$('saveSettings').addEventListener('click', async () => {
  const btn = $('saveSettings');
  if(saving||quickBusy||!ready)return;
  saving=true;lockQuick();
  const input = {
    followThanksEnabled:$('followThanksEnabled').checked,followThanksLanguage:$('followThanksLanguage').value,
    commandsEnabled:quickValues.commandsEnabled,timersEnabled:quickValues.timersEnabled,
    customCommands:readRows('customCommands'),timers:readRows('timers'),eventRules:readRows('eventRules'),
    schedules:readSchedules(),
    commandRoles:Object.fromEntries(Array.from(document.querySelectorAll('[data-role]'),x=>[x.dataset.role,x.value])),
    antiSpam:$('antiSpam').checked,ignoreLinks:$('ignoreLinks').checked,wordFilterEnabled:$('wordFilterEnabled').checked,blockedWords:$('blockedWords').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean),greetEnabled:$('greetEnabled').checked,greetText:$('greetText').value,
    translationToChat:$('translationToChat').checked,translationMinLength:Number($('translationMinLength').value),translationIgnoredUsers:$('translationIgnoredUsers').value.split(',').map(x=>x.trim()),
    fallbackProvider:$('fallbackProvider').value,closeToTray:$('closeToTray').checked,theme:$('theme').value,zoom:Number($('zoom').value),
    oauth: $('oauth').value, botUsername:$('botUsername').value.trim(),twitchChannel:$('twitchChannel').value.trim(),autoReconnect:$('autoReconnect').checked,notificationsEnabled:$('notificationsEnabled').checked,
    translationProvider:$('translationProvider').value,libreEndpoint:$('libreEndpoint').value,providerKey:$('providerKey').value,
    disabledCommands:Array.from(document.querySelectorAll('[data-command]:not(:checked)'),x=>x.dataset.command),
    disabledCommandModules:Array.from(document.querySelectorAll('[data-command-module]:not(:checked)'),x=>x.dataset.commandModule),
    commandCooldowns:Object.fromEntries(Array.from(document.querySelectorAll('[data-cooldown]'),x=>[x.dataset.cooldown,Number(x.value)])), autoStartBot: $('autoStartBot').checked,
    autoRestartBot: $('autoRestartBot').checked, launchAtLogin: $('launchAtLogin').checked,
    startMinimized: $('startMinimized').checked,
    translationEnabled: $('translationEnabled').checked, translationTarget: $('translationTarget').value
  };
  let twitchSettingsSaved = false;
  try {
    const r = await window.cgamer.saveSettings(input);
    twitchSettingsSaved = !!r.ok;
    $('saveMessage').textContent = r.message;
    if (r.ok) {
      updateConfiguredIdentity(input);
      $('oauth').value = ''; $('providerKey').value='';
      $('setupPrompt').hidden=!!r.hasToken;
      $('tokenHint').textContent = r.hasToken ? 'OAuth-токен сохранён в защищённом хранилище Windows.' : 'Токен ещё не добавлен. Вставь значение, начинающееся с oauth:.';
      $('savedTokenStatus').textContent=r.hasToken?'Токен сохранён (действительность проверяется отдельно).':'Токен не сохранён.';
      syncQuick(input);
      savedTranslation = { translationEnabled: input.translationEnabled, translationTarget: input.translationTarget };
      updateTranslationSummary();
      if(restartTwitchAfterSave){
        if(r.restartRequired&&currentStatus.running){
          $('saveMessage').textContent='Настройки сохранены. Останавливаю старое подключение Twitch…';
          const stopped=await window.cgamer.stop();
          if(!stopped.ok)throw new Error(stopped.message||'Не удалось остановить бота.');
          for(let i=0;i<100&&currentStatus.running;i++)await new Promise(resolve=>setTimeout(resolve,100));
          if(currentStatus.running)throw new Error('Бот ещё завершает работу. Повтори перезапуск.');
          $('saveMessage').textContent='Запускаю бота в канале '+$('twitchChannel').value.trim()+'…';
          const started=await window.cgamer.start();
          if(!started.ok)throw new Error(started.message||'Не удалось запустить бота.');
          $('saveMessage').textContent='✓ Настройки применены. Бот запускается в канале '+$('twitchChannel').value.trim()+'.';
        }else if(r.restartRequired){
          $('saveMessage').textContent='✓ Настройки сохранены. Бот остановлен — нажми «Запустить», чтобы подключиться к каналу '+$('twitchChannel').value.trim()+'.';
        }else{
          $('saveMessage').textContent='✓ Настройки Twitch сохранены. Перезапуск не требуется.';
        }
      }
    }
    toast($('saveMessage').textContent||r.message);
  } catch(e) { if(restartTwitchAfterSave&&twitchSettingsSaved)$('saveMessage').textContent='Настройки сохранены, но перезапуск не завершён: '+(e?.message||'проверь состояние бота.');toast(e?.message||'Не удалось сохранить настройки.'); }
  finally { restartTwitchAfterSave=false;saving=false;lockQuick(); }
});
$('saveTwitchSetup').addEventListener('click',()=>{ if(saving||!ready)return;restartTwitchAfterSave=true;$('saveMessage').textContent='Сохраняем параметры Twitch…';$('saveSettings').click(); });
let configProfiles=[];
function renderConfigProfiles(value){
 const payload=Array.isArray(value)?{profiles:value}:value||{};
 configProfiles=Array.isArray(payload.profiles)?payload.profiles:[];
 const select=$('configProfileSelect'),selected=select.value;
 select.replaceChildren(new Option(configProfiles.length?'Выбери профиль':'Нет сохранённых профилей',''),...configProfiles.map(p=>new Option(p.name,p.id)));
 const active=payload.activeId||selected;
 if(configProfiles.some(p=>p.id===active))select.value=active;
 $('applyConfigProfile').disabled=!select.value;
 $('deleteConfigProfile').disabled=!select.value;
}
$('configProfileSelect').addEventListener('change',()=>{const enabled=!!$('configProfileSelect').value;$('applyConfigProfile').disabled=!enabled;$('deleteConfigProfile').disabled=!enabled;});
$('saveConfigProfile').addEventListener('click',async()=>{
 const name=$('configProfileName').value.trim();if(!name){$('configProfileStatus').textContent='Сначала укажи название профиля.';return;}
 $('saveConfigProfile').disabled=true;
 try{const r=await window.cgamer.configProfilesSave(name);$('configProfileStatus').textContent=r.message;if(r.ok){$('configProfileName').value='';renderConfigProfiles(r.profiles);$('configProfileSelect').dispatchEvent(new Event('change'));}}
 catch{$('configProfileStatus').textContent='Не удалось сохранить профиль.';}
 finally{$('saveConfigProfile').disabled=false;}
});
$('applyConfigProfile').addEventListener('click',async()=>{
 const id=$('configProfileSelect').value;if(!id)return;
 $('applyConfigProfile').disabled=true;
 try{const r=await window.cgamer.configProfilesApply(id);$('configProfileStatus').textContent=r.message;if(r.ok){const s=r.settings||{};updateConfiguredIdentity(s);for(const key of ['botUsername','twitchChannel','translationProvider','libreEndpoint'])if($(key)&&s[key]!==undefined)$(key).value=s[key];for(const key of ['autoReconnect','notificationsEnabled','autoStartBot','autoRestartBot','launchAtLogin','startMinimized'])if($(key))$(key).checked=key==='autoRestartBot'?s[key]!==false:!!s[key];renderEventSubAccounts(s.eventSubAccounts,s.activeEventSubUsername);renderCommands(s);populateExtra(s);syncQuick(s);syncCommandModules(s);syncProviderFields();$('updateChannel').value=s.updateChannel==='beta'?'beta':'latest';$('updateChannelHint').textContent=$('updateChannel').value==='beta'?'Тестовый канал: доступны предварительные сборки. Возможны ошибки.':'Стабильный канал получает только проверенные официальные версии.';savedTranslation={translationEnabled:!!s.translationEnabled,translationTarget:s.translationTarget||savedTranslation.translationTarget};$('translationEnabled').checked=!!s.translationEnabled;$('translationTarget').value=savedTranslation.translationTarget;}}
 catch{$('configProfileStatus').textContent='Не удалось применить профиль.';}
 finally{$('applyConfigProfile').disabled=!$('configProfileSelect').value;}
});
$('deleteConfigProfile').addEventListener('click',async()=>{
 const id=$('configProfileSelect').value;if(!id)return;
 if(!window.confirm('Удалить выбранный профиль конфигурации?'))return;
 try{const r=await window.cgamer.configProfilesDelete(id);$('configProfileStatus').textContent=r.message;if(r.ok)renderConfigProfiles(r.profiles);}
 catch{$('configProfileStatus').textContent='Не удалось удалить профиль.';}
});
$('backupBtn').addEventListener('click',async()=>{const r=await window.cgamer.backup();toast(r.message)});$('folderBtn').addEventListener('click',()=>window.cgamer.openDataFolder());$('openFolder').addEventListener('click',()=>window.cgamer.openDataFolder());$('clearLogs').addEventListener('click',()=>{clearedLogId=logEntries.at(-1)?.id||0;renderLogs();});
window.cgamer.onLog(addLog);window.cgamer.onStatus(updateStatus);window.cgamer.onManagerEvent(addManagerEvent);
window.cgamer.initial().then(data => {
  updateStatus(data.status); updateUpdateUI(data.update);renderConfigProfiles(data.configProfiles||{});
  for(const key of ['botUsername','twitchChannel','translationProvider','libreEndpoint'])$(key).value=data.settings[key];
  renderEventSubAccounts(data.settings.eventSubAccounts,data.settings.activeEventSubUsername);
  for(const key of ['autoReconnect','notificationsEnabled'])$(key).checked=data.settings[key];
  renderCommands(data.settings);populateExtra(data.settings);renderMetrics(data.metrics||{});renderDailyStats(data.dailyStats||{});renderViewerAnalytics(data.viewerAnalytics||{});renderFaults(data.faults);syncProviderFields();ready=true;syncQuick(data.settings);syncCommandModules(data.settings);lockQuick();
  const build = data.buildInfo || {};
  $('appVersion').textContent = `Версия ${data.version}` + (build.buildNumber ? ` (Build ${build.buildNumber})` : '');
  $('currentVersion').textContent = `Установленная версия: ${data.version}`;
  $('updateChannel').value = data.settings.updateChannel === 'beta' ? 'beta' : 'latest';
  $('updateChannelHint').textContent = $('updateChannel').value === 'beta' ? 'Тестовый канал: доступны предварительные сборки. Возможны ошибки.' : 'Стабильный канал получает только проверенные официальные версии.';
  $('currentBuild').textContent = build.buildNumber
    ? `Сборка GitHub Actions: #${build.buildNumber} · commit ${build.commit || '—'}`
    : 'Сборка: локальная или без метаданных';
  updateUpdateUI(data.update);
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
  $('setupPrompt').hidden=!!data.settings.hasToken;
  $('tokenHint').textContent = data.settings.hasToken ? 'OAuth-токен уже сохранён в защищённом хранилище Windows.' : 'Токен ещё не добавлен. Вставь значение, начинающееся с oauth:.';
  $('profileState').textContent = 'Локально';
  if (data.logs.length) { for(const entry of data.logs)if(!logEntries.some(e=>e.id===entry.id))logEntries.push(entry); logEntries.sort((a,b)=>a.id-b.id);logEntries=logEntries.slice(-2000); $('recentLogs').replaceChildren(...logEntries.slice(-5).map(logRow));renderLogs(); }
  (data.managerEvents||[]).forEach(addManagerEvent);
  data.translations.forEach(addTranslation);
  applyPlatformState(data.platforms||{twitch:{hasToken:data.settings.hasToken,username:data.settings.botUsername}});
  (data.platformChat||[]).forEach(addPlatformChat);
}).catch(()=>toast('Не удалось загрузить интерфейс. Перезапусти менеджер.'));

function updateUpdateUI(u) {
  if (!u) return;
  $('updateState').textContent = u.status === 'checking' ? 'Проверяем обновления…' :
    u.status === 'available' ? 'Доступно обновление' :
    u.status === 'downloading' ? `Загрузка обновления: ${u.percent || 0}%` :
    u.status === 'downloaded' ? 'Обновление загружено' :
    u.status === 'current' ? 'Проверка завершена' :
    u.status === 'error' ? 'Ошибка обновления' :
    u.status === 'dev' ? 'Режим разработки' : 'Проверка обновлений';
  $('updateDetail').textContent = u.message || '';
  $('updateChannel').disabled = ['checking', 'available', 'downloading', 'downloaded'].includes(u.status);
  $('updateProgress').hidden=!['downloading','downloaded'].includes(u.status);$('updateProgress').value=u.percent||0;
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
$('updateChannel').addEventListener('change', async () => {
  const channel = $('updateChannel').value;
  $('updateChannel').disabled = true;
  try {
    const result = await window.cgamer.setUpdateChannel(channel);
    if (!result.ok) { $('updateChannel').value = channel === 'beta' ? 'latest' : 'beta'; toast(result.message); }
    else { $('updateChannelHint').textContent = channel === 'beta' ? 'Тестовый канал: доступны предварительные сборки. Возможны ошибки.' : 'Стабильный канал получает только проверенные официальные версии.'; toast(result.message); }
  } finally { $('updateChannel').disabled = false; }
});

// Платформы: никакие сохранённые токены не передаются renderer.
let platformState={},platformBusy=false,multiEntries=[],multiCursor=0;
function renderLinkedChannels(channels,credentials=[]){
 const target=$('linkedChannels');if(!target)return;
 const rows=Array.isArray(channels)?channels:[];
 if(!rows.length){target.replaceChildren(Object.assign(document.createElement('div'),{className:'empty',textContent:'Добавленных каналов пока нет.'}));return;}
 target.replaceChildren(...rows.map(channel=>{
  const row=document.createElement('article');row.className='linked-channel-row';
  const info=document.createElement('div');info.className='linked-channel-info';
  const title=document.createElement('b');title.textContent=channel.platformName+' · '+channel.handle;
  const url=document.createElement('small');url.textContent=channel.url;
  const status=document.createElement('small');
  status.textContent=channel.status==='receiving'?'Чат подключён · '+(channel.statusMessage||'получение сообщений'):channel.status==='resolving'?'Определяем канал GoodGame…':channel.status==='authenticating'?'Проверяем OAuth GoodGame…':channel.status==='connecting'?'Подключение…':channel.status==='reconnecting'?'Переподключение…':channel.status==='connected'?'Подключение запущено':channel.reason||'Ссылка добавлена · подключение не запущено';
  info.append(title,url,status);
  if(channel.platform==='twitch'){
   const credential=credentials.find(item=>item.connectionId===channel.id);
   const credentialStatus=document.createElement('small');credentialStatus.textContent=credential?.hasToken?'OAuth сохранён · канал готов к подключению':'Нужен OAuth-токен Twitch с chat:read и chat:edit';info.append(credentialStatus);
  }else if(channel.platform==='goodgame'){
   const credential=credentials.find(item=>item.connectionId===channel.id);
   const credentialStatus=document.createElement('small');credentialStatus.textContent=credential?.hasToken?'GoodGame OAuth-токен сохранён · проверка авторизации при подключении':'Гостевой режим · только чтение. Для отправки нужен OAuth-токен';info.append(credentialStatus);
  }else{
   const credentialStatus=document.createElement('small');credentialStatus.textContent='Независимая авторизация этой платформы ещё в разработке';info.append(credentialStatus);
  }
  const actions=document.createElement('div');actions.className='linked-channel-actions';
  if(channel.connectable){
   const connect=document.createElement('button');connect.className='btn';connect.type='button';connect.textContent=['connected','receiving','connecting','authenticating','joining','reconnecting'].includes(channel.status)?'Отключить':'Подключить';connect.dataset.channelAction=channel.id;connect.dataset.connected=['connected','receiving','connecting','authenticating','joining','reconnecting'].includes(channel.status)?'true':'false';actions.append(connect);
  }
  const up=document.createElement('button');up.className='btn secondary';up.type='button';up.textContent='↑';up.title='Переместить выше';up.setAttribute('aria-label','Переместить канал выше');up.dataset.moveChannel=channel.id;up.dataset.direction='up';
  const down=document.createElement('button');down.className='btn secondary';down.type='button';down.textContent='↓';down.title='Переместить ниже';down.setAttribute('aria-label','Переместить канал ниже');down.dataset.moveChannel=channel.id;down.dataset.direction='down';
  actions.append(up,down);
  if(channel.platform==='twitch'||channel.platform==='goodgame'){
   const token=document.createElement('input');token.type='password';token.autocomplete='off';token.placeholder=channel.platform==='twitch'?'Twitch OAuth: oauth:…':'GoodGame OAuth access token';token.setAttribute('aria-label',(channel.platform==='twitch'?'OAuth-токен Twitch для ':'OAuth-токен GoodGame для ')+channel.handle);token.dataset.channelCredentialInput=channel.id;token.className='channel-credential-input';
   const save=document.createElement('button');save.className='btn secondary';save.type='button';save.textContent='Проверить и сохранить OAuth';save.dataset.channelCredentialSave=channel.id;
   actions.append(token,save);
   if(credentials.some(item=>item.connectionId===channel.id&&item.hasToken)){const clear=document.createElement('button');clear.className='btn danger';clear.type='button';clear.textContent='Удалить OAuth';clear.dataset.channelCredentialRemove=channel.id;actions.append(clear);}
  }
  const remove=document.createElement('button');remove.className='btn danger';remove.type='button';remove.textContent='Удалить';remove.dataset.removeChannel=channel.id;
  actions.append(remove);row.append(info,actions);return row;
 }));
}
function renderPlatformSendTargets(){
 const select=$('multiChatTarget'),send=$('multiChatSend'),status=$('multiChatSendStatus');
 if(!select||!send||!status)return;
 const previous=select.value;
 const targets=(platformState?.connections||[]).filter(item=>item.status==='connected'&&item.capabilities?.chatWrite===true);
 const options=[new Option(targets.length?'Выбери канал для отправки':'Нет активных каналов для отправки',''),...targets.map(item=>new Option((({twitch:'Twitch',kick:'Kick',youtube:'YouTube',goodgame:'GoodGame',vk:'VK Видео Live'})[item.platform]||item.platform)+' · '+(item.channel||item.id),item.id))];
 select.replaceChildren(...options);
 if(targets.some(item=>item.id===previous))select.value=previous;
 else select.value='';
 send.disabled=platformBusy||!targets.length||!select.value||!$('multiChatOutgoing').value.trim();
 status.textContent=!targets.length?'Нет активных подключений с поддержкой отправки.':select.value?'Доступно подключений для отправки: '+targets.length+'. Ответ будет отправлен только в выбранный канал.':'Выбери конкретный канал. При отключении выбранного канала отправка остановится до нового выбора.';
}
function applyPlatformState(state){
 if(!state)return;platformState=state;renderLinkedChannels(state.channels||[],state.channelCredentials||[]);renderMultiChatStatus();renderDashboardPlatforms();renderPlatformSendTargets();
 const tw=state.twitch||{},kick=state.kick||{},vk=state.vk||{},vkBot=vk.botAccount||{},youtube=state.youtube||{},goodgame=state.goodgame||{};
 const connectedPlatforms=[
  !!tw.hasToken,
  !!kick.hasToken,
  !!vk.hasToken||!!vkBot.hasToken,
  !!youtube.hasToken,
  goodgame.status==='receiving'||(state.channels||[]).some(channel=>channel.platform==='goodgame'&&channel.status==='connected')
 ].filter(Boolean).length;
 const connectionCount=$('platformConnectionCount'),connectionSummary=$('platformConnectionSummary');
 if(connectionCount)connectionCount.textContent=connectedPlatforms+' из 5 платформ подключено';
 if(connectionSummary){
  const active=[tw.hasToken?'Twitch':null,kick.hasToken?'Kick':null,(vk.hasToken||vkBot.hasToken)?'VK Play Live':null,youtube.hasToken?'YouTube':null,(goodgame.status==='receiving'||(state.channels||[]).some(channel=>channel.platform==='goodgame'&&channel.status==='connected'))?'GoodGame':null].filter(Boolean);
  connectionSummary.textContent=active.length?'Активные авторизации и источники чата: '+active.join(', '):'Пока нет активных авторизаций или источников чата.';
 }
 renderEventSubStatus(state.eventSubStatus||'stopped',state.eventSubUsername||$('eventSubAccountSelect')?.value||'');
 $('twitchAccountStatus').textContent=tw.hasToken?'Сохранённый аккаунт: '+tw.username:'Нет сохранённого токена';
 $('twitchAccountStatus').classList.toggle('connected',!!tw.hasToken);
 $('kickAccountStatus').textContent=kick.hasToken?'✓ Токен сохранён · '+kick.username+' · ID '+kick.targetId:'Аккаунт не подключён';$('kickAccountStatus').classList.toggle('connected',!!kick.hasToken);
 $('vkAccountStatus').textContent=vk.hasToken?'✓ API-токен владельца проверен · '+vk.channel:'Токен владельца канала не сохранён';$('vkAccountStatus').classList.toggle('connected',!!vk.hasToken);
 $('vkBotAccountStatus').textContent=vkBot.hasToken?'✓ API-токен аккаунта-бота проверен · '+vkBot.channel:'Токен аккаунта-бота не сохранён';$('vkBotAccountStatus').classList.toggle('connected',!!vkBot.hasToken);
 $('goodgameStatus').classList.toggle('connected',goodgame.status==='receiving');
 $('goodgameStatus').textContent=({connecting:'Отдельный чат: подключение к серверу GoodGame…',joining:'Отдельный чат: вход в публичный чат…',receiving:'Отдельный чат активен (только чтение). Каналы из списка ниже подключаются независимо.',reconnecting:'Отдельный чат: восстановление соединения…',error:'Ошибка отдельного подключения: '+(goodgame.lastError||'проверь журнал'),stopped:'Отдельный ручной чат не запущен. Это не влияет на подключения GoodGame в списке каналов ниже.'})[goodgame.status]||'Отдельный ручной чат не запущен. Смотри состояние каждого канала в списке ниже.';
 $('goodgameStop').disabled=platformBusy||!goodgame.status||goodgame.status==='stopped';
 $('goodgameStart').disabled=platformBusy||['connecting','joining','receiving','reconnecting'].includes(goodgame.status);
 $('youtubeAccountStatus').textContent=youtube.hasToken?'✓ Аккаунт авторизован: '+youtube.username+' · '+youtube.channelId:(youtube.authStatus==='pending'?'Ожидаем вход Google…':youtube.authStatus==='error'?(youtube.authMessage||'Ошибка авторизации YouTube'): 'Аккаунт не подключён');$('youtubeAccountStatus').classList.toggle('connected',!!youtube.hasToken);
 $('youtubeChatStatus').classList.toggle('connected',youtube.chatStatus==='receiving');
 $('youtubeChatStatus').textContent=({waiting:'Подключение к YouTube Live Chat…',receiving:'Получение сообщений YouTube Live Chat активно.',error:'Ошибка API. Повторная попытка через 10 секунд.',stopped:'Чат остановлен.'})[youtube.chatStatus]||'Чат остановлен.';
 if(vk.channel&&!$('vkChannel').value)$('vkChannel').value=vk.channel;
 $('kickListener').classList.toggle('connected',kick.listenerStatus==='receiving');
 $('kickListener').textContent=({waiting:'Локальный порт открыт. Ожидаются подписанные события.',receiving:'Получено подлинное событие чата.',stopped:'Приём остановлен.'})[kick.listenerStatus]||'Приём остановлен.';
 $('setupPrompt').hidden=!!tw.hasToken;
 $('tokenHint').textContent=tw.hasToken?'OAuth-токен сохранён в защищённом хранилище Windows.':'Токен не добавлен. Вставь значение oauth:…';
 $('savedTokenStatus').textContent=tw.hasToken?'Токен сохранён; срок действия ещё не проверен.':'Токен не сохранён.';
 for(const id of ['twitchLogout','twitchLogoutSettings'])$(id).disabled=platformBusy||!tw.hasToken;
 $('kickConnect').disabled=platformBusy||['waiting','receiving'].includes(kick.listenerStatus);
 $('vkConnect').disabled=platformBusy;
 $('vkBotConnect').disabled=platformBusy;
 $('vkBotLogout').disabled=platformBusy||!vkBot.hasToken;
 $('youtubeConnect').disabled=platformBusy||youtube.hasToken||youtube.authStatus==='pending';
 $('youtubeLogout').disabled=platformBusy||!youtube.hasToken;
 $('youtubeChatStart').disabled=platformBusy||!youtube.hasToken||['waiting','receiving'].includes(youtube.chatStatus);
 $('youtubeChatStop').disabled=platformBusy||!['waiting','receiving','error'].includes(youtube.chatStatus);
 $('youtubeChatSend').disabled=platformBusy||!youtube.hasToken||!youtube.liveChatId;
 $('kickLogout').disabled=platformBusy||!kick.hasToken;
 $('vkLogout').disabled=platformBusy||!vk.hasToken;
 $('kickStart').disabled=platformBusy||!kick.hasToken||['waiting','receiving'].includes(kick.listenerStatus);
 $('kickStop').disabled=platformBusy||!['waiting','receiving'].includes(kick.listenerStatus);
 $('kickSubscribe').disabled=platformBusy||!['waiting','receiving'].includes(kick.listenerStatus);
 $('kickSend').disabled=platformBusy||!kick.hasToken;
}
async function platformAction(fn,onSuccess){
 if(platformBusy)return;platformBusy=true;applyPlatformState(platformState);
 try{const result=await fn();if(result?.ok)onSuccess?.();if(result?.message)toast(result.message);}
 catch{toast('Не удалось выполнить операцию платформы.');}
 finally{platformBusy=false;applyPlatformState(platformState);}
}
function renderMultiChatChannels(){
 const select=$('multiChatChannelFilter');if(!select)return;
 const previous=select.value,channels=new Map();
 for(const entry of multiEntries)if(entry.channel){const key=entry.platform+'|'+entry.channel;channels.set(key,({twitch:'Twitch',kick:'Kick',youtube:'YouTube',goodgame:'GoodGame'})[entry.platform]+' · '+entry.channel);}
 select.replaceChildren(new Option('Все каналы','all'),...Array.from(channels,([value,label])=>new Option(label,value)));
 select.value=channels.has(previous)?previous:'all';
}
function addPlatformChat(entry){
 if(!entry||!Number.isSafeInteger(entry.id)||entry.id<=multiCursor||multiEntries.some(x=>x.id===entry.id)||!['twitch','kick','youtube','goodgame'].includes(entry.platform))return;
 multiEntries.push(entry);multiEntries.sort((a,b)=>a.id-b.id);multiEntries=multiEntries.slice(-300);renderMultiChatChannels();renderPlatformChat();
}
const multiChatEmotes=new Map();let multiChatEmotesLoaded=false;let multiChatEmotesLoading=null;let multiChatEmoteImageErrors=0;
async function loadMultiChatEmotes(){
 if(multiChatEmotesLoaded)return;
 if(multiChatEmotesLoading)return multiChatEmotesLoading;
 multiChatEmotesLoading=(async()=>{
  const sources=[
   {name:'GoodGame',url:'https://goodgame.ru/api/4/smiles',goodgame:true},
   {name:'7TV',url:'https://7tv.io/v3/emote-sets/global',cdn:id=>'https://cdn.7tv.app/emote/'+encodeURIComponent(id)+'/2x.webp'},
   {name:'BetterTTV',url:'https://api.betterttv.net/3/cached/emotes/global',cdn:id=>'https://cdn.betterttv.net/emote/'+encodeURIComponent(id)+'/2x'}
  ];
  let goodgameOk=false;const summaries=[];
  for(let attempt=1;attempt<=3&&!goodgameOk;attempt++){
   const results=await Promise.all(sources.map(async source=>{
    try{
     const response=await fetch(source.url,{headers:{Accept:'application/json'},cache:'no-store'});
     if(!response.ok)throw new Error(source.name+' HTTP '+response.status);
     const data=await response.json();
     const list=Array.isArray(data)?data:Array.isArray(data?.smiles)?data.smiles:Array.isArray(data?.data)?data.data:Array.isArray(data?.emotes)?data.emotes:[];
     let count=0;
     for(const emote of list){
      const rawName=String(emote?.key||emote?.name||emote?.code||'').trim(),name=rawName.replace(/^:+|:+$/g,'');
      const id=String(emote?.id||'').trim();
      let url='';
      if(source.goodgame){
       const imageValue=emote?.animated&&emote?.images?.gif?emote.images.gif:(emote?.img||emote?.image||emote?.url||emote?.images?.small||emote?.images?.gif||'');
       if(typeof imageValue==='string'&&imageValue.trim()){
        try{
         const imageUrl=new URL(imageValue.trim().replace(/^\/+/,'') , 'https://static.goodgame.ru/');
         if(imageUrl.protocol==='https:'&&['static.goodgame.ru','goodgame.ru','www.goodgame.ru'].includes(imageUrl.hostname))url=imageUrl.href;
        }catch{}
       }
      }else if(id)url=source.cdn(id);
      if(name&&url&&!multiChatEmotes.has(name)){multiChatEmotes.set(name,url);count++;}
     }
     if(source.goodgame)goodgameOk=count>0;
     return source.name+': '+count+(source.goodgame&&count===0?' · каталог пуст или формат не распознан':' · загружено');
    }catch(error){console.warn('[MultiChat emotes]',source.name,error);return source.name+': ошибка загрузки';}
   }));
   summaries.push('попытка '+attempt+' — '+results.join(' · '));
   if(!goodgameOk&&attempt<3)await new Promise(resolve=>setTimeout(resolve,1500));
  }
  multiChatEmotesLoaded=goodgameOk;
  console.info('[MultiChat emotes]',summaries.join(' | '),'· всего в каталоге:',multiChatEmotes.size);
  if(!goodgameOk)console.warn('[MultiChat emotes] GoodGame каталог не загрузился после 3 попыток; повторная попытка будет при следующем открытии мультичата.');
  renderPlatformChat();
 })();
 try{await multiChatEmotesLoading;}finally{multiChatEmotesLoading=null;}
}
function renderMultiChatMessage(value,twitchEmotes=[]){
 const fragment=document.createDocumentFragment(),text=String(value||'');
 const native=Array.isArray(twitchEmotes)?twitchEmotes.filter(item=>/^\d{1,20}$/.test(String(item?.id||''))&&Number.isInteger(item.start)&&Number.isInteger(item.end)&&item.start>=0&&item.end>=item.start&&item.end<text.length).sort((a,b)=>a.start-b.start):[];
 let cursor=0;
 for(const emote of native){
  if(emote.start<cursor)continue;
  if(emote.start>cursor)fragment.append(document.createTextNode(text.slice(cursor,emote.start)));
  const image=document.createElement('img'),name=text.slice(emote.start,emote.end+1);
  image.className='multi-chat-emote twitch-native-emote';image.src='https://static-cdn.jtvnw.net/emoticons/v2/'+encodeURIComponent(emote.id)+'/default/dark/2.0';image.alt=name;image.title=name;image.loading='lazy';image.decoding='async';image.referrerPolicy='no-referrer';
  image.addEventListener('error',()=>{image.replaceWith(document.createTextNode(name));},{once:true});
  fragment.append(image);cursor=emote.end+1;
 }
 if(cursor<text.length)fragment.append(document.createTextNode(text.slice(cursor)));
 if(native.length)return fragment;
 const pattern=/(^|[^A-Za-z0-9_-])(:?([A-Za-z0-9_-]{2,30}):?)(?=$|[^A-Za-z0-9_-])/g;cursor=0;let match;
 while((match=pattern.exec(text))){
  const tokenStart=match.index+match[1].length,tokenEnd=tokenStart+match[2].length,name=match[3],url=multiChatEmotes.get(name)||multiChatEmotes.get(name.toLowerCase());
  if(!url)continue;
  if(tokenStart>cursor)fragment.append(document.createTextNode(text.slice(cursor,tokenStart)));
  const image=document.createElement('img'),fallback=match[2];
  image.className='multi-chat-emote';image.src=url;image.alt=name;image.title=name;image.loading='lazy';image.decoding='async';image.referrerPolicy='no-referrer';
  image.addEventListener('error',()=>{multiChatEmoteImageErrors++;console.warn('[MultiChat emotes] Не загрузилось изображение:',name,url,'· ошибок:',multiChatEmoteImageErrors);image.replaceWith(document.createTextNode(fallback));},{once:true});
  fragment.append(image);cursor=tokenEnd;
 }
 if(cursor<text.length)fragment.append(document.createTextNode(text.slice(cursor)));return fragment;
}
function renderTwitchBadges(badges=[]){
 const labels={broadcaster:['👑','Владелец канала'],moderator:['🛡','Модератор'],vip:['💎','VIP'],subscriber:['⭐','Подписчик'],founder:['🏅','Основатель'],staff:['🛠','Сотрудник Twitch'],admin:['🔧','Администратор Twitch'],global_mod:['🛡','Глобальный модератор'],partner:['✔','Партнёр Twitch'],bits:['💠','Bits'],artist:['🎨','Художник']};
 const wrap=document.createElement('span');wrap.className='multi-chat-badges';
 for(const badge of Array.isArray(badges)?badges:[]){
  const info=labels[badge?.name];if(!info)continue;
  const item=document.createElement('span');item.className='multi-chat-badge twitch-badge twitch-badge-'+badge.name;item.textContent=info[0];item.title=info[1]+(badge.version&&badge.version!=='1'?' · '+badge.version:'');item.setAttribute('aria-label',item.title);wrap.append(item);
 }
 return wrap;
}
function multiChatPlatformLabel(platform){return ({twitch:{icon:'T',label:'Twitch'},kick:{icon:'K',label:'Kick'},youtube:{icon:'▶',label:'YouTube'},goodgame:{icon:'G',label:'GoodGame'}})[platform]||{icon:'•',label:platform};}
function selectVisibleChat(){
 return window.cgamerChatView.select(multiEntries,{platform:$('platformFilter').value,channel:$('multiChatChannelFilter').value,author:$('multiChatAuthor').value,query:$('multiChatQuery').value,sort:$('multiChatSort').value});
}
function renderPlatformChat(){
 if(!$('page-multichat')?.classList.contains('active')||document.hidden)return;
 const feed=$('multiChatFeed');
 const rows=selectVisibleChat();
 const filtered=rows;
 const uniqueAuthors=new Set(multiEntries.map(entry=>String(entry.username||'').toLocaleLowerCase('ru-RU')).filter(Boolean)).size;
 $('multiChatTotal').textContent=multiEntries.length.toLocaleString('ru-RU');
 $('multiChatAuthors').textContent=uniqueAuthors.toLocaleString('ru-RU');
 $('multiChatVisible').textContent=filtered.length.toLocaleString('ru-RU');
 const last=multiEntries[multiEntries.length-1];
 $('multiChatLast').textContent=last?(new Date(last.time).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})):'—';
 feed.replaceChildren(...rows.map(entry=>{
  const row=document.createElement('article');row.className='multi-chat-row';row.dataset.messageId=String(entry.id);
  const head=document.createElement('div');head.className='multi-chat-head';
  const platform=document.createElement('span');platform.className='platform-tag '+entry.platform;const platformInfo=multiChatPlatformLabel(entry.platform),platformIcon=document.createElement('span');platformIcon.className='platform-tag-icon';platformIcon.textContent=platformInfo.icon;platformIcon.setAttribute('aria-hidden','true');const platformName=document.createElement('span');platformName.textContent=platformInfo.label;platform.append(platformIcon,platformName);platform.setAttribute('aria-label',platformInfo.label);
  const author=document.createElement('b');author.className='multi-chat-author-name';author.textContent=String(entry.username||'Неизвестный автор');
  const badges=entry.platform==='twitch'?renderTwitchBadges(entry.twitchBadges):document.createDocumentFragment();
  const time=document.createElement('time');const parsed=Date.parse(entry.time);time.textContent=Number.isFinite(parsed)?new Date(parsed).toLocaleTimeString('ru-RU'):'—';
  const copy=document.createElement('button');copy.type='button';copy.className='multi-chat-copy';copy.textContent='Копировать';copy.setAttribute('aria-label','Копировать сообщение');
  copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(String(entry.text||''));toast('Сообщение скопировано.');}catch{toast('Не удалось скопировать сообщение.');}});
  head.append(platform,author,badges,time,copy);
  const text=document.createElement('p');text.className='multi-chat-message';text.append(renderMultiChatMessage(entry.text,entry.platform==='twitch'?entry.twitchEmotes:[]));
  row.append(head,text);return row;
 }));
 if(!rows.length){const empty=document.createElement('div');empty.className='empty';empty.textContent=multiEntries.length?'Нет сообщений по выбранным фильтрам. Сбрось фильтры или измени запрос.':'Нет сообщений. Запусти подключённый чат — новые сообщения появятся здесь.';feed.append(empty);}
}
function renderMultiChatStatus(){const s=platformState||{},tw=s.twitch||{},yt=s.youtube||{},gg=s.goodgame||{},kick=s.kick||{};const twitch=currentStatus?.twitchConnected?'подключён':tw.hasToken?'аккаунт сохранён':'не подключён';const youtube=yt.chatStatus&&yt.chatStatus!=='stopped'?yt.chatStatus:yt.hasToken?'аккаунт сохранён':'не подключён';const linkedGoodGame=(s.channels||[]).filter(item=>item.platform==='goodgame');const activeGoodGame=linkedGoodGame.some(item=>item.connected===true||item.status==='connected'||item.status==='receiving');const goodgame=activeGoodGame?'подключён'+(linkedGoodGame.length>1?' ('+linkedGoodGame.filter(item=>item.connected===true||item.status==='connected'||item.status==='receiving').length+' канала)':''):gg.status&&gg.status!=='stopped'?gg.status:'не подключён';const kickStatus=kick.listenerStatus&&kick.listenerStatus!=='stopped'?kick.listenerStatus:kick.hasToken?'аккаунт сохранён':'не подключён';$('multiChatStatus').textContent='Состояние: Twitch — '+twitch+' · YouTube — '+youtube+' · GoodGame — '+goodgame+' · Kick — '+kickStatus+'. Управление: раздел «Платформы».';}
$('platformFilter').onchange=renderPlatformChat;$('multiChatChannelFilter').onchange=renderPlatformChat;$('multiChatAuthor').oninput=renderPlatformChat;$('multiChatQuery').oninput=renderPlatformChat;$('multiChatSort').onchange=renderPlatformChat;
$('resetMultiChatFilters').onclick=()=>{$('platformFilter').value='all';$('multiChatChannelFilter').value='all';$('multiChatAuthor').value='';$('multiChatQuery').value='';$('multiChatSort').value='newest';renderPlatformChat();};
$('exportMultiChat').onclick=()=>{
 const rows=selectVisibleChat();
 const quote=value=>'"'+String(value??'').replace(/"/g,'""')+'"';
 const csv=['Платформа,Автор,Время,Сообщение',...rows.map(entry=>[entry.platform,entry.username,entry.time,entry.text].map(quote).join(','))].join('\r\n');
 const blob=new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),link=document.createElement('a');
 link.href=url;link.download='cgamer-multichat-'+new Date().toISOString().slice(0,10)+'.csv';document.body.append(link);link.click();link.remove();URL.revokeObjectURL(url);toast('Экспортировано сообщений: '+rows.length);
};
$('addChannel').onclick=()=>platformAction(()=>window.cgamer.channelAdd({url:$('channelUrl').value.trim()}),()=>{$('channelUrl').value='';});
$('linkedChannels').addEventListener('click',event=>{
 const saveCredential=event.target.closest('[data-channel-credential-save]');
 if(saveCredential){const id=saveCredential.dataset.channelCredentialSave;const input=[...$('linkedChannels').querySelectorAll('[data-channel-credential-input]')].find(item=>item.dataset.channelCredentialInput===id);const token=input?.value.trim()||'';if(!token){toast('Вставь токен авторизации.');return;}platformAction(()=>window.cgamer.channelCredentialSave({id,token}),()=>{if(input)input.value='';});return;}
 const removeCredential=event.target.closest('[data-channel-credential-remove]');
 if(removeCredential){platformAction(()=>window.cgamer.channelCredentialRemove(removeCredential.dataset.channelCredentialRemove));return;}
 const action=event.target.closest('[data-channel-action]');
 if(action){const id=action.dataset.channelAction;if(action.dataset.connected==='true'){platformAction(()=>window.cgamer.channelDisconnect(id));return;}
  const channel=(platformState.channels||[]).find(item=>item.id===id);if(!channel?.connectable){toast(channel?.reason||'Независимое подключение этой платформы пока не поддерживается.');return;}
  platformAction(()=>window.cgamer.channelConnect({id}));return;
 }
 const move=event.target.closest('[data-move-channel]');if(move){platformAction(()=>window.cgamer.channelReorder({id:move.dataset.moveChannel,direction:move.dataset.direction}));return;}
 const button=event.target.closest('[data-remove-channel]');if(!button)return;const id=button.dataset.removeChannel;platformAction(()=>window.cgamer.channelRemove(id));
});
$('clearMultiChat').onclick=()=>{multiCursor=Math.max(multiCursor,...multiEntries.map(x=>x.id));multiEntries=[];renderMultiChatChannels();renderPlatformChat();};
 $('multiChatOutgoing').oninput=renderPlatformSendTargets;
 $('multiChatTarget').onchange=renderPlatformSendTargets;
 $('multiChatSend').onclick=()=>platformAction(()=>window.cgamer.platformChatSend({connectionId:$('multiChatTarget').value,text:$('multiChatOutgoing').value.trim()}),()=>{$('multiChatOutgoing').value='';renderPlatformSendTargets();});

for(const id of ['twitchLogout','twitchLogoutSettings'])$(id).onclick=()=>platformAction(()=>window.cgamer.platformLogout('twitch'));
$('kickLogout').onclick=()=>platformAction(()=>window.cgamer.platformLogout('kick'),()=>{$('kickToken').value='';});
$('youtubeConnect').onclick=()=>platformAction(()=>window.cgamer.youtubeConnect({clientId:$('youtubeClientId').value.trim()}));
$('youtubeLogout').onclick=()=>platformAction(()=>window.cgamer.platformLogout('youtube'));
$('youtubeChatStart').onclick=()=>platformAction(()=>window.cgamer.youtubeChatStart());
$('youtubeChatStop').onclick=()=>platformAction(()=>window.cgamer.youtubeChatStop());
$('youtubeChatSend').onclick=()=>platformAction(()=>window.cgamer.youtubeChatSend($('youtubeOutgoing').value),()=>{$('youtubeOutgoing').value='';});
$('youtubeDocs').onclick=()=>platformAction(()=>window.cgamer.platformOpen('youtubeDocs'));
$('vkLogout').onclick=()=>platformAction(()=>window.cgamer.platformLogout('vk'),()=>{$('vkToken').value='';});
 $('vkBotConnect').onclick=()=>platformAction(()=>window.cgamer.platformConnect({platform:'vk-bot',token:$('vkBotToken').value.trim(),channel:$('vkBotChannel').value.trim()}),()=>{$('vkBotToken').value='';});
 $('vkBotLogout').onclick=()=>platformAction(()=>window.cgamer.platformLogout('vk-bot'),()=>{$('vkBotToken').value='';});
$('kickConnect').onclick=()=>platformAction(()=>window.cgamer.platformConnect({platform:'kick',token:$('kickToken').value.trim()}),()=>{$('kickToken').value='';});
$('vkConnect').onclick=()=>platformAction(()=>window.cgamer.platformConnect({platform:'vk',token:$('vkToken').value.trim(),channel:$('vkChannel').value.trim()}),()=>{$('vkToken').value='';});
for(const [id,platform] of [['kickDocs','kickDocs'],['vkDocs','vkDocs'],['kickOpen','kick'],['vkOpen','vk']])$(id).onclick=()=>platformAction(()=>window.cgamer.platformOpen(platform));
$('goodgameStart').onclick=()=>platformAction(()=>window.cgamer.goodgameChatStart({channelId:$('goodgameChannel').value.trim()}));
$('goodgameStop').onclick=()=>platformAction(()=>window.cgamer.goodgameChatStop());
$('goodgameOpen').onclick=()=>platformAction(()=>window.cgamer.platformOpen('goodgame'));
$('kickStart').onclick=()=>platformAction(()=>window.cgamer.kickStart());
$('kickStop').onclick=()=>platformAction(()=>window.cgamer.kickStop());
$('kickSubscribe').onclick=()=>platformAction(()=>window.cgamer.kickSubscribe());
$('kickSend').onclick=()=>platformAction(()=>window.cgamer.kickSend($('kickOutgoing').value),()=>{$('kickOutgoing').value='';});
window.cgamer.onPlatformState(applyPlatformState);
window.cgamer.onPlatformChat(addPlatformChat);
loadMultiChatEmotes();
window.cgamer.onPlatformChatClear(platform=>{multiEntries=multiEntries.filter(x=>x.platform!==platform);renderMultiChatChannels();renderPlatformChat();});
window.cgamer.onTwitchSignedOut(()=>{$('oauth').value='';$('clearTranslations').click();});


// Глобальный быстрый доступ: навигация и основные действия без поиска кнопок по разделам.
(()=>{
 const overlay=$('quickActions'),query=$('quickActionsQuery'),list=$('quickActionsList');
 if(!overlay||!query||!list)return;
 const entries=[
  {label:'Главная',hint:'Состояние стрима и подключённые платформы',keywords:'главная панель dashboard обзор',page:'overview',icon:'⌂'},
  {label:'Команды',hint:'Список и настройка команд',keywords:'команды чат',page:'commands',icon:'⌘'},
  {label:'Автоматизация',hint:'Таймеры, расписания и автодействия',keywords:'таймер расписание автоматизация',page:'automation',icon:'◷'},
  {label:'Переводчик',hint:'История и настройки перевода чата',keywords:'перевод переводчик язык',page:'translations',icon:'文'},
  {label:'Журнал',hint:'Технические сообщения и ошибки',keywords:'логи журнал ошибки',page:'logs',icon:'▤'},
  {label:'Центр уведомлений',hint:'Непрочитанные события, предупреждения и ошибки',keywords:'уведомления события eventsub follows bits ошибки',page:'events',icon:'✦'},
  {label:'Twitch / CGamer Bot',hint:'Подключение Twitch, события, управление ботом и перевод',keywords:'cgamer bot twitch oauth чат-бот аналитика',page:'bot',icon:'◉'},
  {label:'Интеграции',hint:'Подключение Twitch, YouTube и других платформ',keywords:'аккаунты twitch youtube kick goodgame vk платформы',page:'platforms',icon:'▦'},
  {label:'Мультичат',hint:'Сообщения из подключённых платформ',keywords:'чат сообщения мульти чат',page:'multichat',icon:'☷'},
  {label:'Настройки',hint:'Конфигурация, тема, безопасность и обновления',keywords:'параметры конфигурация тема oauth обновление',page:'settings',icon:'⚙'},
  {label:'Поиск настроек',hint:'Найти параметр во всех разделах · Ctrl+Shift+F',keywords:'найти поиск настройки параметры',page:'settings',targetId:'settingsSearch',icon:'⌕'},
  {label:'Запустить бота',hint:'Запустить процесс бота',keywords:'старт запуск start',action:'startBtn',icon:'▶'},
  {label:'Перезапустить бота',hint:'Перезапустить процесс бота',keywords:'рестарт перезапуск restart',action:'restartBtn',icon:'↻'},
  {label:'Остановить бота',hint:'Остановить процесс бота',keywords:'стоп остановка stop',action:'stopBtn',icon:'■'},
  {label:'Глобальная диагностика',hint:'Проверить состояние всех интеграций',keywords:'диагностика соединение twitch eventsub youtube kick goodgame vk проверить',action:'runDiagnostic',page:'platforms',icon:'✓'},
  {label:'Проверить обновления',hint:'Найти новую версию приложения',keywords:'обновить версия update releases',action:'checkUpdatesBtn',page:'settings',icon:'⇧'},
  {label:'Открыть папку данных',hint:'Настройки, профили и резервные копии',keywords:'папка файлы данные каталог',action:'openFolder',icon:'▣'},
  {label:'Создать резервную копию',hint:'Сохранить копию профилей зрителей',keywords:'backup бэкап резерв копия',action:'backupBtn',page:'settings',icon:'⬇'}
 ];
 // Добавляем все разделы панели, включая новые страницы без ручной записи.
 const indexedPages=new Set(entries.filter(item=>item.page&&!item.action).map(item=>item.page));
 document.querySelectorAll('.nav[data-page]').forEach(button=>{
  const page=button.dataset.page;
  if(!page||indexedPages.has(page)||!$('page-'+page))return;
  const label=button.querySelector('span')?.textContent.trim()||page;
  entries.push({label,hint:'Раздел приложения',keywords:page,page,icon:button.querySelector('i')?.textContent||'⌂'});
  indexedPages.add(page);
 });
 // Индексируем реальные поля настроек и фильтры, чтобы Ctrl+K искал не только страницы.
 const indexedIds=new Set(entries.map(item=>item.targetId).filter(Boolean));
 document.querySelectorAll('.page input[id],.page select[id],.page textarea[id]').forEach(control=>{
  if(indexedIds.has(control.id)||control.type==='hidden')return;
  const page=control.closest('.page');
  const pageName=page?.id.replace(/^page-/,'');
  const label=control.labels?.[0]?.textContent?.trim()
   
   ||control.getAttribute('aria-label')||control.placeholder||control.id;
  if(!label||!pageName)return;
  entries.push({label:label.replace(/\s+/g,' ').slice(0,90),hint:'Поле раздела «'+(page.querySelector('.page-intro h2')?.textContent||pageName)+'»',keywords:[control.id,control.placeholder,control.getAttribute('aria-label')].filter(Boolean).join(' '),page:pageName,targetId:control.id,icon:'⌕'});
 });
 function refreshCommandIndex(){
  for(let i=entries.length-1;i>=0;i--)if(entries[i].dynamic)entries.splice(i,1);
  document.querySelectorAll('#commandGrid .command-item,#customCommands .editor-row').forEach(card=>{
   const command=card.querySelector('code')?.textContent?.trim()||card.querySelector('[data-field=name]')?.value?.trim()||card.textContent.trim().slice(0,90);
   const target=card.querySelector('input:not([type=hidden]),select,textarea,button');
   if(!command||!target)return;
   entries.push({label:command,hint:'Настройка команды в разделе «Команды»',keywords:card.textContent+' '+command,page:'commands',targetElement:target,dynamic:true,icon:'⌘'});
  });
 }
 const commandObserver=new MutationObserver(refreshCommandIndex);
 for(const id of ['commandGrid','customCommands']){const node=$(id);if(node)commandObserver.observe(node,{childList:true,subtree:true,characterData:true});}
 refreshCommandIndex();
 let filtered=[],active=0,returnFocus=null;
 function selectQuickAction(index,scroll=false){
  if(index<0||index>=Math.min(filtered.length,60))return;
  active=index;
  list.querySelectorAll('[data-index]').forEach((button,i)=>{
   const selected=i===active;button.classList.toggle('active',selected);button.setAttribute('aria-selected',String(selected));
   if(selected&&scroll)button.scrollIntoView?.({block:'nearest'});
  });
 }
 function close(){overlay.hidden=true;document.removeEventListener('keydown',onKeys);if(returnFocus?.isConnected)returnFocus.focus();}
 function choose(index=active){
  const item=filtered[index];if(!item)return;
  close();
  if(item.page)showPage(item.page);
  if(item.targetId||item.targetElement){const target=item.targetElement||$(item.targetId);if(target){target.scrollIntoView({behavior:'smooth',block:'center'});target.focus({preventScroll:true});}return;}
  if(item.action){const button=$(item.action);if(button)button.click();}
 }
 function render(){
  const term=query.value.trim().toLocaleLowerCase('ru');
  filtered=window.cgamerNavigationSearch.search(entries,term);
  if(!term){
   const recent=window.cgamerRecentPages?.()||[];
   const priority=item=>item.page&&!item.action&&!item.targetId&&!item.targetElement&&recent.includes(item.page)?recent.indexOf(item.page):recent.length;
   filtered.sort((a,b)=>priority(a)-priority(b));
  }
  filtered=filtered.slice(0,60);
  active=Math.min(active,Math.max(0,filtered.length-1));
  list.replaceChildren();
  if(!filtered.length){const empty=document.createElement('div');empty.className='quick-actions-empty';empty.textContent='Ничего не найдено. Попробуй другой запрос.';list.append(empty);return;}
  filtered.forEach((item,index)=>{
   const button=document.createElement('button');button.type='button';button.className='quick-action'+(index===active?' active':'');button.setAttribute('role','option');button.setAttribute('aria-selected',String(index===active));button.dataset.index=String(index);
   const icon=document.createElement('span');icon.className='quick-action-icon';icon.textContent=item.icon;
   const copy=document.createElement('span');copy.className='quick-action-copy';const title=document.createElement('b');title.textContent=item.label;const hint=document.createElement('small');hint.textContent=item.hint;copy.append(title,hint);
   const arrow=document.createElement('span');arrow.className='quick-action-arrow';arrow.textContent=item.page?'↵':'↗';button.append(icon,copy,arrow);list.append(button);
  });
 }
 function open(){
  if(!overlay.hidden)return;
  returnFocus=document.activeElement;overlay.hidden=false;query.value='';active=0;render();query.focus();document.addEventListener('keydown',onKeys);
 }
 function onKeys(event){
  if(event.key==='Escape'){event.preventDefault();close();}
  else if(event.key==='ArrowDown'&&filtered.length){event.preventDefault();selectQuickAction((active+1)%filtered.length,true);}
  else if(event.key==='ArrowUp'&&filtered.length){event.preventDefault();selectQuickAction((active-1+filtered.length)%filtered.length,true);}
  else if(event.key==='Enter'){event.preventDefault();choose();}
 }
 $('openQuickActions').addEventListener('click',open);
 $('closeQuickActions').addEventListener('click',close);
 overlay.addEventListener('click',event=>{if(event.target===overlay)close();});
 query.addEventListener('input',()=>{active=0;render();});
 list.addEventListener('click',event=>{const button=event.target.closest('[data-index]');if(button)choose(Number(button.dataset.index));});
 list.addEventListener('mousemove',event=>{const button=event.target.closest('[data-index]');if(!button)return;const index=Number(button.dataset.index);if(index!==active)selectQuickAction(index);});
 document.addEventListener('keydown',event=>{
  if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();open();}
 });
})();
