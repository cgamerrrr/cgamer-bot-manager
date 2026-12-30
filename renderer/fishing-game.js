'use strict';
const fishingButton=document.getElementById('openFishingOverlay');
const demoButton=document.getElementById('fishingDemoCast');
const helpButton=document.getElementById('fishingOverlayHelp');
fishingButton?.addEventListener('click',async()=>{fishingButton.disabled=true;try{const result=await window.cgamer?.openFishingOverlay?.();if(result?.ok){fishingButton.textContent='Оверлей открыт ✓';setTimeout(()=>{fishingButton.textContent='Открыть игровой оверлей ↗'},2200)}else{fishingButton.textContent='Не удалось открыть';}}catch{fishingButton.textContent='Ошибка открытия';}finally{fishingButton.disabled=false;}});
demoButton?.addEventListener('click',async()=>{demoButton.disabled=true;demoButton.textContent='Запускаем заброс…';try{const r=await window.cgamer?.fishingDemoCast?.('Тестовый зритель');demoButton.textContent=r?.ok?'Заброс запущен ✓':r?.message||'Не удалось запустить';}catch{demoButton.textContent='Ошибка запуска';}finally{setTimeout(()=>{demoButton.disabled=false;demoButton.textContent='🎣 Тестовый заброс';},2200);}});
helpButton?.addEventListener('click',()=>{window.alert('OBS → Источники → + → Браузер. Скопируй URL кнопкой в разделе «Рыбалка» и вставь в поле URL. Размер 960×540. Оставь менеджер запущенным. !рыбалка, !рыба или !fish запустят ловлю. !топрыбаки покажет топ на 12 секунд.');});

const leaderboard=document.getElementById('fishingLeaderboard');
function renderFishingStats(stats){
 if(!stats||!leaderboard)return;
 document.getElementById('fishingStatsTotal').textContent=String(stats.totalCatches||0);
 document.getElementById('fishingStatsPlayers').textContent=String(stats.totalPlayers||0);
 leaderboard.replaceChildren();
 const rows=Array.isArray(stats.leaderboard)?stats.leaderboard:[];
 if(!rows.length){const p=document.createElement('p');p.className='fishing-hint';p.textContent='Пока нет улова — запусти тестовый заброс.';leaderboard.append(p);return;}
 rows.slice(0,5).forEach((item,index)=>{const row=document.createElement('div');row.className='fishing-command';const name=document.createElement('b');name.textContent=(index+1)+'. '+item.username;const points=document.createElement('span');points.textContent=item.points+' очк. · '+item.catches+' рыб';row.append(name,points);
  if(Array.isArray(item.achievements)&&item.achievements.length){const badges=document.createElement('small');badges.className='fishing-achievements';badges.textContent=item.achievements.map(value=>'🏅 '+value).join(' · ');row.append(badges);}
  leaderboard.append(row);});
}
window.cgamer?.fishingStatsGet?.().then(result=>renderFishingStats(result?.stats)).catch(()=>{});
window.cgamer?.onFishingStats?.(renderFishingStats);
const fishingDex=document.getElementById('fishingDex');
function renderFishingDex(stats){
 if(!fishingDex||!Array.isArray(stats?.fishDex))return;
 fishingDex.replaceChildren();
 stats.fishDex.forEach(fish=>{
  const item=document.createElement('div');item.className='fishing-dex-item'+(fish.discovered?' discovered':' undiscovered');
  const symbol=document.createElement('span');symbol.className='fishing-dex-symbol';symbol.textContent=fish.discovered?(fish.emoji||'🐟'):'?';
  const details=document.createElement('div');details.className='fishing-dex-details';
  const name=document.createElement('b');name.textContent=fish.discovered?fish.name:'Неизвестная рыба';
  const meta=document.createElement('small');meta.textContent=fish.discovered?fish.rarity+' · '+fish.points+' очк. · поймано: '+fish.totalCaught:'Поймай эту рыбу, чтобы открыть запись';
  details.append(name,meta);item.append(symbol,details);fishingDex.append(item);
 });
}
function renderFishingOverview(stats){renderFishingStats(stats);renderFishingDex(stats);}
window.cgamer?.fishingStatsGet?.().then(result=>renderFishingOverview(result?.stats)).catch(()=>{});
window.cgamer?.onFishingStats?.(renderFishingOverview);


const customFishList=document.getElementById('customFishEditorList');
const customFishCount=document.getElementById('customFishCount');
function customFishRow(fish={},index=0){
 const row=document.createElement('div');row.className='fishing-fish-editor fishing-custom-fish';row.dataset.customFish='1';
 const heading=document.createElement('div');heading.className='fishing-custom-heading';
 const title=document.createElement('b');title.textContent=fish.displayName||'Новая рыба';
 const remove=document.createElement('button');remove.type='button';remove.className='btn secondary';remove.textContent='Удалить';remove.addEventListener('click',()=>{row.remove();updateCustomFishCount();});
 heading.append(title,remove);row.append(heading);
 const fields=[['ID','id',fish.id||'','text'],['Название','displayName',fish.displayName||'','text'],['Эмодзи','emoji',fish.emoji||'🐟','text'],['Редкость','rarity',fish.rarity||'Обычная','select'],['Очки','points',String(fish.points??1),'number'],['Вес выпадения','weight',String(fish.weight??10),'number']];
 for(const [label,name,value,type] of fields){
  const wrap=document.createElement('label');wrap.textContent=label;let input;
  if(type==='select'){input=document.createElement('select');for(const rarity of ['Обычная','Редкая','Эпическая','Легендарная']){const option=document.createElement('option');option.value=rarity;option.textContent=rarity;input.append(option);}input.value=value;}
  else{input=document.createElement('input');input.type=type;input.value=value;if(name==='id')input.maxLength=24;if(name==='displayName')input.maxLength=32;if(name==='emoji')input.maxLength=16;if(name==='points'){input.min=0;input.max=10000;}if(name==='weight'){input.min=0;input.max=1000;}}
  input.name='customFish_'+index+'_'+name;input.dataset.field=name;input.required=true;wrap.append(input);row.append(wrap);
 }
 row.fishingImage=fish.image||'';
 const imageControls=document.createElement('div');imageControls.className='fishing-image-controls';
 const preview=document.createElement('img');preview.alt='Предпросмотр рыбы';preview.className='fishing-image-preview';
 const choose=document.createElement('button');choose.type='button';choose.className='btn secondary';choose.textContent='Выбрать изображение';
 const clear=document.createElement('button');clear.type='button';clear.className='btn secondary';clear.textContent='Убрать изображение';
 const file=document.createElement('input');file.type='file';file.accept='image/png,image/jpeg,image/webp';file.hidden=true;
 const refresh=()=>{preview.hidden=!row.fishingImage;clear.hidden=!row.fishingImage;if(row.fishingImage)preview.src=row.fishingImage;else preview.removeAttribute('src');};
 choose.addEventListener('click',()=>file.click());
 clear.addEventListener('click',()=>{row.fishingImage='';refresh();});
 file.addEventListener('change',()=>{
  const selected=file.files?.[0];if(!selected)return;
  if(!['image/png','image/jpeg','image/webp'].includes(selected.type)||selected.size>256*1024){window.alert('Выбери PNG, JPEG или WebP размером до 256 КБ.');file.value='';return;}
  const reader=new FileReader();reader.onload=()=>{row.fishingImage=String(reader.result||'');refresh();file.value='';};reader.readAsDataURL(selected);
 });
 imageControls.append(preview,choose,clear,file);row.append(imageControls);refresh();
 row.querySelector('[data-field="displayName"]').addEventListener('input',event=>{title.textContent=event.target.value||'Новая рыба';});
 return row;
}
function updateCustomFishCount(){const count=customFishList?.querySelectorAll('[data-custom-fish]').length||0;if(customFishCount)customFishCount.textContent=count+' / 50';const add=document.getElementById('addCustomFish');if(add)add.disabled=count>=50;}
function renderCustomFishEditor(items){if(!customFishList)return;customFishList.replaceChildren();items.slice(0,50).forEach((fish,index)=>customFishList.append(customFishRow(fish,index)));updateCustomFishCount();}
function collectCustomFish(){return Array.from(customFishList?.querySelectorAll('[data-custom-fish]')||[]).map(row=>{const value={};row.querySelectorAll('[data-field]').forEach(input=>{value[input.dataset.field]=input.type==='number'?Number(input.value):input.value.trim();});if(row.fishingImage)value.image=row.fishingImage;return value;});}
document.getElementById('addCustomFish')?.addEventListener('click',()=>{const count=customFishList?.querySelectorAll('[data-custom-fish]').length||0;if(count>=50)return;customFishList.append(customFishRow({id:'fish_'+(Date.now().toString(36)),displayName:'Новая рыба',emoji:'🐟',rarity:'Обычная',points:1,weight:10},count));updateCustomFishCount();});

const fishingSettingsForm=document.getElementById('fishingSettingsForm');
const fishingSaveStatus=document.getElementById('fishingSaveStatus');
function showFishingSettings(value){
 if(!value||!fishingSettingsForm)return;
 for(const key of ['bitsMinimum','rewardKeywords','cooldownSeconds','command','queueLimit','castDurationMs','biteDurationMs']){
  const field=fishingSettingsForm.elements.namedItem(key);
  if(field)field.value=value[key];
 }
 for(const key of ['autoCatch','enableChatCommands','enableChannelPoints','enableBits','enableSubscriptions','enableGiftSubscriptions']){const field=fishingSettingsForm.elements.namedItem(key);if(field)field.checked=value[key]!==false;}
 const weatherField=fishingSettingsForm.elements.namedItem('weatherMode');if(weatherField)weatherField.value=value.weatherMode||'auto';
 const catalog=value.fishCatalog||{};
 renderCustomFishEditor(Array.isArray(value.customFish)?value.customFish:[]);
 for(const [id,fields] of Object.entries({perch:['Окунь','Окунь'],crucian:['Карась','Карась'],pike:['Щука','Щука'],golden:['Золотой карп','Золотой карп'],moon:['Лунная рыба','Лунная рыба']})){
  const item=catalog[fields[0]]||{};
  for(const [suffix,key] of [['Name','displayName'],['Emoji','emoji'],['Rarity','rarity'],['Points','points']]){const field=fishingSettingsForm.elements.namedItem('fish'+suffix+id[0].toUpperCase()+id.slice(1));if(field)field.value=item[key]??({displayName:fields[1],emoji:'🐟',rarity:'Обычная',points:1}[key]);}
 }
 const weights=value.fishWeights||{};
 for(const [field,name] of [['fishWeightPerch','Окунь'],['fishWeightCrucian','Карась'],['fishWeightPike','Щука'],['fishWeightGolden','Золотой карп'],['fishWeightMoon','Лунная рыба']]){
  const input=fishingSettingsForm.elements.namedItem(field);if(input)input.value=weights[name]??0;
 }
}
async function loadFishingSettings(){
 if(!fishingSaveStatus)return;
 fishingSaveStatus.textContent='Загружаем настройки…';
 try{
  if(typeof window.cgamer?.fishingSettingsGet!=='function')throw new Error('Модуль настроек рыбалки недоступен.');
  const result=await window.cgamer.fishingSettingsGet();
  if(!result?.ok||!result.settings)throw new Error(result?.message||'Приложение не вернуло настройки рыбалки.');
  showFishingSettings(result.settings);
  fishingSaveStatus.textContent='Настройки загружены.';
 }catch(error){
  fishingSaveStatus.textContent=error?.message||'Не удалось загрузить настройки рыбалки.';
 }
}
loadFishingSettings();
fishingSettingsForm?.addEventListener('submit',async event=>{
 event.preventDefault();
 const values=Object.fromEntries(new FormData(fishingSettingsForm).entries());
 const customFish=collectCustomFish();
 if(customFish.some(fish=>!(/^[a-z0-9_-]{1,24}$/i.test(fish.id))||!fish.displayName||!Number.isFinite(fish.points)||fish.points<0||fish.points>10000||!Number.isFinite(fish.weight)||fish.weight<0||fish.weight>1000)){fishingSaveStatus.textContent='Проверь ID (латиница, цифры, _ или -), название, очки и вес каждой пользовательской рыбы.';return;}
 if(new Set(customFish.map(fish=>fish.id.toLowerCase())).size!==customFish.length){fishingSaveStatus.textContent='ID пользовательских рыб должны быть уникальными.';return;}
 const save=fishingSettingsForm.querySelector('button[type="submit"]');
 save.disabled=true;
 try{
  const result=await window.cgamer?.fishingSettingsSave?.({
   autoCatch:values.autoCatch==='on',weatherMode:values.weatherMode||'auto',enableChatCommands:values.enableChatCommands==='on',enableChannelPoints:values.enableChannelPoints==='on',enableBits:values.enableBits==='on',enableSubscriptions:values.enableSubscriptions==='on',enableGiftSubscriptions:values.enableGiftSubscriptions==='on',bitsMinimum:Number(values.bitsMinimum),rewardKeywords:values.rewardKeywords,
   cooldownSeconds:Number(values.cooldownSeconds),command:values.command,queueLimit:Number(values.queueLimit),castDurationMs:Number(values.castDurationMs),biteDurationMs:Number(values.biteDurationMs),fishWeights:{'Окунь':Number(values.fishWeightPerch),'Карась':Number(values.fishWeightCrucian),'Щука':Number(values.fishWeightPike),'Золотой карп':Number(values.fishWeightGolden),'Лунная рыба':Number(values.fishWeightMoon)},fishCatalog:Object.fromEntries(Object.entries({perch:'Окунь',crucian:'Карась',pike:'Щука',golden:'Золотой карп',moon:'Лунная рыба'}).map(([key,id])=>[id,{displayName:values['fishName'+key[0].toUpperCase()+key.slice(1)],emoji:values['fishEmoji'+key[0].toUpperCase()+key.slice(1)],rarity:values['fishRarity'+key[0].toUpperCase()+key.slice(1)],points:Number(values['fishPoints'+key[0].toUpperCase()+key.slice(1)])}])),customFish
  });
  if(result?.ok){showFishingSettings(result.settings);fishingSaveStatus.textContent='Настройки сохранены и применены к оверлею.';}
  else fishingSaveStatus.textContent=result?.message||'Не удалось сохранить настройки.';
 }catch{fishingSaveStatus.textContent='Ошибка сохранения настроек.';}
 finally{save.disabled=false;}
});
window.cgamer?.onFishingSettings?.(showFishingSettings);

const queueSkipButton=document.getElementById('fishingQueueSkip');
const queueClearButton=document.getElementById('fishingQueueClear');
async function sendFishingQueueAction(action,button){if(!button)return;button.disabled=true;try{const result=await window.cgamer?.fishingQueueAction?.(action);if(!result?.ok){const status=document.getElementById('fishingQueueStatus');if(status)status.textContent=result?.message||'Открой игровой оверлей для управления очередью.';}else{const status=document.getElementById('fishingQueueStatus');if(status)status.textContent=action==='pause-queue'?'Пауза очереди запрошена.':action==='resume-queue'?'Продолжение очереди запрошено.':action==='skip-current'?'Команда пропуска отправлена.':action==='clear-queue'?'Команда очистки отправлена.':'Команда удаления отправлена.';}}catch{const status=document.getElementById('fishingQueueStatus');if(status)status.textContent='Не удалось отправить команду оверлею.';}finally{button.disabled=false;}}
document.getElementById('fishingQueuePause')?.addEventListener('click',event=>sendFishingQueueAction('pause-queue',event.currentTarget));
document.getElementById('fishingQueueResume')?.addEventListener('click',event=>sendFishingQueueAction('resume-queue',event.currentTarget));
queueSkipButton?.addEventListener('click',()=>sendFishingQueueAction('skip-current',queueSkipButton));
queueClearButton?.addEventListener('click',()=>sendFishingQueueAction('clear-queue',queueClearButton));

const queueList=document.getElementById('fishingQueueList');
function renderModeratorQueue(items){if(!queueList)return;queueList.replaceChildren();if(!Array.isArray(items)||!items.length){const empty=document.createElement('p');empty.className='fishing-hint';empty.textContent='Очередь пуста. Открой оверлей и дождись участников из чата.';queueList.append(empty);return;}items.forEach((item,index)=>{const row=document.createElement('div');row.className='fishing-queue-row';const info=document.createElement('div');info.className='fishing-queue-info';const name=document.createElement('b');name.textContent=(index+1)+'. '+item.name;const meta=document.createElement('small');meta.textContent=(item.active?'Сейчас рыбачит':'Ожидает')+' · '+item.platform;info.append(name,meta);const remove=document.createElement('button');remove.type='button';remove.className='btn secondary';remove.textContent='Убрать';remove.addEventListener('click',()=>sendFishingQueueAction({type:'remove',id:item.id},remove));row.append(info,remove);queueList.append(row);});}
window.cgamer?.onFishingQueueUpdated?.(renderModeratorQueue);

const openWidget=document.getElementById('openFishingWidget');
const widgetLockButton=document.getElementById('toggleFishingWidgetLock');
const resetWidget=document.getElementById('resetFishingWidget');
let fishingWidgetState={enabled:false,locked:false};
function renderWidgetState(state){
 if(!state)return;
 fishingWidgetState=state;
 if(widgetLockButton){widgetLockButton.disabled=!state.enabled;widgetLockButton.textContent=state.locked?'Открепить виджет':'Закрепить виджет';}
}
async function widgetAction(action){
 try{const result=await window.cgamer?.fishingWidgetAction?.(action);if(result?.state)renderWidgetState(result.state);}catch{}
}
openWidget?.addEventListener('click',()=>widgetAction('enable'));
widgetLockButton?.addEventListener('click',()=>widgetAction(fishingWidgetState.locked?'unlock':'lock'));
resetWidget?.addEventListener('click',()=>widgetAction('reset'));
window.cgamer?.onFishingWidget?.(renderWidgetState);
window.cgamer?.fishingWidgetGet?.().then(r=>renderWidgetState(r?.state)).catch(()=>{});

const obsCopy=document.getElementById('copyFishingObs');
const obsStatus=document.getElementById('fishingObsStatus');
let obsBaseUrl='',obsCardScale=1;
try{const saved=Number(localStorage.getItem('cgamer:obs-card-scale'));if([0.8,1,1.25,1.5].includes(saved))obsCardScale=saved;}catch{}
const obsPresentation=document.createElement('div');obsPresentation.className='obs-presentation';
obsPresentation.innerHTML='<label>Размер карточки улова в OBS<select aria-label="Размер карточки улова в OBS"><option value="0.8">Компактный · 80%</option><option value="1">Обычный · 100%</option><option value="1.25">Крупный · 125%</option><option value="1.5">Очень крупный · 150%</option></select></label><div class="obs-card-preview" aria-hidden="true"><div><b>🎣 @Рыбак поймал</b><strong>🐟 Щука</strong><small>TWITCH · Редкая · +3 очков</small></div></div><small>Пример размера. После изменения скопируй URL заново и вставь его в источник OBS.</small>';
obsCopy?.before(obsPresentation);
const obsScaleSelect=obsPresentation.querySelector('select');
function updateObsPresentation(){
 obsScaleSelect.value=String(obsCardScale);
 obsPresentation.querySelector('.obs-card-preview').style.setProperty('--preview-scale',String(obsCardScale));
 if(obsBaseUrl&&obsStatus){const url=new URL(obsBaseUrl);if(obsCardScale!==1)url.searchParams.set('cardScale',String(obsCardScale));obsStatus.textContent=url.toString();}
}
obsScaleSelect.addEventListener('change',()=>{
 obsCardScale=Number(obsScaleSelect.value);
 try{localStorage.setItem('cgamer:obs-card-scale',String(obsCardScale));}catch{}
 updateObsPresentation();
});
updateObsPresentation();
window.cgamer?.fishingObsGet?.().then(s=>{obsBaseUrl=s.ready?s.url:'';if(obsStatus&&!s.ready)obsStatus.textContent=s.message;if(obsCopy)obsCopy.disabled=!s.ready;updateObsPresentation();}).catch(()=>{});
obsCopy?.addEventListener('click',async()=>{
 try{const r=await window.cgamer?.fishingObsCopy?.(obsCardScale);if(obsStatus)obsStatus.textContent=r?.ok?'URL скопирован. Вставь его в источник «Браузер» в OBS.':r?.message||'Не удалось скопировать URL.';}catch{if(obsStatus)obsStatus.textContent='Не удалось скопировать URL.';}
});

const monthlyAuto=document.getElementById('fishingMonthlyAuto');
const monthlyStatus=document.getElementById('fishingMonthlyStatus');
const monthlyList=document.getElementById('fishingMonthlyList');
const monthlyShow=document.getElementById('fishingMonthlyShow');
function renderMonthly(info){
 if(!info||!monthlyAuto)return;
 monthlyAuto.checked=info.enabled===true;
 monthlyStatus.textContent='Текущий месяц: '+info.current+'. Итоги прошлого месяца показываются один раз при подключённом OBS или открытом игровом окне.';
 monthlyList.replaceChildren();
 for(const p of info.rows||[]){
  const li=document.createElement('li');li.textContent=p.username+' · '+p.points+' оч. · '+p.catches+' ул.';monthlyList.append(li);
 }
 if(!(info.rows||[]).length){const li=document.createElement('li');li.textContent='В этом месяце пока нет уловов.';monthlyList.append(li);}
 if(monthlyShow)monthlyShow.disabled=!(info.rows||[]).length;
}
async function loadMonthly(){try{const r=await window.cgamer?.fishingMonthlyGet?.();if(r?.ok)renderMonthly(r);}catch{}}
monthlyAuto?.addEventListener('change',async()=>{
 try{const r=await window.cgamer?.fishingMonthlyAuto?.(monthlyAuto.checked);if(r?.ok)renderMonthly(r);else await loadMonthly();}catch{await loadMonthly();}
});
monthlyShow?.addEventListener('click',async()=>{
 try{const r=await window.cgamer?.fishingMonthlyShow?.();if(monthlyStatus)monthlyStatus.textContent=r?.ok?'Топ текущего месяца показан на 20 секунд.':r?.message||'Не удалось показать топ.';}catch{}
});
if(monthlyAuto){void loadMonthly();window.cgamer?.onFishingStats?.(()=>void loadMonthly());}
