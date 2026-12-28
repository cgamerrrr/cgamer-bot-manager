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
 rows.slice(0,5).forEach((item,index)=>{const row=document.createElement('div');row.className='fishing-command';const name=document.createElement('b');name.textContent=(index+1)+'. '+item.username;const points=document.createElement('span');points.textContent=item.points+' очк. · '+item.catches+' рыб';row.append(name,points);leaderboard.append(row);});
}
window.cgamer?.fishingStatsGet?.().then(result=>renderFishingStats(result?.stats)).catch(()=>{});
window.cgamer?.onFishingStats?.(renderFishingStats);
