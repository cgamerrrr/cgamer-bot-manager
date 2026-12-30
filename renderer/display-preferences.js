// Local display preferences for the manager window.
(()=>{
 const key='cgamer.displayPreferences';
 const defaults={motion:'system',text:'normal'};
 const root=document.documentElement;
 const normalize=value=>({
  motion:['system','reduced','full'].includes(value?.motion)?value.motion:defaults.motion,
  text:['normal','large','larger'].includes(value?.text)?value.text:defaults.text
 });
 let state={...defaults};
 try{state=normalize(JSON.parse(localStorage.getItem(key)||'null'));}catch{}
 const panel=document.createElement('section');
 panel.className='settings-card display-preferences';
 panel.setAttribute('aria-labelledby','displayPreferencesTitle');
 panel.innerHTML=`
  <div class="setting-title"><div><b id="displayPreferencesTitle">Читаемость и движение</b><p>Настрой размер текста и анимации для окна менеджера.</p></div></div>
  <div class="display-preferences-controls">
   <label>Размер текста<select id="displayTextSize"><option value="normal">Обычный</option><option value="large">Крупный</option><option value="larger">Очень крупный</option></select></label>
   <label>Анимации<select id="displayMotion"><option value="system">Как в системе</option><option value="reduced">Уменьшенные</option><option value="full">Все анимации</option></select></label>
   <button class="btn secondary" type="button" id="resetDisplayPreferences">Сбросить</button>
  </div>
  <p class="display-preferences-preview" aria-live="polite">Пример текста интерфейса</p>`;
 const settings=document.getElementById('page-settings');
 const appearance=settings?.querySelector('.appearance-builder');
 if(!appearance)return;
 appearance.after(panel);
 const text=panel.querySelector('#displayTextSize'),motion=panel.querySelector('#displayMotion');
 const media=typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)'):null;
 function apply(){
  root.dataset.displayText=state.text;
  root.dataset.displayMotion=state.motion==='reduced'||(state.motion==='system'&&media?.matches)?'reduced':'full';
  text.value=state.text;motion.value=state.motion;
 }
 function save(){apply();try{localStorage.setItem(key,JSON.stringify(state));}catch{}}
 text.addEventListener('change',()=>{state.text=text.value;save();});
 motion.addEventListener('change',()=>{state.motion=motion.value;save();});
 panel.querySelector('#resetDisplayPreferences').addEventListener('click',()=>{state={...defaults};save();});
 media?.addEventListener?.('change',apply);
 apply();
})();
