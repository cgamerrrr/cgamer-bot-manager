'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const {preferences}=require('../data-safety');
const dir=path.resolve(__dirname,'../renderer');
test('renderer initializes, quick toggles synchronize, diagnostics and backup work with mocked IPC',async()=>{
 const dom=new JSDOM(fs.readFileSync(path.join(dir,'index.html'),'utf8'),{runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window;w.fetch=async url=>({ok:true,json:async()=>String(url).includes('goodgame.ru/api/4/smiles')?[{name:'panic',img:'https://static.goodgame.ru/smiles/panic.png'}]:[]});
 const settings=preferences({botUsername:'demo_bot',twitchChannel:'demo',timers:[{text:'Example',minutes:2,minMessages:3,activityWindow:5,enabled:true}]});
 let patches=[],backups=0,managerEventCb,metricsCb,platformChatCb,savedSettingsInput=null;const data={managerEvents:[{id:1,type:'connection.changed',time:'2026-12-25T08:00:00.000Z',payload:{state:'connected'}},{id:3,type:'settings.changed',time:'2026-12-25T08:00:30.000Z',payload:{keys:['commandsEnabled','theme'],source:'settings-save'}}],platforms:{eventSubStatus:'ready',youtube:{hasToken:true,chatStatus:'receiving'},kick:{hasToken:true,listenerStatus:'waiting'},goodgame:{status:'receiving'},vk:{hasToken:true}},viewerAnalytics:{trackedViewers:2,activeLast7Days:1,totalMessages:30,topViewers:[{username:'alpha',last7Days:10,totalMessages:20,lastSeen:'2026-12-25T08:00:00.000Z'},{username:'beta',last7Days:5,totalMessages:10,lastSeen:'2026-12-24T08:00:00.000Z'}]},version:require('../package.json').version,status:{running:false,twitchChannel:'demo',botUsername:'demo_bot',connectionState:'stopped'},update:{status:'dev'},settings,metrics:{},dailyStats:{'2026-11-01':{messages:5,participants:3,commands:1,bits:100},'2026-11-02':{messages:7,participants:5,commands:2,bits:200},'2026-12-01':{messages:2,participants:2,commands:1,bits:50}},faults:[],languages:[{code:'ru',name:'Русский'}],logs:[{id:1,time:'2026-12-23T10:00:00Z',level:'info',message:'Сохранённое событие'}],translations:[]};
 const mock={initial:async()=>data,onManagerEvent:cb=>managerEventCb=cb,onMetrics:cb=>metricsCb=cb,onPlatformChat:cb=>platformChatCb=cb,quickSettings:async v=>{patches.push(v);return {ok:true,value:Object.values(v)[0],message:'OK'};},twitchDiagnostic:async()=>({ok:true,result:{token:{ok:true,message:'Токен действителен.',expiresIn:3600},state:'connected',joined:true,latency:42,advice:'OK',checkedAt:new Date().toISOString()}}),settingsBackup:async()=>{backups++;return {ok:true,message:'OK'};},configProfilesSave:async name=>({ok:true,message:'Профиль сохранён.',profiles:{profiles:[{id:'p1',name}],activeId:'p1'}}),configProfilesApply:async()=>({ok:true,message:'Применено.',settings:preferences({botUsername:'stream_bot',twitchChannel:'stream',timers:[{text:'Test',minutes:5,minMessages:0,activityWindow:5,enabled:true}]})}),configProfilesDelete:async()=>({ok:true,message:'Удалено.',profiles:{profiles:[],activeId:''}}),saveCommandModules:async disabledModules=>({ok:true,disabledModules,message:'Модули сохранены.'}),saveSettings:async input=>{savedSettingsInput=input;return {ok:true,message:'Настройки сохранены.',status:{...data.status,botUsername:input.botUsername,twitchChannel:input.twitchChannel}}}};
 w.cgamer=new Proxy(mock,{get:(o,k)=>o[k]||(()=>{})});
 let csvExports=0,csvBlob=null,csvText='';w.URL.createObjectURL=blob=>{csvExports++;csvBlob=blob;return 'blob:test';};w.URL.revokeObjectURL=()=>{};w.HTMLAnchorElement.prototype.click=function(){};
 const wait=()=>new Promise(r=>setImmediate(r)), $=id=>w.document.getElementById(id);
 try{
  w.eval(fs.readFileSync(path.join(dir,'navigation-search.js'),'utf8'));w.eval(fs.readFileSync(path.join(dir,'activity-period.js'),'utf8'));w.eval(fs.readFileSync(path.join(dir,'chat-view.js'),'utf8'));w.eval(fs.readFileSync(path.join(dir,'app.js'),'utf8'));await wait();
  // Wait for the initial() promise to render viewer analytics before checking its search control.
  await wait();
  // Let the mocked initial() promise finish rendering analytics before querying its controls.
  await wait();
  metricsCb({messages:123,participants:17,commands:9,latency:54});
  $('activityPeriod').value='all';$('activityPeriod').dispatchEvent(new w.Event('change'));
  assert.equal($('activityPeriodSummary').querySelector('strong').textContent,'14');
  assert.match($('activityPeriodStatus').textContent,/Дней с данными: 3/);
  assert.equal($('dashboardMessages').textContent,'123');assert.equal($('dashboardParticipants').textContent,'17');assert.equal($('dashboardCommands').textContent,'9');assert.equal($('dashboardLatency').textContent,'54 мс');
  const viewerSearch=$('viewerAnalytics').querySelector('input[type=search]');assert.ok(viewerSearch);viewerSearch.value='beta';viewerSearch.dispatchEvent(new w.Event('input'));assert.match($('viewerAnalytics').textContent,/beta/);assert.doesNotMatch($('viewerAnalytics').textContent,/alpha/);$('viewerAnalytics').querySelector('button').click();assert.equal(csvExports,1);assert.ok(csvBlob);const csvBytes=await new Promise((resolve,reject)=>{const reader=new w.FileReader();reader.onload=()=>resolve(Buffer.from(reader.result));reader.onerror=()=>reject(reader.error||new Error('CSV read failed'));reader.readAsArrayBuffer(csvBlob);});assert.equal(csvBytes.subarray(0,3).toString('hex'),'efbbbf');csvText=csvBytes.toString('utf8');assert.match(csvText,/\r\n/);assert.match(csvText,/\"beta\"/);
  $('openQuickActions').click();$('quickActionsQuery').value='oauth';$('quickActionsQuery').dispatchEvent(new w.Event('input'));
  assert.match($('quickActionsList').textContent,/OAuth-токен вручную/i);$('quickActionsQuery').value='!рулетка';$('quickActionsQuery').dispatchEvent(new w.Event('input'));await wait();assert.match($('quickActionsList').textContent,/!рулетка/i);$('closeQuickActions').click();
  w.eval(fs.readFileSync(path.join(dir,'ux-enhancements.js'),'utf8'));
  $('openQuickActions').click();$('quickActionsQuery').value='рыбалка';$('quickActionsQuery').dispatchEvent(new w.Event('input'));
  assert.match($('quickActionsList').textContent,/Рыбалка/);
  $('quickActionsQuery').value='аналитика';$('quickActionsQuery').dispatchEvent(new w.Event('input'));
  assert.match($('quickActionsList').textContent,/Аналитика/);
  $('closeQuickActions').click();
  assert.equal($('appVersion').textContent,'Версия '+require('../package.json').version);assert.equal($('quickTranslationEnabled').disabled,false);
  assert.equal($('moduleEconomy').disabled,false);$('moduleEconomy').checked=false;$('moduleEconomy').dispatchEvent(new w.Event('change'));await wait();assert.match($('commandModulesStatus').textContent,/Модули сохранены/);
  $('scheduleAction').value='stop';$('scheduleTime').value='08:15';$('scheduleDays').querySelector('input[value="1"]').checked=true;$('scheduleDays').querySelector('input[value="3"]').checked=true;$('addSchedule').click();
  assert.match($('scheduleList').textContent,/Остановка · 08:15/);assert.match($('scheduleList').textContent,/Пн, Ср/);
  $('saveAutomation').click();await wait();assert.equal(savedSettingsInput.schedules.length,1);assert.deepEqual(Array.from(savedSettingsInput.schedules[0].days),[1,3]);assert.equal(savedSettingsInput.schedules[0].action,'stop');
  $('twitchChannel').value='cgamer__';$('saveSettings').click();await wait();assert.equal($('channelBadge').textContent,'● cgamer__');assert.equal($('channelName').textContent,'cgamer__');

  $('configProfileName').value='Стрим';$('saveConfigProfile').click();await wait();assert.equal($('configProfileSelect').value,'p1');
  $('applyConfigProfile').click();await wait();assert.equal($('botUsername').value,'stream_bot');assert.equal($('twitchChannel').value,'stream');assert.equal($('channelBadge').textContent,'● stream');
  w.confirm=()=>true;$('deleteConfigProfile').click();await wait();assert.equal($('configProfileSelect').value,'');

  const commandGrid=$('commandGrid');for(const command of ['!повезет','!рулетка','!удача','!дуэль'])assert.ok(commandGrid.querySelector(`[data-command="${command}"]`),`missing ${command} in Commands UI`);
  w.showPage('events');
  assert.match($('managerEventFeed').textContent,/connected/);
  assert.match($('managerEventFeed').textContent,/Изменены настройки/);
  managerEventCb({id:2,type:'chat.message',time:'2026-12-25T08:01:00.000Z',payload:{username:'viewer',text:'hello'}});
  assert.match($('managerEventFeed').textContent,/viewer: hello/);
  $('managerEventFilter').value='all';$('managerEventFilter').dispatchEvent(new w.Event('change'));
  $('managerEventCategory').value='settings';$('managerEventCategory').dispatchEvent(new w.Event('change'));assert.match($('managerEventFeed').textContent,/Изменены настройки/);assert.doesNotMatch($('managerEventFeed').textContent,/connected/);
   $('managerEventCategory').value='all';$('managerEventCategory').dispatchEvent(new w.Event('change'));
  assert.match($('managerEventFeed').textContent,/connected/);
  $('clearManagerEvents').click();assert.match($('managerEventFeed').textContent,/Нет событий/);
  managerEventCb({id:4,type:'connection.changed',time:'2026-12-25T08:02:00.000Z',payload:{state:'disconnected'}});
  assert.equal($('managerEventUnreadCount').textContent,'Непрочитано: 1');
  $('managerEventUnreadOnly').checked=true;$('managerEventUnreadOnly').dispatchEvent(new w.Event('change'));
  assert.match($('managerEventFeed').textContent,/disconnected/);
  $('managerEventFeed').querySelector('[data-event-id="4"]').click();
  assert.equal($('managerEventUnreadCount').textContent,'Непрочитано: 0');
  assert.match($('managerEventFeed').textContent,/Нет событий/);
  $('managerEventUnreadOnly').checked=false;$('managerEventUnreadOnly').dispatchEvent(new w.Event('change'));
  managerEventCb({id:5,type:'twitch.follow',time:'2026-12-25T08:03:00.000Z',payload:{username:'newviewer'}});
  $('managerEventMarkAllRead').click();assert.equal($('managerEventUnreadCount').textContent,'Непрочитано: 0');

  $('quickTranslationEnabled').click();await wait();
  assert.equal(patches.length,1);assert.equal(patches[0].translationEnabled,true);assert.equal($('translationEnabled').checked,true);assert.match($('translationStatus').textContent,/включён/);
  $('quickCommandsEnabled').click();await wait();assert.equal(patches[1].commandsEnabled,false);
  $('runDiagnostic').click();await wait();assert.match($('diagnosticResult').textContent,/42 мс/);assert.match($('diagnosticResult').textContent,/GoodGame/);assert.match($('diagnosticResult').textContent,/Twitch EventSub · подключён/);assert.match($('diagnosticResult').textContent,/YouTube · чат активен/);assert.match($('diagnosticResult').textContent,/Kick · ожидание событий/);assert.match($('diagnosticResult').textContent,/GoodGame · публичный чат активен/);assert.match($('diagnosticResult').textContent,/VK Видео Live · API-токен сохранён/);assert.match($('diagnosticResult').textContent,/только чтение/);
  $('settingsBackup').click();await wait();assert.equal(backups,1);
  assert.equal(w.document.querySelector('[data-field=activityWindow]').value,'5');
  assert.match($('monthlyStats').textContent,/ноябрь 2026/i);assert.match($('monthlyStats').textContent,/12/);assert.match($('monthlyStats').textContent,/300/);assert.match($('monthlyAnalyticsCharts').textContent,/Сообщения за месяц/);
  w.showPage('multichat');
  platformChatCb({id:1,platform:'twitch',username:'alpha',text:'hello from twitch',channel:'demo',time:'2026-12-25T08:00:00.000Z'});
  platformChatCb({id:2,platform:'kick',username:'beta',text:'hello from kick',channel:'other',time:'2026-12-25T08:01:00.000Z'});
  assert.equal($('multiChatChannelFilter').options.length,3);$('multiChatChannelFilter').value='twitch|demo';$('multiChatChannelFilter').dispatchEvent(new w.Event('change'));
  assert.equal($('multiChatVisible').textContent,'1');assert.match($('multiChatFeed').textContent,/hello from twitch/);assert.doesNotMatch($('multiChatFeed').textContent,/hello from kick/);
  $('resetMultiChatFilters').click();assert.equal($('multiChatVisible').textContent,'2');

  w.showPage('logs');
  assert.match($('allLogs').textContent,/Сохранённое событие/);
  $('clearLogs').click();assert.doesNotMatch($('allLogs').textContent,/Сохранённое событие/);
 }finally{w.close();}
});

test('platform dashboard and multichat: account actions, filters, text-safe rendering and logout',async()=>{
 const dom=new JSDOM(fs.readFileSync(path.join(dir,'index.html'),'utf8'),{runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window;w.fetch=async url=>({ok:true,json:async()=>String(url).includes('goodgame.ru/api/4/smiles')?[{name:'panic',img:'https://static.goodgame.ru/smiles/panic.png'}]:[]});
 const settings={...preferences({botUsername:'demo',twitchChannel:'demo'}),hasToken:true};
 const state={twitch:{hasToken:true,username:'demo'},kick:{hasToken:true,username:'kick_demo',targetId:123,listenerStatus:'waiting'},vk:{hasToken:false}};
 const data={version:require('../package.json').version,status:{running:false,twitchChannel:'demo',botUsername:'demo',connectionState:'stopped'},update:{status:'dev'},settings,metrics:{},faults:[],languages:[{code:'ru',name:'Русский'}],logs:[],translations:[],platforms:state,platformChat:[{id:1,platform:'twitch',username:'test',text:'hello',time:new Date().toISOString()}]};
 let stateCb,chatCb,clearCb,logoutCb;const calls=[];
 const mock={initial:async()=>data,onPlatformState:cb=>stateCb=cb,onPlatformChat:cb=>chatCb=cb,onPlatformChatClear:cb=>clearCb=cb,onTwitchSignedOut:cb=>logoutCb=cb,
  kickSend:async text=>{calls.push(text);return {ok:true,message:'OK'};},
  platformLogout:async platform=>{calls.push(platform);stateCb({...state,twitch:{hasToken:false}});clearCb('twitch');logoutCb();return {ok:true,message:'OK'};}};
 w.cgamer=new Proxy(mock,{get:(o,k)=>o[k]||(()=>{})});
 const $=id=>w.document.getElementById(id),wait=()=>new Promise(r=>setImmediate(r));
 try{
  w.eval(fs.readFileSync(path.join(dir,'navigation-search.js'),'utf8'));w.eval(fs.readFileSync(path.join(dir,'activity-period.js'),'utf8'));w.eval(fs.readFileSync(path.join(dir,'chat-view.js'),'utf8'));w.eval(fs.readFileSync(path.join(dir,'app.js'),'utf8'));await wait();
  assert.equal($('twitchLogout').disabled,false);assert.equal($('kickSubscribe').disabled,false);assert.equal($('vkLogout').disabled,true);
  w.showPage('multichat');
  chatCb({id:2,platform:'kick',username:'viewer',text:'<img src=x onerror=alert(1)>',time:new Date().toISOString()});
  assert.equal($('multiChatFeed').querySelectorAll('img').length,0);
  assert.match($('multiChatFeed').textContent,/<img src=x/);
  $('platformFilter').value='kick';$('platformFilter').dispatchEvent(new w.Event('change'));
  assert.doesNotMatch($('multiChatFeed').textContent,/hello/);
  $('platformFilter').value='all';$('platformFilter').dispatchEvent(new w.Event('change'));
  $('multiChatAuthor').value='view';$('multiChatAuthor').dispatchEvent(new w.Event('input'));
  assert.match($('multiChatFeed').textContent,/viewer/);assert.doesNotMatch($('multiChatFeed').textContent,/test/);
  $('multiChatAuthor').value='';$('multiChatAuthor').dispatchEvent(new w.Event('input'));
  $('multiChatQuery').value='hello';$('multiChatQuery').dispatchEvent(new w.Event('input'));
  assert.match($('multiChatFeed').textContent,/hello/);assert.doesNotMatch($('multiChatFeed').textContent,/<img src=x/);
  $('multiChatQuery').value='';$('multiChatQuery').dispatchEvent(new w.Event('input'));
  chatCb({id:3,platform:'twitch',username:'mod_viewer',text:'Kappa hello',channel:'demo',time:new Date().toISOString(),twitchEmotes:[{id:'25',start:0,end:4}],twitchBadges:[{name:'moderator',version:'1'}]});
  assert.equal($('multiChatFeed').querySelectorAll('img.twitch-native-emote').length,1);
  assert.equal($('multiChatFeed').querySelector('.twitch-badge-moderator')?.textContent,'🛡');
  chatCb({id:4,platform:'goodgame',username:'gg_viewer',text:':panic:',channel:'42',time:new Date().toISOString()});
  const goodgameEmote=[...$('multiChatFeed').querySelectorAll('img.multi-chat-emote')].find(img=>img.getAttribute('src')==='https://static.goodgame.ru/smiles/panic.png');
  assert.ok(goodgameEmote,'GoodGame :panic: emote should render in the chat');
  $('kickOutgoing').value='hi';$('kickSend').click();await wait();assert.equal(calls[0],'hi');assert.equal($('kickOutgoing').value,'');
  $('oauth').value='old-token';$('twitchLogout').click();await wait();assert.equal(calls[1],'twitch');assert.equal($('twitchLogout').disabled,true);assert.equal($('oauth').value,'');
  $('platformFilter').value='all';$('platformFilter').dispatchEvent(new w.Event('change'));assert.doesNotMatch($('multiChatFeed').textContent,/hello/);
 }finally{w.close();}
});


test('responsive UI stylesheet keeps desktop and compact layouts constrained',()=>{
 const css=fs.readFileSync(path.join(dir,'polish.css'),'utf8');
 assert.match(css,/grid-template-columns:\s*264px\s+minmax\(0,1fr\)/);
 assert.match(css,/\.app-shell\{display:grid!important;flex:none!important;flex-flow:initial!important/);
 assert.match(css,/\.sidebar\{position:relative!important;top:auto!important;grid-column:1!important/);
 assert.match(css,/\.sidebar nav\{display:flex!important;flex-flow:row nowrap!important/);

 assert.match(css,/@media\s*\(max-width:\s*820px\)/);
 assert.match(css,/@media\s*\(max-width:\s*600px\)/);
 assert.match(css,/overscroll-behavior-x:\s*contain/);
 assert.match(css,/button:focus-visible/);
 assert.match(css,/grid-template-columns:\s*minmax\(0,1fr\)/);
});
