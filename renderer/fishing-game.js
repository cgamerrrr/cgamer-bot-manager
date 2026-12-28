'use strict';
const fishingButton=document.getElementById('openFishingOverlay');
const demoButton=document.getElementById('fishingDemoCast');
const helpButton=document.getElementById('fishingOverlayHelp');
fishingButton?.addEventListener('click',async()=>{fishingButton.disabled=true;try{const result=await window.cgamer?.openFishingOverlay?.();if(result?.ok){fishingButton.textContent='Оверлей открыт ✓';setTimeout(()=>{fishingButton.textContent='Открыть игровой оверлей ↗'},2200)}else{fishingButton.textContent='Не удалось открыть';}}catch{fishingButton.textContent='Ошибка открытия';}finally{fishingButton.disabled=false;}});
demoButton?.addEventListener('click',async()=>{demoButton.disabled=true;demoButton.textContent='Запускаем заброс…';try{await window.cgamer?.fishingDemoCast?.('Тестовый зритель');}finally{demoButton.disabled=false;demoButton.textContent='🎣 Тестовый заброс';}});
helpButton?.addEventListener('click',()=>{window.alert('В OBS добавь источник «Захват окна» и выбери окно CGamer Fishing Overlay. Для участия зрители пишут в подключённый чат: !рыбалка, !fish или !cast. Не закрывай окно оверлея во время стрима.');});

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


const fishingSettingsForm=document.getElementById('fishingSettingsForm');
const fishingSaveStatus=document.getElementById('fishingSaveStatus');
function showFishingSettings(value){
 if(!value||!fishingSettingsForm)return;
 for(const key of ['bitsMinimum','rewardKeywords','cooldownSeconds','command','queueLimit','castDurationMs','biteDurationMs']){
  const field=fishingSettingsForm.elements.namedItem(key);
  if(field)field.value=value[key];
 }
 const catalog=value.fishCatalog||{};
 const customField=fishingSettingsForm.elements.namedItem('customFishJson');if(customField)customField.value=JSON.stringify(Array.isArray(value.customFish)?value.customFish:[],null,2);
 for(const [id,fields] of Object.entries({perch:['Окунь','Окунь'],crucian:['Карась','Карась'],pike:['Щука','Щука'],golden:['Золотой карп','Золотой карп'],moon:['Лунная рыба','Лунная рыба']})){
  const item=catalog[fields[0]]||{};
  for(const [suffix,key] of [['Name','displayName'],['Emoji','emoji'],['Rarity','rarity'],['Points','points']]){const field=fishingSettingsForm.elements.namedItem('fish'+suffix+id[0].toUpperCase()+id.slice(1));if(field)field.value=item[key]??({displayName:fields[1],emoji:'🐟',rarity:'Обычная',points:1}[key]);}
 }
 const weights=value.fishWeights||{};
 for(const [field,name] of [['fishWeightPerch','Окунь'],['fishWeightCrucian','Карась'],['fishWeightPike','Щука'],['fishWeightGolden','Золотой карп'],['fishWeightMoon','Лунная рыба']]){
  const input=fishingSettingsForm.elements.namedItem(field);if(input)input.value=weights[name]??0;
 }
}
window.cgamer?.fishingSettingsGet?.().then(result=>showFishingSettings(result?.settings)).catch(()=>{});
fishingSettingsForm?.addEventListener('submit',async event=>{
 event.preventDefault();
 const values=Object.fromEntries(new FormData(fishingSettingsForm).entries());
 let customFish=[];try{customFish=JSON.parse(values.customFishJson||'[]');if(!Array.isArray(customFish))throw new Error('Ожидается JSON-массив рыб.');}catch(error){fishingSaveStatus.textContent='Ошибка каталога: '+error.message;return;}
 const save=fishingSettingsForm.querySelector('button[type="submit"]');
 save.disabled=true;
 try{
  const result=await window.cgamer?.fishingSettingsSave?.({
   bitsMinimum:Number(values.bitsMinimum),rewardKeywords:values.rewardKeywords,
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
async function sendFishingQueueAction(action,button){if(!button)return;button.disabled=true;try{const result=await window.cgamer?.fishingQueueAction?.(action);if(!result?.ok){const status=document.getElementById('fishingQueueStatus');if(status)status.textContent=result?.message||'Открой игровой оверлей для управления очередью.';}else{const status=document.getElementById('fishingQueueStatus');if(status)status.textContent=action==='skip-current'?'Команда пропуска отправлена.':action==='clear-queue'?'Команда очистки отправлена.':'Команда удаления отправлена.';}}catch{const status=document.getElementById('fishingQueueStatus');if(status)status.textContent='Не удалось отправить команду оверлею.';}finally{button.disabled=false;}}
queueSkipButton?.addEventListener('click',()=>sendFishingQueueAction('skip-current',queueSkipButton));
queueClearButton?.addEventListener('click',()=>sendFishingQueueAction('clear-queue',queueClearButton));

const queueList=document.getElementById('fishingQueueList');
function renderModeratorQueue(items){if(!queueList)return;queueList.replaceChildren();if(!Array.isArray(items)||!items.length){const empty=document.createElement('p');empty.className='fishing-hint';empty.textContent='Очередь пуста. Открой оверлей и дождись участников из чата.';queueList.append(empty);return;}items.forEach((item,index)=>{const row=document.createElement('div');row.className='fishing-queue-row';const info=document.createElement('div');info.className='fishing-queue-info';const name=document.createElement('b');name.textContent=(index+1)+'. '+item.name;const meta=document.createElement('small');meta.textContent=(item.active?'Сейчас рыбачит':'Ожидает')+' · '+item.platform;info.append(name,meta);const remove=document.createElement('button');remove.type='button';remove.className='btn secondary';remove.textContent='Убрать';remove.addEventListener('click',()=>sendFishingQueueAction({type:'remove',id:item.id},remove));row.append(info,remove);queueList.append(row);});}
window.cgamer?.onFishingQueueUpdated?.(renderModeratorQueue);
