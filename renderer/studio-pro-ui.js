'use strict';
(()=>{
 const panel=document.getElementById('studioProPanel');if(!panel||!window.cgamer?.studioPro)return;
 panel.innerHTML=`
 <div class="setting-title"><div><b>Управление эфиром</b><p>Проверка, OBS, события и инструменты зрителей.</p></div><button class="btn secondary" data-op="compact">Компактная панель</button></div>
 <p id="proStatus" role="status" class="studio-message"></p>
 <div class="studio-links"><button class="btn primary" data-scenario="start">Начать сеанс</button><button class="btn secondary" data-scenario="break">Перерыв</button><button class="btn secondary" data-scenario="mark">Отметить момент</button><button class="btn secondary" data-scenario="end">Завершить отчёт</button></div>
 <details class="studio-details" open><summary>Проверка перед эфиром</summary><div id="proChecks" class="studio-cards"></div><button class="btn secondary" id="proRefresh">Проверить снова</button></details>
 <details class="studio-details"><summary>Редактор сцен OBS</summary>
 <p>В OBS включи Инструменты → Настройки сервера WebSocket. Подключение выполняется к этому компьютеру.</p>
 <div class="studio-controls"><label>Порт<input id="proPort" type="number" min="1" max="65535" value="4455"></label><label>Пароль<input id="proPassword" type="password" autocomplete="off"></label></div>
 <div class="studio-links"><button class="btn primary" id="proObsConnect">Подключить OBS</button><button class="btn secondary" data-op="obs-disconnect">Отключить</button><button class="btn secondary" id="proObsRefresh">Обновить сцены</button></div>
 <div class="studio-controls"><label>Сцена<select id="proScenes"></select></label><button class="btn secondary" id="proSceneSwitch">Переключить</button><button class="btn secondary" id="proSceneItems">Источники сцены</button></div>
 <div id="proItems" class="studio-report-list"></div>
 <div class="studio-controls"><label>Аудиоисточник<select id="proInputs"></select></label><button class="btn secondary" id="proMute">Выключить звук</button><button class="btn secondary" id="proUnmute">Включить звук</button></div></details>
 <details class="studio-details"><summary>Горячие клавиши и календарь</summary>
 <p>Клавиши работают глобально, пока открыт менеджер. Конфликты с другими программами будут показаны при сохранении.</p>
 <div class="studio-controls" id="proKeys"></div>
 <div class="studio-controls"><label>Название эфира<input id="proScheduleName" maxlength="80" placeholder="Вечерний эфир"></label><label>Дата и время<input id="proScheduleAt" type="datetime-local"></label><button class="btn secondary" id="proAddSchedule">Добавить напоминание</button></div><div id="proSchedules"></div></details>
 <details class="studio-details"><summary>Таймлайн, клипы и отчёты</summary>
 <div class="studio-controls"><label>Зритель<input id="proDonor" maxlength="25" placeholder="Ник"></label><label>Детали доната<input id="proDonation" maxlength="120" placeholder="100 ₽ · спасибо"></label><button class="btn secondary" id="proAddDonation">Добавить донат</button></div>
 <details><summary>Приём донатов из локального сервиса</summary><p>Отправляй POST с JSON {"id":"уникальный ID","username":"viewer","amount":100,"currency":"RUB"} и заголовком Authorization: Bearer КЛЮЧ.</p>
 <button class="btn secondary" id="proDonationSetup">Получить адрес и ключ</button>
 <label class="studio-url">Адрес<input id="proDonationUrl" readonly></label><label class="studio-url">Ключ<input id="proDonationKey" type="password" readonly></label></details>
 <label class="check"><input id="proAutoClips" type="checkbox"> Автоклипы по событиям</label>
 <div id="proClipEvents" class="studio-links"></div>
 <p>Нужен подключённый аккаунт владельца с разрешением clips:edit. Между автоклипами не менее 5 минут.</p>
 <button class="btn secondary" id="proClip">Создать клип сейчас</button>
 <h3>Последние события</h3><div id="proTimeline" class="studio-report-list"></div>
 <h3>Сравнение эфиров</h3><div id="proReports" class="studio-report-list"></div>
 <p>Автоотчёт создаётся при остановке трансляции, когда OBS подключён к менеджеру.</p>
 <label class="check"><input type="checkbox" id="proAutoReport"> Автоотчёт по состоянию OBS</label></details>
 <details class="studio-details"><summary>Оформление и алерты OBS</summary>
 <div class="studio-controls"><label>Тема<select id="proTheme"><option value="fishing">Рыбалка</option><option value="neon">Неон</option><option value="minimal">Минимализм</option><option value="space">Космос</option></select></label><label>Длительность алерта, сек<input id="proSeconds" type="number" min="2" max="30"></label></div>
 <label>Анимация<select id="proAnimation"><option value="slide">Появление</option><option value="fade">Затухание</option><option value="none">Без анимации</option></select></label>
 <div class="studio-controls" id="proTemplates"></div>
 <label class="check"><input type="checkbox" id="proAlerts"> Показывать алерты</label>
 <button class="btn secondary" id="proCreateTheme">Создать сцену выбранной темы в OBS</button>
 <div class="studio-cards" id="proCanvas"><article>Заголовок эфира</article><article>Алерт события</article><article>Топ рыбаков</article></div>
 <div class="studio-links"><button class="btn secondary" data-media="image">Выбрать картинку</button><button class="btn secondary" data-media="sound">Выбрать звук</button><button class="btn secondary" data-op="preview">Тест алерта</button><button class="btn secondary" id="proWidgetEditor">Расстановка виджетов</button></div>
 <label class="studio-url">Источник браузера OBS<input id="proUrl" readonly></label><button class="btn secondary" id="proCopy">Скопировать URL</button>
 <p>Добавь в OBS источник «Браузер» размером 1920 × 1080. Для звука включи управление аудио через OBS в свойствах источника.</p></details>
 <details class="studio-details"><summary>Сезоны, турниры и командные игры</summary>
 <p id="proSeason"></p><div class="studio-controls"><label>Длительность турнира, мин<input id="proMinutes" type="number" min="1" max="10080" value="60"></label>
 <label>Призы за 1, 2, 3 места<input id="proPrizes" value="100, 50, 25"></label></div>
 <div class="studio-links"><button class="btn primary" data-op="tournament-start">Запустить турнир</button><button class="btn secondary" data-op="tournament-end">Завершить турнир</button></div>
 <div class="studio-controls"><label>Цель командной игры, уловов<input id="proGoal" type="number" value="20"></label><label>Награда участнику, монет<input id="proReward" type="number" value="10"></label><button class="btn secondary" data-op="team-start">Начать задание</button></div>
 <p>В чате: !сезон, !команда, !коллекция, !витрина, !обмен номер. За уловы начисляются монеты рыбалки.</p>
 <label class="studio-url">Товары, по одному в строке в формате название | цена | title или reward<textarea id="proShop" rows="4"></textarea></label><button class="btn secondary" id="proShopSave">Сохранить витрину</button>
 <div id="proGameStatus" class="studio-report-list"></div></details>
 <div class="studio-links"><button class="btn primary" id="proSave">Сохранить настройки управления</button></div>`;
 const $=id=>document.getElementById(id),status=t=>$('proStatus').textContent=t||'';
 const api=async(action,extra={})=>{
  const r=await window.cgamer.studioPro({action,...extra});
  if(!r?.ok)throw Error(r?.message||'Операция не выполнена.');
  return r;
 };
 const run=fn=>async()=>{try{await fn();}catch(e){status(e.message);}};
 const option=(select,value,label)=>{const o=document.createElement('option');o.value=value;o.textContent=label;select.append(o);};
 const labels={'twitch.follow':'Фоллов','twitch.subscription':'Подписка','twitch.resubscription':'Продление','twitch.subscription.gift':'Подарок','twitch.subscription.gift-bomb':'Подарки','twitch.cheer':'Bits','twitch.raid':'Рейд','fishing.catch':'Улов','donation':'Донат','clip.created':'Клип','fault':'Сбой'};
 const clipTypes=['twitch.subscription','twitch.cheer','twitch.raid','fishing.catch'];
 const actions={start:'Начать',break:'Перерыв',end:'Завершить',mark:'Отметить'};
 const keys=['CommandOrControl+Shift+F8','CommandOrControl+Shift+F9','CommandOrControl+Shift+F10','CommandOrControl+Shift+F11'];
 let config={},schedules=[],obs=null,overlay='',loaded=false;
 for(const [action,label] of Object.entries(actions)){
  const l=document.createElement('label');l.textContent=label;const s=document.createElement('select');s.dataset.key=action;
  option(s,'','Без клавиши');for(const k of keys)option(s,k,k.replace('CommandOrControl','Ctrl'));l.append(s);$('proKeys').append(l);
 }
 for(const type of clipTypes){
  const l=document.createElement('label');l.className='check';const c=document.createElement('input');c.type='checkbox';c.dataset.clip=type;l.append(c,document.createTextNode(labels[type]));$('proClipEvents').append(l);
 }
 for(const type of ['twitch.follow','twitch.subscription','twitch.cheer','twitch.raid','fishing.catch']){
  const l=document.createElement('label');l.textContent=(labels[type]||type)+' · {user}, {detail}, {count}';
  const i=document.createElement('input');i.maxLength=120;i.dataset.template=type;i.placeholder='Стандартный текст';l.append(i);$('proTemplates').append(l);
 }
 function renderSchedules(){
  const box=$('proSchedules');box.replaceChildren();
  for(const [i,r] of schedules.entries()){
   const row=document.createElement('div');row.className='studio-report-row';row.append(document.createTextNode(r.title+' · '+new Date(r.at).toLocaleString('ru-RU')+(r.reminded?' · напомнили':'')));
   const b=document.createElement('button');b.className='btn secondary';b.textContent='Удалить';b.onclick=()=>{schedules.splice(i,1);renderSchedules();};row.append(b);box.append(row);
  }
 }
 function renderUrl(){
  $('proUrl').value=overlay?overlay+'?theme='+encodeURIComponent($('proTheme').value)+'&widgets=1':'';
  $('proCanvas').dataset.theme=$('proTheme').value;
 }
 function renderObs(data){
  obs=data;$('proScenes').replaceChildren();$('proInputs').replaceChildren();
  for(const s of data.scenes||[])option($('proScenes'),s.sceneName,s.sceneName);
  $('proScenes').value=data.current||'';
  for(const i of data.inputs||[])option($('proInputs'),i.inputName,i.inputName);
 }
 function renderSnapshot(r,initial){
  overlay=r.overlay||'';$('proPort').value=initial?r.studio.config.obsPort:$('proPort').value;
  const c=r.studio.config;
  if(initial){
   config=c;schedules=c.schedules.map(x=>({...x}));$('proTheme').value=c.theme;$('proSeconds').value=c.alertSeconds;
   $('proAlerts').checked=c.alerts;$('proAutoClips').checked=c.autoClips;$('proAutoReport').checked=c.autoReport;$('proAnimation').value=c.animation||'slide';
   for(const x of panel.querySelectorAll('[data-template]'))x.value=c.alertTemplates?.[x.dataset.template]||'';
   for(const s of panel.querySelectorAll('[data-key]'))s.value=c.hotkeys[s.dataset.key]||'';
   for(const x of panel.querySelectorAll('[data-clip]'))x.checked=c.clipEvents.includes(x.dataset.clip);
   $('proShop').value=r.games.items.map(x=>x.name+' | '+x.price+' | '+(x.type||'title')).join('\n');renderSchedules();
  }
  const checks=$('proChecks');checks.replaceChildren();
  for(const x of r.checks){const a=document.createElement('article'),b=document.createElement('b'),p=document.createElement('p');b.textContent=(x.ok?'✓ ':'○ ')+x.name;p.textContent=x.ok?'Готово':x.hint;a.append(b,p);checks.append(a);}
  const timeline=$('proTimeline');timeline.replaceChildren();
  for(const e of [...r.studio.timeline].reverse().slice(0,40)){
   const row=document.createElement('div');row.className='studio-report-row';row.textContent=new Date(e.time).toLocaleString('ru-RU')+' · '+(labels[e.type]||e.type)+' '+(e.user?'@'+e.user+' ':'')+e.detail;timeline.append(row);
  }
  const reports=$('proReports');reports.replaceChildren();
  const max=Math.max(1,...r.studio.reports.map(x=>Object.values(x.counts||{}).reduce((a,b)=>a+b,0)));
  for(const [i,rep] of r.studio.reports.entries()){
   const total=Object.values(rep.counts||{}).reduce((a,b)=>a+b,0),row=document.createElement('div');row.className='studio-report-row';
   const label=document.createElement('span');label.textContent=new Date(rep.start).toLocaleString('ru-RU')+' · чат '+(rep.counts?.['chat.message']||0)+' · подписки '+(rep.counts?.['twitch.subscription']||0)+' · фоллов '+(rep.counts?.['twitch.follow']||0);
   const bar=document.createElement('progress');bar.max=max;bar.value=total;const b=document.createElement('button');b.className='btn secondary';b.textContent='HTML отчёт';b.onclick=run(async()=>{await api('report-export',{index:i});status('Отчёт сохранён.');});row.append(label,bar,b);reports.append(row);
  }
  if(!r.studio.reports.length)reports.textContent='Отчётов пока нет.';
  const g=r.games;$('proSeason').textContent=g.season.emoji+' '+g.season.name+' · рыба сезона: '+g.season.fish;
  const gameBox=$('proGameStatus');gameBox.replaceChildren();
  for(const line of [
   'Топ сезона: '+(g.seasonRanking.map(x=>x.id.split(':')[1]+' '+x.score).join(', ')||'пока пуст'),
   (g.tournament?'Турнир: '+(g.tournament.finished?'завершён':'идёт')+' · '+g.ranking.map(x=>x.id.split(':')[1]+' '+x.score).join(', '):'Турнир не запущен')+(g.team?' · Команда '+g.team.progress+'/'+g.team.goal:''),
   ...g.redemptions.slice(-5).reverse().map(x=>'Обмен · '+x.name+' · '+x.item)
  ]){const row=document.createElement('div');row.className='studio-report-row';row.textContent=line;gameBox.append(row);}
  g.redemptions.forEach(x=>{
   if(x.type!=='reward'||x.done)return;
   const row=document.createElement('div'),b=document.createElement('button');row.className='studio-report-row';
   row.append(document.createTextNode('Запрос · '+x.name+' · '+x.item));b.className='btn secondary';b.textContent='Выполнено';
   b.onclick=run(async()=>{await api('reward-fulfill',{index:x.index});await refresh();status('Запрос выполнен.');});row.append(b);gameBox.append(row);
  });
  renderUrl();
 }
 async function refresh(initial=false){const r=await api('snapshot');renderSnapshot(r,initial||!loaded);loaded=true;}
 function readConfig(){
  const hotkeys={};for(const x of panel.querySelectorAll('[data-key]'))if(x.value)hotkeys[x.dataset.key]=x.value;
  const alertTemplates={};for(const x of panel.querySelectorAll('[data-template]'))if(x.value.trim())alertTemplates[x.dataset.template]=x.value.trim();
  return {...config,theme:$('proTheme').value,alertSeconds:Number($('proSeconds').value),alerts:$('proAlerts').checked,
   animation:$('proAnimation').value,alertTemplates,
   autoClips:$('proAutoClips').checked,autoReport:$('proAutoReport').checked,obsPort:Number($('proPort').value),hotkeys,schedules,
   clipEvents:[...panel.querySelectorAll('[data-clip]:checked')].map(x=>x.dataset.clip)};
 }
 $('proSave').onclick=run(async()=>{const r=await api('config',{config:readConfig()});config=r.config;status(r.failed.length?'Не удалось занять клавиши: '+r.failed.join(', '):'Настройки сохранены.');});
 $('proRefresh').onclick=run(()=>refresh());
 $('proTheme').onchange=renderUrl;
 $('proCreateTheme').onclick=run(async()=>{const r=await api('obs-theme',{theme:$('proTheme').value});renderObs((await api('obs-snapshot')).obs);status('Создана сцена '+r.result.scene+'. Выбери её в OBS.');});
 $('proCopy').onclick=run(async()=>{if(!$('proUrl').value)throw Error('Источник ещё не готов.');await navigator.clipboard.writeText($('proUrl').value);status('URL скопирован.');});
 $('proObsConnect').onclick=run(async()=>{const r=await api('obs-connect',{port:Number($('proPort').value),password:$('proPassword').value});$('proPassword').value='';renderObs(r.obs);status('OBS подключён.');await refresh();});
 $('proObsRefresh').onclick=run(async()=>renderObs((await api('obs-snapshot')).obs));
 const operation=async data=>api('obs-action',{operation:data});
 $('proSceneSwitch').onclick=run(async()=>{await operation({type:'scene',name:$('proScenes').value});status('Сцена переключена.');});
 $('proSceneItems').onclick=run(async()=>{
  const scene=$('proScenes').value,r=await operation({type:'items',scene}),box=$('proItems');box.replaceChildren();
  for(const item of r.result.sceneItems||[]){
   const l=document.createElement('label');l.className='check';const c=document.createElement('input');c.type='checkbox';c.checked=item.sceneItemEnabled;
   c.onchange=run(async()=>{try{await operation({type:'visibility',scene,id:item.sceneItemId,enabled:c.checked});}catch(e){c.checked=!c.checked;throw e;}});
   l.append(c,document.createTextNode(item.sourceName));box.append(l);
  }
 });
 for(const [id,muted] of [['proMute',true],['proUnmute',false]])$(id).onclick=run(async()=>{await operation({type:'mute',name:$('proInputs').value,muted});status('Звук обновлён.');});
 $('proAddSchedule').onclick=run(async()=>{
  const title=$('proScheduleName').value.trim(),at=Date.parse($('proScheduleAt').value);
  if(!title||!Number.isFinite(at)||at<=Date.now()||schedules.length>=40)throw Error('Укажи название и будущее время. Максимум 40 напоминаний.');
  schedules.push({id:String(Date.now()),title,at:new Date(at).toISOString(),reminded:false});renderSchedules();status('Напоминание в черновике. Сохрани настройки.');
 });
 $('proAddDonation').onclick=run(async()=>{await api('donation',{name:$('proDonor').value,detail:$('proDonation').value});await refresh();status('Донат добавлен в таймлайн.');});
 $('proDonationSetup').onclick=run(async()=>{const r=await api('donation-setup');$('proDonationUrl').value=r.url;$('proDonationKey').value=r.key;status('Адрес и ключ готовы для локального сервиса.');});
 $('proClip').onclick=run(async()=>{const r=await api('clip');status(r.message);if(r.url){const a=document.createElement('a');a.href=r.url;a.textContent=' Открыть редактор клипа';a.onclick=e=>{e.preventDefault();void api('open-clip',{url:r.url});};$('proStatus').append(a);}});
 for(const b of panel.querySelectorAll('[data-media]'))b.onclick=run(async()=>{await api('media',{kind:b.dataset.media});status('Файл обновлён.');});
 $('proWidgetEditor').onclick=()=>document.querySelector('[data-studio-tab="widgets"]').click();
 $('proShopSave').onclick=run(async()=>{
  const items=$('proShop').value.split('\n').filter(x=>x.trim()).map(line=>{const [name,price,type]=line.split('|');return {name:name.trim(),price:Number(price),type:type?.trim()==='reward'?'reward':'title'};});
  if(items.some(x=>!x.name||!Number.isFinite(x.price)||x.price<1))throw Error('Проверь названия и цены.');
  await api('shop-save',{items});status('Витрина сохранена.');
 });
 for(const b of panel.querySelectorAll('[data-scenario]'))b.onclick=run(async()=>{await api('scenario',{scenario:b.dataset.scenario});await refresh();status('Сценарий выполнен.');});
 for(const b of panel.querySelectorAll('[data-op]'))b.onclick=run(async()=>{
  const action=b.dataset.op,extra=action==='tournament-start'?{minutes:Number($('proMinutes').value),prizes:$('proPrizes').value.split(',').map(Number)}:
   action==='team-start'?{goal:Number($('proGoal').value),reward:Number($('proReward').value)}:{};
  await api(action,extra);await refresh();status('Готово.');
 });
 document.querySelector('[data-studio-tab="pro"]').addEventListener('click',run(()=>refresh()));
})();
