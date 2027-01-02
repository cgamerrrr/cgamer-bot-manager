'use strict';
(function(root,factory){
 const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else {
  api.mount(root);
  const script=root.document.createElement('script');script.src='studio-pro-ui.js';root.document.body.append(script);
 }
})(typeof window==='undefined'?globalThis:window,function(){
 const metricLabels={messages:'Сообщения',commands:'Команды',translations:'Переводы',follows:'Фолловеры',subscriptions:'Подписки',bits:'Bits',raids:'Рейды'};
 function totalsBetween(before={},after={}){
  const result=Object.fromEntries(Object.keys(metricLabels).map(k=>[k,0]));
  for(const [day,row] of Object.entries(after||{}))for(const key of Object.keys(result))
   result[key]+=Math.max(0,(Number(row?.[key])||0)-(Number(before?.[day]?.[key])||0));
  return result;
 }
 const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function reportHtml(report){
  const rows=Object.entries(metricLabels).map(([key,label])=>'<li><span>'+label+'</span><b>'+escapeHtml(report.metrics?.[key]||0)+'</b></li>').join('');
  return '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Отчёт эфира</title><style>body{font:16px system-ui;background:#101827;color:#edf2ff;margin:auto;padding:20px;max-width:680px}ul{padding:0;list-style:none}li{display:flex;justify-content:space-between;padding:12px;border-bottom:1px solid #35445c}p{color:#b4c4d9}</style><h1>Сводка эфира</h1><p>'+escapeHtml(report.start)+' — '+escapeHtml(report.end)+'</p><ul>'+rows+'<li><span>Уловы</span><b>'+escapeHtml(report.catches||0)+'</b></li></ul><p>Данные менеджера на момент экспорта.</p></html>';
 }
 function mobileHtml(report){
  const rows=Object.entries(metricLabels).map(([k,label])=>'<li><span>'+label+'</span><b>'+escapeHtml(report.metrics?.[k]||0)+'</b></li>').join('');
  return '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CGamer · сводка</title><style>body{margin:auto;padding:18px;max-width:600px;background:#101827;color:#edf2ff;font:16px system-ui}section{background:#1b293b;border-radius:16px;padding:16px;margin:12px 0}ul{padding:0;list-style:none}li{display:flex;justify-content:space-between;padding:9px;border-bottom:1px solid #35445c}label{display:block;padding:10px 0}input{width:20px;height:20px;vertical-align:middle}p{color:#b4c4d9}</style><h1>Сводка стримера</h1><p>'+escapeHtml(report.start)+'</p><section><h2>Состояние</h2><p>Бот · '+escapeHtml(report.bot)+'</p><p>Чат Twitch · '+escapeHtml(report.chat)+'</p><p>Всего уловов · '+escapeHtml(report.catches)+'</p></section><section><h2>Сегодня</h2><ul>'+rows+'</ul></section><section><h2>Чек-лист эфира</h2>'+['Проверить звук','Проверить сцену OBS','Проверить чат','Проверить уведомления'].map(t=>'<label><input type="checkbox"> '+t+'</label>').join('')+'</section><p>Снимок состояния на момент экспорта. Для обновления экспортируй сводку заново.</p></html>';
 }
 function mount(win){
  const d=win.document,page=d.getElementById('page-studio'),layoutApi=win.CGamerWidgetLayout;
  if(!page||!layoutApi)return;
  const $=id=>d.getElementById(id),key='cgamer:studio:v1';
  const read=()=>{try{return JSON.parse(win.localStorage.getItem(key)||'{}')||{};}catch{return {};}};
  const saved=read();
  let layout=layoutApi.normalize(saved.layout),templates=layoutApi.normalizeTemplates(saved.templates),alerts=saved.alerts===true;
  let profiles=Array.isArray(saved.profiles)?saved.profiles.filter(p=>p&&typeof p.name==='string').slice(0,8):[];
  let reports=Array.isArray(saved.reports)?saved.reports.slice(0,20):[],session=saved.session||null;
  let selected='catch',baseUrl='',fishing={},activeTab='scenarios',busy=false,previewTimer;
  function message(text){$('studioMessage').textContent=text;}
  function persist(){try{win.localStorage.setItem(key,JSON.stringify({layout,templates,alerts,profiles,reports,session}));}catch{message('Не удалось сохранить данные студии.');}}
  function navigate(id){win.showPage?.(id);}
  function tab(id){
   activeTab=id;
   page.querySelectorAll('[data-studio-tab]').forEach(b=>{const on=b.dataset.studioTab===id;b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1;});
   page.querySelectorAll('[data-studio-panel]').forEach(p=>p.hidden=p.dataset.studioPanel!==id);
   if(id==='widgets')void loadUrl();
   if(id==='analytics')void refreshAnalytics();
   if(id==='fishing')void loadFishing();
   if(id==='mobile')void renderMobile();
  }
  page.querySelectorAll('[data-studio-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.studioTab));
  page.querySelector('.studio-tabs').addEventListener('keydown',e=>{
   if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();
   const buttons=[...page.querySelectorAll('[data-studio-tab]')],i=buttons.indexOf(d.activeElement);
   const next=buttons[(Math.max(0,i)+(e.key==='ArrowRight'?1:-1)+buttons.length)%buttons.length];next.click();next.focus();
  });
  page.querySelectorAll('[data-studio-page]').forEach(b=>b.onclick=()=>navigate(b.dataset.studioPage));
  win.addEventListener('cgamer-page-changed',e=>{if(e.detail==='studio')tab(activeTab);});
  const canvas=$('studioCanvas'),widgetSelect=$('studioWidgetSelect');
  const fields={x:$('studioWidgetX'),y:$('studioWidgetY'),scale:$('studioWidgetScale'),opacity:$('studioWidgetOpacity')};
  function updateUrl(){
   if(!baseUrl){$('studioObsUrl').value='';$('studioCopyObs').disabled=true;return;}
   const url=new URL(baseUrl);url.searchParams.set('obs','1');url.searchParams.set('layout',JSON.stringify(layout));
   if(alerts){url.searchParams.set('alerts','1');url.searchParams.set('templates',JSON.stringify(templates));}
   $('studioObsUrl').value=url.toString();$('studioCopyObs').disabled=false;
  }
  async function loadUrl(){
   try{const r=await win.cgamer?.fishingObsGet?.();baseUrl=r?.ready?r.url:'';}catch{baseUrl='';}
   updateUrl();
  }
  function renderWidgets(){
   widgetSelect.value=selected;
   for(const [k,input] of Object.entries(fields))input.value=String(layout[selected][k]);
   canvas.querySelectorAll('[data-widget]').forEach(b=>{
    const v=layout[b.dataset.widget];b.style.left=v.x+'%';b.style.top=v.y+'%';b.style.transform='translate(-50%,-50%) scale('+v.scale+')';b.style.opacity=v.opacity;
    b.classList.toggle('selected',b.dataset.widget===selected);b.setAttribute('aria-pressed',String(b.dataset.widget===selected));
   });
   $('studioAlertsEnabled').checked=alerts;
   page.querySelectorAll('[data-template]').forEach(input=>input.value=templates[input.dataset.template]);
   updateUrl();
  }
  function changeWidget(){renderWidgets();persist();}
  widgetSelect.onchange=()=>{selected=widgetSelect.value;renderWidgets();};
  for(const [k,input] of Object.entries(fields))input.oninput=()=>{layout=layoutApi.normalize({...layout,[selected]:{...layout[selected],[k]:Number(input.value)}});changeWidget();};
  canvas.querySelectorAll('[data-widget]').forEach(b=>{
   b.addEventListener('pointerdown',e=>{selected=b.dataset.widget;renderWidgets();b.setPointerCapture?.(e.pointerId);});
   b.addEventListener('pointermove',e=>{
    if(!b.hasPointerCapture?.(e.pointerId))return;
    const r=canvas.getBoundingClientRect();if(!r.width||!r.height)return;
    layout=layoutApi.normalize({...layout,[selected]:{...layout[selected],x:(e.clientX-r.left)/r.width*100,y:(e.clientY-r.top)/r.height*100}});changeWidget();
   });
   b.addEventListener('click',()=>{selected=b.dataset.widget;renderWidgets();});
  });
  $('studioAlertsEnabled').onchange=e=>{alerts=e.target.checked;updateUrl();persist();};
  page.querySelectorAll('[data-template]').forEach(input=>input.onchange=()=>{templates=layoutApi.normalizeTemplates({...templates,[input.dataset.template]:input.value});renderWidgets();persist();});
  $('studioAlertPreview').onclick=()=>{
   const kind=$('studioAlertKind').value,b=canvas.querySelector('[data-widget="alert"]');
   b.textContent=layoutApi.formatAlert(kind,{username:'Зритель',bits:100,viewers:25},templates);
   clearTimeout(previewTimer);previewTimer=setTimeout(()=>b.textContent='Уведомление',5000);
  };
  $('studioResetWidgets').onclick=()=>{layout=layoutApi.normalize();templates=layoutApi.normalizeTemplates();alerts=false;selected='catch';changeWidget();message('Виджеты сброшены.');};
  $('studioCopyObs').onclick=async()=>{
   const input=$('studioObsUrl');if(!input.value)return;
   try{await win.navigator.clipboard.writeText(input.value);message('URL скопирован.');}
   catch{input.focus();input.select();message('Выделен URL. Скопируй его через Ctrl+C.');}
  };
  function renderProfiles(){
   const select=$('studioProfileSelect');select.replaceChildren();
   const presets=[{name:'Обычный',preset:'normal'},{name:'Крупные уведомления',preset:'large'},{name:'Минимальный',preset:'minimal'}];
   [...presets,...profiles.map((p,i)=>({...p,index:i}))].forEach(p=>{
    const opt=d.createElement('option');opt.value=p.preset||'custom-'+p.index;opt.textContent=p.name;select.append(opt);
   });
  }
  $('studioSaveProfile').onclick=()=>{
   const name=$('studioProfileName').value.trim();if(!name||profiles.length>=8){message('Укажи название. Доступно до 8 профилей.');return;}
   profiles.push({name,layout,templates,alerts});$('studioProfileName').value='';renderProfiles();persist();message('Профиль сохранён.');
  };
  $('studioLoadProfile').onclick=()=>{
   const id=$('studioProfileSelect').value;
   if(id.startsWith('custom-')){
    const p=profiles[Number(id.slice(7))];if(!p)return;
    layout=layoutApi.normalize(p.layout);templates=layoutApi.normalizeTemplates(p.templates);alerts=p.alerts===true;
   }else{
    layout=layoutApi.normalize();templates=layoutApi.normalizeTemplates();alerts=id!=='minimal';
    if(id==='large'){layout.alert.scale=1.4;layout.catch.scale=1.25;}
   }
   changeWidget();message('Профиль применён.');
  };
  $('studioDeleteProfile').onclick=()=>{
   const id=$('studioProfileSelect').value;if(!id.startsWith('custom-')){message('Готовый профиль удалить нельзя.');return;}
   profiles.splice(Number(id.slice(7)),1);renderProfiles();persist();message('Профиль удалён.');
  };
  $('studioAddCommand').onclick=()=>{
   const name=$('studioCommandName').value.trim().toLowerCase(),reply=$('studioCommandReply').value.trim();
   if(!/^![\p{L}\p{N}_]{1,32}$/u.test(name)||!reply){message('Укажи команду с ! и текст ответа.');return;}
   const target=$('customCommands');if(!target||typeof win.rowEditor!=='function'){message('Редактор команд недоступен.');return;}
   if([...target.querySelectorAll('[data-field="name"]')].some(n=>n.value.toLowerCase()===name)){message('Такая команда уже есть в черновике.');return;}
   if(target.children.length>=50){message('Достигнут лимит команд.');return;}
   target.append(win.rowEditor('command',{name,reply,role:$('studioCommandRole').value,enabled:true,cooldown:5000}));
   $('studioCommandName').value='';$('studioCommandReply').value='';navigate('commands');message('Черновик добавлен. Сохрани его в разделе «Команды».');
  };
  let latestDays=null;
  const daily=()=>latestDays|| (typeof dailyStatsData!=='undefined'?dailyStatsData:{});
  async function refreshDays(){
   try{const data=await win.cgamer?.initial?.();if(data?.dailyStats)latestDays=data.dailyStats;}catch{}
  }
  const runtime=()=>typeof currentStatus!=='undefined'?currentStatus:{};
  async function fish(){
   try{const r=await win.cgamer?.fishingStatsGet?.();if(r?.ok)fishing=r.stats||{};}catch{}
   return fishing;
  }
  win.cgamer?.onFishingStats?.(s=>{fishing=s||{};if(activeTab==='fishing'&&page.classList.contains('active'))renderFish();});
  async function capture(){await Promise.all([fish(),refreshDays()]);return {days:JSON.parse(JSON.stringify(daily())),catches:Number(fishing.totalCatches)||0};}
  const stamp=()=>new Date().toISOString();
  const displayTime=s=>{const n=Date.parse(s);return Number.isFinite(n)?new Date(n).toLocaleString('ru-RU'):String(s||'');};
  function download(report,mobile=false){
   const blob=new Blob([mobile?mobileHtml(report):reportHtml(report)],{type:'text/html;charset=utf-8'}),url=win.URL.createObjectURL(blob),a=d.createElement('a');
   a.href=url;a.download=(mobile?'cgamer-mobile-':'cgamer-report-')+new Date().toISOString().slice(0,10)+'.html';d.body.append(a);a.click();a.remove();setTimeout(()=>win.URL.revokeObjectURL(url),1000);
  }
  async function scenario(action){
   if(busy)return;busy=true;
   try{
    if(action==='break'){navigate('overview');message('Перерыв. Бот продолжает работу.');return;}
    if(action==='start'){
     if(!runtime().running){const r=await win.cgamer?.start?.();if(!r?.ok){message(r?.message||'Не удалось запустить бота.');return;}}
     if(!session){session={start:stamp(),baseline:await capture()};persist();}
     navigate('multichat');message('Сеанс начат.');return;
    }
    if(action==='end'){
     if(runtime().running){const r=await win.cgamer?.stop?.();if(!r?.ok){message(r?.message||'Не удалось остановить бота.');return;}}
     if(session){
      const end=await capture(),report={start:session.start,end:stamp(),metrics:totalsBetween(session.baseline?.days,end.days),catches:Math.max(0,end.catches-(Number(session.baseline?.catches)||0))};
      reports.unshift(report);reports=reports.slice(0,20);session=null;persist();renderAnalytics();message('Отчёт сеанса сохранён.');
     }else message('Бот остановлен. Активного отчёта не было.');
    }
   }catch{message('Не удалось выполнить сценарий. Проверь состояние бота.');}finally{busy=false;}
  }
  page.querySelectorAll('[data-studio-scenario]').forEach(b=>b.onclick=()=>void scenario(b.dataset.studioScenario));
  function cards(target,items){
   target.replaceChildren();for(const [label,value] of items){
    const card=d.createElement('article'),title=d.createElement('b'),text=d.createElement('p');title.textContent=label;text.textContent=String(value);card.append(title,text);target.append(card);
   }
  }
  function renderAnalytics(){
   const compare=win.cgamerActivityPeriod?.compare?.(daily(),Number($('studioPeriod').value));
   cards($('studioComparison'),Object.entries(metricLabels).map(([key,label])=>{
    const n=compare?.current?.[key]||0,p=compare?.previous?.[key];return [label,String(n)+(p===undefined?'':' · '+(n-p>=0?'+':'')+(n-p)+' к прошлому периоду')];
   }));
   const list=$('studioReports');list.replaceChildren();
   if(!reports.length)list.textContent='Отчётов пока нет. Начни и заверши сеанс через сценарии.';
   for(const r of reports){
    const row=d.createElement('div'),label=d.createElement('span'),button=d.createElement('button');
    row.className='studio-report-row';label.textContent=displayTime(r.start)+' — '+displayTime(r.end);button.type='button';button.className='btn secondary';button.textContent='Скачать';button.onclick=()=>download(r);row.append(label,button);list.append(row);
   }
  }
  async function refreshAnalytics(){await refreshDays();renderAnalytics();}
  $('studioPeriod').onchange=renderAnalytics;
  function renderFish(){
   const tour=$('studioTournament'),rows=fishing.tournament?.rows||[];
   tour.replaceChildren();const title=d.createElement('p');title.textContent='Неделя с '+(fishing.tournament?.week||'—');tour.append(title);
   for(const [i,p] of rows.entries()){const row=d.createElement('div');row.className='studio-report-row';row.textContent=(i+1)+'. '+p.username+' · '+p.points+' оч. · '+p.catches+' ул.';tour.append(row);}
   if(!rows.length)tour.append(d.createTextNode('Пока нет уловов.'));
   cards($('studioFishDex'),(fishing.fishDex||[]).map(f=>[f.discovered?f.emoji+' '+f.name:'❔ Неизвестная рыба',f.discovered?f.rarity+' · уловов '+f.totalCaught:'Поймай рыбу, чтобы открыть запись.']));
  }
  async function loadFishing(){await fish();renderFish();}
  async function mobileReport(){
   const snapshot=await capture(),today=new Date().toISOString().slice(0,10);
   return {start:today,end:today,metrics:totalsBetween({}, {[today]:snapshot.days[today]||{}}),catches:snapshot.catches,bot:runtime().running?'Работает':'Остановлен',chat:runtime().twitchConnected?'Подключён':'Не подключён'};
  }
  async function renderMobile(){
   const r=await mobileReport();cards($('studioMobilePreview'),[['Бот',runtime().running?'Работает':'Остановлен'],['Чат Twitch',runtime().twitchConnected?'Подключён':'Не подключён'],['Сообщения сегодня',r.metrics.messages],['Всего уловов',r.catches]]);
  }
  $('studioExportMobile').onclick=async()=>download(await mobileReport(),true);
  renderWidgets();renderProfiles();tab('scenarios');
 }
 return {metricLabels,totalsBetween,reportHtml,mobileHtml,mount};
});
