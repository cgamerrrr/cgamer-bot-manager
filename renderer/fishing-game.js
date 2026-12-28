'use strict';
const fishingButton=document.getElementById('openFishingOverlay');
const demoButton=document.getElementById('fishingDemoCast');
const helpButton=document.getElementById('fishingOverlayHelp');
fishingButton?.addEventListener('click',async()=>{fishingButton.disabled=true;try{const result=await window.cgamer?.openFishingOverlay?.();if(result?.ok){fishingButton.textContent='Оверлей открыт ✓';setTimeout(()=>{fishingButton.textContent='Открыть игровой оверлей ↗'},2200)}else{fishingButton.textContent='Не удалось открыть';}}catch{fishingButton.textContent='Ошибка открытия';}finally{fishingButton.disabled=false;}});
demoButton?.addEventListener('click',async()=>{demoButton.disabled=true;demoButton.textContent='Запускаем заброс…';try{await window.cgamer?.fishingDemoCast?.('Тестовый зритель');}finally{demoButton.disabled=false;demoButton.textContent='🎣 Тестовый заброс';}});
helpButton?.addEventListener('click',()=>{window.alert('В OBS добавь источник «Захват окна» и выбери окно CGamer Fishing Overlay. Для участия зрители пишут в подключённый чат: !рыбалка, !fish или !cast. Не закрывай окно оверлея во время стрима.');});
