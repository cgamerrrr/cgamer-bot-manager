'use strict';
const { app, BrowserWindow, Tray, Menu, screen, ipcMain, nativeImage, safeStorage, dialog, Notification, shell, clipboard, globalShortcut } = require('electron');
const axios=require('axios');
const {createPlatformAccounts,normalChat,channelName}=require('./platform-accounts');
const {normalizeAutomation}=require('./automation');
const {preferences,redact,readJson,atomicJson,validateProfiles,exportPreferences,importPreferences}=require('./data-safety');
const {quickPatch,safePreferences,backupSettings,loadLogs,saveLogs,diagnosis,restoreProfiles}=require('./manager-resilience');
const {validateTwitchToken}=require('./token-check');
const {validateGoodGameToken}=require('./goodgame-oauth');
const {createProviderRequester}=require('./translation-providers');
const { spawn } = require('child_process');
const { autoUpdater } = require('electron-updater');
const fs = require('fs');
const path = require('path');
const readline = require('node:readline');
const { LANGUAGES, normalizeTranslationSettings } = require('./translation-config');
const { normalizeRuntime, COMMAND_GROUPS, COMMAND_MODULES }=require('./runtime-config');
const { normalizeProfiles, normalizeSchedule, dueSchedules }=require('./manager-features');
const { normalizeProvider, endpoint }=require('./translation-providers');
const { createUpdateController } = require('./update-controller');
const { createEventBus } = require('./event-bus');
const { createDiagnosticGitHub } = require('./diagnostic-github');
const { normalizeTwitchEvent } = require('./twitch-events');
const { createFishingStore } = require('./fishing-store');
const { createFishingQueueStore } = require('./fishing-queue-store');
const { createObsServer } = require('./fishing-game/obs-server');
const { normalizeFishingSettings, isFishingReward, isFishingJoinCommand } = require('./fishing-settings');
const { recordMetricSample, recordTwitchEvent, readDailyStats, toCsv } = require('./stream-statistics');
const { recordViewerMessage, readViewerActivity, flushViewerActivity } = require('./viewer-analytics');
const { createChannelRegistry } = require('./channel-registry');
const { createChannelConnections } = require('./channel-connections');
const { createChannelCredentials } = require('./channel-credentials');
const { createYouTubeAccounts } = require('./youtube-accounts');
const { createGoodGameChat } = require('./goodgame-chat');
const normalizeGoodGameChannelId = value => /^[1-9]\d{0,11}$/.test(String(value ?? '').trim()) ? String(value).trim() : '';
const { createUnifiedChatStore } = require('./unified-chat');
const { createPlatformRuntime } = require('./platform-runtime');
const { createTwitchChannelAdapter } = require('./channel-twitch-adapter');
const tmi = require('tmi.js');
const TWITCH_CLIENT_ID = 'jfyzw9dhqkylp02jke4fijxvrcglej';
let deviceAuthBusy = false, oauthRotationTimer = null;

let lastDiagnosticScreenshotPath = null;
const diagnosticScreenshotPaths = [];
let lastDiagnosticLayoutPath = null;
let lastDiagnosticReportPath = null, lastDiagnosticJsonPath = null;
let win = null;
let fishingWindow = null;
let fishingWindowPinned = true;
let pendingFishingEvents = [];
let pendingFishingChats = [];
let fishingQueueSnapshot = [];
let tray = null;
let bot = null;
let restartTimer = null;
let restartAttempt = 0;
let quitting = false;
let stoppingByUser = false;
let backupTimer = null, scheduleTimer = null;
let twitchWasDisconnected = false;
let twitchConnected = false;
let connectionState='stopped';
let eventSubStatus='stopped';
let connectionDetail={};
let logId=0, logTimer=null, logWriteWarned=false, roomJoined=false, activeConnectionSettings=null, lastDiagnosticAt=0, diagnosticBusy=false;
let metrics={}, lastMetricSample=null, connectionSince=null, faults=[], lastTest=0, secretValues=[], quitReady=false, exitPromise=null;
let completeShutdown=null;
const managerEvents=createEventBus({maxHistory:500});
function safeManagerEvent(event){
 try{const safe=JSON.parse(redact(JSON.stringify(event),secretValues));return JSON.stringify(safe).length<=24000?safe:null;}catch{return null;}
}
function flushManagerEvents(){
 clearTimeout(managerEventTimer);managerEventTimer=null;
 try{const history=managerEvents.getHistory().map(safeManagerEvent).filter(Boolean);atomicJson(managerEventPath,{format:'cgamer-manager-events',schema:1,events:history});managerEventWriteWarned=false;}
 catch{if(!managerEventWriteWarned){managerEventWriteWarned=true;log('warn','Не удалось сохранить историю центра событий. Проверь доступное место и права записи.');}}
}
function queueManagerEvents(){if(managerEventTimer===null)managerEventTimer=setTimeout(flushManagerEvents,1200);}
function restoreManagerEvents(){
 try{if(!fs.existsSync(managerEventPath))return;const saved=readJson(managerEventPath,12*1024*1024);if(saved?.format!=='cgamer-manager-events'||saved.schema!==1||!Array.isArray(saved.events))return;managerEvents.restore(saved.events.map(item=>safeManagerEvent(item)).filter(Boolean));}
 catch{log('warn','Не удалось восстановить историю центра событий; будет создана новая история.');}
}
function emitManagerEvent(type,payload={}){
 if(studioPro&&['twitch.follow','twitch.subscription','twitch.resubscription','twitch.subscription.gift','twitch.subscription.gift-bomb','twitch.cheer','twitch.raid'].includes(type))
  recordStudioEvent(type,payload);
 const event=managerEvents.publish(type,payload);queueManagerEvents();
 if(['twitch.follow','twitch.subscription','twitch.resubscription','twitch.cheer','twitch.raid'].includes(type))fishingObs.alert(type,payload);
 if(win&&!win.isDestroyed())win.webContents.send('manager-event',event);
 return event;
}
const faultPath=()=>path.join(dataDir,'fault-history.json');
const sendMetrics=()=>{const snapshot={...metrics,connectionSince};if(win&&!win.isDestroyed())win.webContents.send('metrics',snapshot);emitManagerEvent('metrics.updated',snapshot);};
function recordFault(kind){faults.push({time:new Date().toISOString(),kind});faults=faults.slice(-100);try{atomicJson(faultPath(),faults);}catch{}}

let stoppingTimer;
const notificationTimes = new Map();
let logBuffer = [];
let translationBuffer = [];
let translationId = 0;
const MAX_TRANSLATION_LINES = 200;
const MAX_LOG_LINES = 2000;
const BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
const MAX_AUTO_BACKUPS = 7;

const dataDir = app.getPath('userData');
let studioPro=null,studioOverlay=null,studioTimer=null,studioObsSeenLive=false,studioClipAt=0;
let studioCompactWindow=null,studioPollBusy=false,studioStopped=false,studioAutoSession=null;
const studioDonationKeyFile=path.join(dataDir,'studio-donation-key.bin');
function getStudioDonationKey(){
 if(!safeStorage.isEncryptionAvailable())throw Error('Защищённое хранилище недоступно.');
 if(fs.existsSync(studioDonationKeyFile))return safeStorage.decryptString(fs.readFileSync(studioDonationKeyFile));
 const key=require('node:crypto').randomBytes(32).toString('base64url');
 fs.writeFileSync(studioDonationKeyFile,safeStorage.encryptString(key),{mode:0o600});return key;
}
const studioObs=require('./obs-control').createObsControl();
const studioOverlayService=require('./studio-overlay').createStudioOverlay;
studioPro=require('./studio-pro').createStudioPro({
 load:()=>{try{return readJson(path.join(dataDir,'studio-pro.json'));}catch{return null;}},
 save:state=>atomicJson(path.join(dataDir,'studio-pro.json'),state),
 notify:body=>notify('Календарь эфиров',body,'studio-calendar-'+body)
});
const studioGames=require('./studio-games').createStudioGames({
 load:()=>{try{return readJson(path.join(dataDir,'studio-games.json'));}catch{return null;}},
 save:state=>atomicJson(path.join(dataDir,'studio-games.json'),state)
});
const viewerHistory = require('./viewer-history').createViewerHistory(path.join(dataDir, 'viewer-history.json'));
const fishingStore = createFishingStore({file:path.join(dataDir,'fishing-game.json')});
const fishingObs=createObsServer({directory:path.join(__dirname,'fishing-game'),onClient:()=>checkMonthlyFishing()});
const fishingChatRoutes=new Map();
let monthlyFishingTimer=null;
function showMonthlyFishing(rows,period){
 const title='ТОП ЗА МЕСЯЦ · '+period,duration=20000;
 fishingObs.top(rows,{title,duration});
 if(fishingWindow&&!fishingWindow.isDestroyed())fishingWindow.webContents.send('fishing-top-show',{rows,title,duration});
}
function checkMonthlyFishing(){
 const info=fishingStore.monthlyStatus();
 if(!info.enabled||info.announced===info.previous||!info.previousRows.length)return;
 if(!fishingObs.hasClients()&&!(fishingWindow&&!fishingWindow.isDestroyed()&&fishingWindow.isVisible()&&!fishingWindow.isMinimized()))return;
 const saved=fishingStore.markMonthlyAnnounced(info.previous);
 if(saved.ok)showMonthlyFishing(info.previousRows,info.previous);
}
const fishingQueueStore=createFishingQueueStore({file:path.join(dataDir,'fishing-queue.json')});
fishingQueueSnapshot=fishingQueueStore.load();
let fishingQueueWriteWarned=false;
const {clampBounds,defaultBounds}=require('./fishing-game/widget-bounds');
const widgetPath=path.join(dataDir,'fishing-widget.json');
let widgetState=(()=>{try{const v=readJson(widgetPath);return {enabled:v.enabled===true,locked:v.locked===true,bounds:v.bounds||null};}catch{return {enabled:false,locked:false,bounds:null};}})();
let widgetSaveTimer=null;
function saveWidget(){clearTimeout(widgetSaveTimer);try{atomicJson(widgetPath,widgetState);}catch{log('warn','Не удалось сохранить положение виджета рыбалки.');}}
function widgetAreas(){return screen.getAllDisplays().map(d=>d.workArea);}
function widgetSnapshot(){return {...widgetState,pinned:fishingWindowPinned,bounds:fishingWindow&&!fishingWindow.isDestroyed()&&widgetState.enabled?fishingWindow.getBounds():widgetState.bounds};}
function publishWidget(){const state=widgetSnapshot();for(const w of [win,fishingWindow])if(w&&!w.isDestroyed())w.webContents.send('fishing-widget-updated',state);}
function applyWidget(){
 if(!fishingWindow||fishingWindow.isDestroyed())return;
 const w=fishingWindow;
 w.setIgnoreMouseEvents(false);
 w.setMinimumSize(widgetState.enabled?320:760,widgetState.enabled?200:480);
 w.setAlwaysOnTop(widgetState.enabled||fishingWindowPinned,'floating');
 w.setSkipTaskbar(widgetState.enabled);
 if(widgetState.enabled)w.setBounds(clampBounds(widgetState.bounds||defaultBounds(screen.getPrimaryDisplay().workArea),widgetAreas()));
 else {w.setSize(1280,720);w.center();}
 if(widgetState.enabled&&widgetState.locked)w.setIgnoreMouseEvents(true,{forward:true});
 publishWidget();
}
const fishingSettingsPath=path.join(dataDir,'fishing-settings.json');
let fishingSettings=(()=>{try{return normalizeFishingSettings(readJson(fishingSettingsPath));}catch{return normalizeFishingSettings();}})();
fishingStore.setFishCatalog(fishingSettings.fishCatalog);
try{atomicJson(fishingSettingsPath,fishingSettings);}catch{log('warn','Не удалось сохранить настройки рыбалки по умолчанию.');}
const diagnosticGitHub = createDiagnosticGitHub({ axios, safeStorage, dataDir, openExternal: url => shell.openExternal(url) });
const channelRegistry = createChannelRegistry({ file: path.join(dataDir, 'channels.json') });
const journalPath=path.join(dataDir,'events.json');
const managerEventPath=path.join(dataDir,'manager-events.json');
let managerEventTimer=null,managerEventWriteWarned=false;
const configPath = path.join(dataDir, 'settings.json');
const profilesPath = path.join(dataDir, 'fish_data.json');
const configProfilesPath = path.join(dataDir, 'configuration-profiles.json');
let settings = {oauthEncrypted:'',oauthRefreshEncrypted:'',eventsubOAuthEncrypted:'',eventsubOAuthRefreshEncrypted:'',eventsubAccounts:[],activeEventSubUsername:'',providerKeys:{},...preferences()};
let twitchSigningOut=false, platformAccounts=null, youtubeAccounts=null, goodGameChat=null, platformRuntime=null, channelConnections=null, channelCredentials=null, chatBuffer=[], chatId=0, viewerAnalyticsTimer=null;
let twitchPlatformSendSequence=0;
const pendingTwitchPlatformSends=new Map();
const unifiedChat=createUnifiedChatStore({limit:300});
function publishChat(platform,row){
 const entry=normalChat(platform,row);if(!entry)return;
 studioPro?.activity();
 if(platform==='twitch')viewerHistory.recordMessage(entry.channel,entry.username,Date.parse(entry.time)||Date.now());
 if(platform==='twitch'&&entry.username){try{const file=path.join(dataDir,'viewer-analytics.json');recordViewerMessage(file,entry.username);if(!viewerAnalyticsTimer){viewerAnalyticsTimer=setTimeout(()=>{viewerAnalyticsTimer=null;try{emitManagerEvent('viewer.analytics.updated',readViewerActivity(file));}catch{log('warn','Не удалось обновить аналитику активности зрителей.');}},2000);viewerAnalyticsTimer.unref?.();}}catch{log('warn','Не удалось сохранить аналитику активности зрителей.');}}
 const safe=unifiedChat.add({...entry,username:redact(entry.username,secretValues),text:redact(entry.text,secretValues),channel:redact(entry.channel,secretValues)});if(!safe)return;
 chatId=safe.id;chatBuffer=unifiedChat.list();
 const command=safe.text.trim().split(/\s+/,1)[0].toLocaleLowerCase('ru-RU');
 if(fishingSettings.enableChatCommands&&['!топрыбаки','!fishtop'].includes(command)){
  const rows=fishingStore.getStats().leaderboard;fishingObs.top(rows);
  if(fishingWindow&&!fishingWindow.isDestroyed())fishingWindow.webContents.send('fishing-top-show',rows);
 }
 if(fishingSettings.enableChatCommands&&isFishingJoinCommand(safe.text,fishingSettings)){
  const key=platform+':'+safe.username.slice(0,24).toLocaleLowerCase('ru-RU');
  fishingChatRoutes.set(key,typeof row?.connectionId==='string'?row.connectionId:platform+':primary');
  if(fishingChatRoutes.size>1000)fishingChatRoutes.delete(fishingChatRoutes.keys().next().value);
 }
 if(win&&!win.isDestroyed())win.webContents.send('platform-chat',safe);
 deliverFishingChat(safe);
 emitManagerEvent('chat.message',safe);
}
function deliverFishingChat(entry){
 const join=fishingSettings.enableChatCommands&&isFishingJoinCommand(entry.text,fishingSettings);
 if(!fishingWindow||fishingWindow.isDestroyed()){
  if(!join)return;
  pendingFishingChats.push(entry);pendingFishingChats=pendingFishingChats.slice(-100);
  openFishingOverlay({background:true});return;
 }
 if(fishingWindow.webContents.isLoading()){
  pendingFishingChats.push(entry);pendingFishingChats=pendingFishingChats.slice(-100);return;
 }
 fishingWindow.webContents.send('fishing-chat',entry);
}
function failPendingTwitchPlatformSends(){
 for(const [requestId,finish] of pendingTwitchPlatformSends){pendingTwitchPlatformSends.delete(requestId);finish(false);}
}
function requestTwitchPlatformSend(text){
 const child=bot,message=String(text||'').slice(0,500);
 if(!child?.connected||!message)return Promise.resolve({ok:false,message:'Чат Twitch недоступен.'});
 const requestId=String(++twitchPlatformSendSequence);
 return new Promise(resolve=>{
  const timer=setTimeout(()=>{pendingTwitchPlatformSends.delete(requestId);resolve({ok:false,message:'Истекло время ожидания отправки в Twitch.'});},15000);timer.unref?.();
  pendingTwitchPlatformSends.set(requestId,ok=>{clearTimeout(timer);resolve(ok?{ok:true}:{ok:false,message:'Не удалось отправить сообщение в Twitch.'});});
  child.send({type:'twitch-platform-send',requestId,text:message},error=>{if(error){const finish=pendingTwitchPlatformSends.get(requestId);if(finish){pendingTwitchPlatformSends.delete(requestId);finish(false);}}});
 });
}
function platformSnapshot(){const credentials=channelCredentials?.list()||[];return {channelCredentials:credentials,twitch:{hasToken:!!settings.oauthEncrypted,username:settings.botUsername,channel:settings.twitchChannel,eventSubHasToken:!!settings.eventsubOAuthEncrypted,eventSubUsername:settings.activeEventSubUsername||settings.twitchChannel,eventSubAccounts:eventSubAccountNames(),eventSubStatus},...platformAccounts?.snapshot(),youtube:youtubeAccounts?.snapshot(),goodgame:goodGameChat?.snapshot(),connections:platformRuntime?.snapshot()||[],channels:(channelConnections?.snapshot()||channelRegistry.list()).map(channel=>{const hasCredential=credentials.some(item=>item.connectionId===channel.id);const credentialRequired=channel.platform!=='goodgame';const connectable=channel.connectable&&(!credentialRequired||hasCredential);return {...channel,hasCredential,connectable,reason:!connectable&&channel.connectable&&credentialRequired?'Сохрани токен авторизации этого аккаунта, чтобы подключить канал.':channel.reason};})};}
function publishPlatforms(){const snapshot=platformSnapshot();if(win&&!win.isDestroyed())win.webContents.send('platform-state',snapshot);emitManagerEvent('platforms.changed',snapshot);}
function publishIncomingChat(entry){
 const id=entry?.connectionId||entry?.platform+':primary';
 if(platformRuntime){platformRuntime.publish(id,entry);return;}
 publishChat(entry?.platform,entry);
}
function clearPlatformChat(platform){unifiedChat.clear(platform);chatBuffer=unifiedChat.list();if(win&&!win.isDestroyed())win.webContents.send('platform-chat-clear',platform);
 emitManagerEvent('chat.cleared',{platform});}


function flushJournal(){
 clearTimeout(logTimer);logTimer=null;
 try{saveLogs(journalPath,logBuffer,secretValues);logWriteWarned=false;}
 catch{if(!logWriteWarned){logWriteWarned=true;const entry={id:++logId,time:new Date().toISOString(),level:'warn',message:'Не удалось сохранить журнал на диск. Проверь доступное место и права записи.'};logBuffer.push(entry);logBuffer=logBuffer.slice(-MAX_LOG_LINES);if(win&&!win.isDestroyed())win.webContents.send('log-entry',entry);}}
}
function queueJournal(){if(logTimer===null)logTimer=setTimeout(flushJournal,1000);}
function log(level, message) {
  const text=redact(message,secretValues).slice(0,2000);
  const entry = { id:++logId,time:new Date().toISOString(),level,message:text };
  logBuffer.push(entry);
  if(logBuffer.length>MAX_LOG_LINES)logBuffer.shift();
  queueJournal();
  if(win&&!win.isDestroyed())win.webContents.send('log-entry',entry);
  emitManagerEvent('log.created',entry);
  if(studioPro&&level==='error'){
   const advice=require('./studio-pro').faultAdvice(text);
   recordStudioEvent('fault',{detail:advice});notify('Сбой CGamer',advice,'studio-fault-'+advice);
  }
  if(level==='error'&&/критическая ошибка|ошибка запуска процесса/i.test(text))notify('Ошибка CGamer Bot',text,'bot-error');
}
function handleConnection(state,detail={}){
  const previous=connectionState;
  connectionState=state;connectionDetail=detail;
  emitManagerEvent('connection.changed',{state});
  if(state==='connected'&&previous!=='connected')connectionSince=Date.now();
  if(state!=='connected'){connectionSince=null;roomJoined=false;}
  if(state==='auth-error'||(state==='disconnected'&&previous==='connected'))recordFault(state);
  sendMetrics();
  twitchConnected=state==='connected';
  if(state==='connected'&&twitchWasDisconnected)notify('Twitch подключён','Связь восстановлена.');
  if(state==='disconnected'&&previous==='connected'){twitchWasDisconnected=true;notify('Потеряно подключение Twitch','Смотри состояние соединения в менеджере.');}
  if(state==='connected')twitchWasDisconnected=false;
  if(state==='auth-error')notify('Ошибка авторизации Twitch','Открой настройки и запусти проверку токена для подробной диагностики.');
  if(platformRuntime){
    const twitch=platformRuntime.snapshot().find(item=>item.id==='twitch:primary');
    if(state==='connected'&&twitch?.status!=='connected'&&twitch?.status!=='connecting')void platformRuntime.connect('twitch:primary',{channel:settings.twitchChannel});
    else if(state!=='connected'&&(twitch?.status==='connected'||twitch?.status==='connecting'))void platformRuntime.disconnect('twitch:primary');
  }
  sendStatus();
}
function notify(title, body, key = title) {
  if (!settings.notificationsEnabled || !Notification.isSupported()) return;
  const now = Date.now();
  if (now - (notificationTimes.get(key) || 0) < 60_000) return;
  notificationTimes.set(key, now);
  try { new Notification({ title, body, silent: true }).show(); } catch (e) { log('warn', `Не удалось показать уведомление Windows: ${e.message}`); }
}
function createAutomaticBackup() {
  try {
    if (!fs.existsSync(profilesPath)) return false;
    const backupDir = path.join(dataDir, 'backups');
    fs.mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const destination = path.join(backupDir, `fish_data-${stamp}.json`);
    atomicJson(destination,validateProfiles(readJson(profilesPath)));
    const backups = fs.readdirSync(backupDir)
      .filter(name => /^fish_data-.*\.json$/.test(name))
      .map(name => ({ name, time: fs.statSync(path.join(backupDir, name)).mtimeMs }))
      .sort((a, b) => b.time - a.time);
    for (const old of backups.slice(MAX_AUTO_BACKUPS)) fs.unlinkSync(path.join(backupDir, old.name));
    log('info', `Автоматическая резервная копия создана: ${path.basename(destination)}`);
    return true;
  } catch (e) {
    log('error', `Не удалось создать автоматическую резервную копию: ${e.message}`);
    notify('Ошибка резервного копирования', 'Не удалось сохранить проверенную копию профилей.');
    return false;
  }
}
function automaticSettingsBackup(){
 try{backupSettings(dataDir,settings,secretValues);return true;}catch{log('warn','Не удалось создать резервную копию настроек.');return false;}
}
function startBackupSchedule() {
  automaticSettingsBackup();createAutomaticBackup();
  clearInterval(backupTimer);
  backupTimer = setInterval(()=>{automaticSettingsBackup();createAutomaticBackup();}, BACKUP_INTERVAL_MS);
  backupTimer.unref?.();
}
function runAutomationSchedules(now=new Date()){
 const due=dueSchedules(settings.schedules,now);if(!due.length)return;
 const dueById=new Map(due.map(row=>[row.id,row]));
 const previous=settings;
 settings={...settings,schedules:normalizeSchedule(settings.schedules).map(row=>dueById.has(row.id)?{...row,lastRun:dueById.get(row.id).lastRun}:row)};
 try{saveSettings();}catch{settings=previous;log('warn','Не удалось сохранить состояние расписания; действия не запущены.');return;}
 for(const row of due){
  emitManagerEvent('automation.schedule.executed',{id:row.id,action:row.action});
  const action=row.action==='stop'?'остановка':'запуск';
  log('info','Выполняется расписание: '+action+' бота.');
  const operation=row.action==='stop'?stopBot():startBot(true);
  Promise.resolve(operation).then(result=>{if(result?.ok===false)log('warn','Расписание не выполнено: '+String(result.message||'операция отклонена.'));}).catch(()=>log('warn','Не удалось выполнить действие расписания.'));
 }
}
function loadSettings() {
  try {
    if (fs.existsSync(configPath)) settings = { ...settings, ...JSON.parse(fs.readFileSync(configPath, 'utf8')) };
  } catch (e) { log('error', `Не удалось прочитать настройки: ${e.message}`); }
  settings = { ...settings, ...preferences(settings) };
  if(!Array.isArray(settings.eventsubAccounts))settings.eventsubAccounts=[];
  if(!settings.eventsubAccounts.length&&settings.eventsubOAuthEncrypted){const legacyName=String(settings.twitchChannel||'').trim().toLowerCase();if(legacyName)settings.eventsubAccounts=[{username:legacyName,accessEncrypted:settings.eventsubOAuthEncrypted,refreshEncrypted:settings.eventsubOAuthRefreshEncrypted||''}];}
  settings.activeEventSubUsername=String(settings.activeEventSubUsername||settings.eventsubAccounts[0]?.username||'').toLowerCase();
  try{faults=readJson(faultPath()).filter(x=>['auth-error','disconnected','crash'].includes(x.kind)).slice(-100);}catch{faults=[];}
  refreshSecrets();
  restoreManagerEvents();
  for(const name of ['settings-previous.json','settings-before-update.json','settings-before-import.json']){
   const file=path.join(dataDir,name);
   try{if(fs.existsSync(file)){const old=readJson(file);if(old?.format!=='cgamer-preferences')atomicJson(file,safePreferences(old,secretValues));}}catch{log('warn','Не удалось обновить формат старой копии настроек.');}
  }
  try{const previous=loadLogs(journalPath,secretValues);const early=logBuffer;logBuffer=previous;logId=previous.length;for(const entry of early)logBuffer.push({...entry,id:++logId,message:redact(entry.message,secretValues)});logBuffer=logBuffer.slice(-MAX_LOG_LINES);saveLogs(journalPath,logBuffer,secretValues);}
  catch{log('warn','Не удалось прочитать сохранённый журнал.');}
}
function saveSettings() {
  let previous={};
  if(fs.existsSync(configPath)){try{previous=readJson(configPath);atomicJson(path.join(dataDir,'settings-previous.json'),safePreferences(previous,secretValues));}catch{log('warn','Не удалось сохранить предыдущую конфигурацию.');}}
  atomicJson(configPath,settings);
  const sensitive=/(?:oauth|token|secret|password|providerKeys|credential)/i;
  const keys=[...new Set([...Object.keys(previous||{}),...Object.keys(settings||{})])].filter(key=>!sensitive.test(key)&&JSON.stringify(previous?.[key])!==JSON.stringify(settings?.[key])).sort();
  if(keys.length)emitManagerEvent('settings.changed',{keys,source:'settings-save'});
}
function getToken() {
  if (!settings.oauthEncrypted) return '';
  try {
    if (!safeStorage.isEncryptionAvailable()) return '';
    return safeStorage.decryptString(Buffer.from(settings.oauthEncrypted, 'base64'));
  } catch (e) { log('error', `Не удалось расшифровать токен Twitch: ${e.message}`); return ''; }
}
function getRefreshToken(){try{return settings.oauthRefreshEncrypted&&safeStorage.isEncryptionAvailable()?safeStorage.decryptString(Buffer.from(settings.oauthRefreshEncrypted,'base64')):'';}catch{return '';}}
function activeEventSubAccount(){return (settings.eventsubAccounts||[]).find(x=>String(x.username||'').toLowerCase()===String(settings.activeEventSubUsername||'').toLowerCase())||null;}
function getEventSubToken(){try{const account=activeEventSubAccount();const encrypted=account?.accessEncrypted||settings.eventsubOAuthEncrypted;return encrypted&&safeStorage.isEncryptionAvailable()?safeStorage.decryptString(Buffer.from(encrypted,'base64')):'';}catch{return '';}}
function getEventSubRefreshToken(){try{const account=activeEventSubAccount();const encrypted=account?.refreshEncrypted||settings.eventsubOAuthRefreshEncrypted;return encrypted&&safeStorage.isEncryptionAvailable()?safeStorage.decryptString(Buffer.from(encrypted,'base64')):'';}catch{return '';}}
function eventSubAccountNames(){return (settings.eventsubAccounts||[]).map(x=>String(x.username||'').toLowerCase()).filter(Boolean);}
function encryptSecret(value){if(!safeStorage.isEncryptionAvailable())throw new Error('Защищённое хранилище недоступно.');return safeStorage.encryptString(String(value)).toString('base64');}
async function refreshTwitchAccessToken(){
 const refresh=getRefreshToken();if(!refresh)return getToken();
 try{const {data}=await axios.post('https://id.twitch.tv/oauth2/token',new URLSearchParams({grant_type:'refresh_token',refresh_token:refresh,client_id:TWITCH_CLIENT_ID}),{timeout:15000,maxRedirects:0,headers:{'Content-Type':'application/x-www-form-urlencoded'}});
 if(!data?.access_token||!data?.refresh_token)throw new Error('Twitch не вернул обновлённые токены.');
 const previous=settings;settings={...settings,oauthEncrypted:encryptSecret('oauth:'+data.access_token),oauthRefreshEncrypted:encryptSecret(data.refresh_token)};
 try{saveSettings();refreshSecrets();}catch(e){settings=previous;throw e;}return getToken();
 }catch(e){log('warn','Не удалось обновить OAuth аккаунта чат-бота. Повтори подключение в настройках.');return ''; }
}
async function refreshEventSubAccessToken(){
 const refresh=getEventSubRefreshToken();if(!refresh)return getEventSubToken();
 try{const {data}=await axios.post('https://id.twitch.tv/oauth2/token',new URLSearchParams({grant_type:'refresh_token',refresh_token:refresh,client_id:TWITCH_CLIENT_ID}),{timeout:15000,maxRedirects:0,headers:{'Content-Type':'application/x-www-form-urlencoded'}});
 if(!data?.access_token||!data?.refresh_token)throw new Error('Twitch не вернул EventSub tokens.');
 const previous=settings;const accessEncrypted=encryptSecret('oauth:'+data.access_token),refreshEncrypted=encryptSecret(data.refresh_token);const username=String(settings.activeEventSubUsername||'').toLowerCase();const accounts=(settings.eventsubAccounts||[]).map(x=>x.username===username?{...x,accessEncrypted,refreshEncrypted}:x);settings={...settings,eventsubAccounts:accounts,eventsubOAuthEncrypted:accessEncrypted,eventsubOAuthRefreshEncrypted:refreshEncrypted};
 try{saveSettings();refreshSecrets();}catch(e){settings=previous;throw e;}return getEventSubToken();
 }catch(e){log('warn','Не удалось обновить OAuth владельца канала для EventSub. Переподключи аккаунт канала.');return ''; }
}
function getProviderKey(provider=settings.translationProvider) {
 try {const key=settings.providerKeys?.[provider];return key&&safeStorage.isEncryptionAvailable()?safeStorage.decryptString(Buffer.from(key,'base64')):'';}catch{return '';}
}
function refreshSecrets(){const token=getToken(),eventToken=getEventSubToken();secretValues=[...new Set([...secretValues,token,token.slice(6),eventToken,eventToken.slice(6),...['mymemory','deepl','libretranslate'].map(getProviderKey)].filter(Boolean))].slice(-30);}
function botFile() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'app.asar.unpacked', 'dist', 'bot.bundle.cjs')
    : path.join(__dirname, 'dist', 'bot.bundle.cjs');
}
function setLoginStartup(enabled) {
  try { app.setLoginItemSettings({ openAtLogin: !!enabled, path: process.execPath, args: settings.startMinimized ? ['--start-minimized'] : [] }); }
  catch (e) { log('error', `Не удалось настроить автозапуск Windows: ${e.message}`); }
}
function botStatus() {
 const labels={stopped:'Бот остановлен',connecting:'Подключение к Twitch…',connected:'Подключён к Twitch',disconnected:'Нет соединения',reconnecting:'Переподключение через '+Math.round((connectionDetail.delay||0)/1000)+' сек. · попытка '+(connectionDetail.attempt||1),'auth-error':'Ошибка авторизации — проверь токен в настройках',stopping:'Остановка…'};
 return {running:!!bot&&bot.exitCode===null,pid:bot?.pid||null,autoStartBot:settings.autoStartBot,twitchConnected,twitchState:labels[connectionState]||labels.stopped,connectionState,botUsername:settings.botUsername,twitchChannel:settings.twitchChannel};
}
async function startBot(isAutomaticRestart = false, tokenAlreadyRotated = false) {
  if(twitchSigningOut||quitting)return {ok:false,message:'Подожди завершения выхода или закрытия.'};
  if (bot && bot.exitCode === null) return { ok: true, message: bot.killed ? 'Бот завершает остановку. Подожди несколько секунд.' : 'Бот уже работает.' };
  let token = getToken();
  if(getRefreshToken()&&!tokenAlreadyRotated)token=await refreshTwitchAccessToken();
  let eventSubToken=getEventSubToken();
  if(getEventSubRefreshToken()&&!tokenAlreadyRotated)eventSubToken=await refreshEventSubAccessToken();
  if (!token) return { ok: false, message: 'Токен аккаунта чат-бота отсутствует или не удалось его обновить. Подключи cgamer_bot в настройках.' };
  const tokenCheck=await validateTwitchToken(axios,token,settings.botUsername);
  if(!tokenCheck.ok)return {ok:false,message:'Запуск отменён: '+tokenCheck.message};
  const file = botFile();
  if (!fs.existsSync(file)) return { ok: false, message: `Не найден файл бота: ${file}. Сначала собери приложение.` };
  stoppingByUser = false;
  eventSubStatus=eventSubToken?'connecting':'stopped';publishPlatforms();
  clearTimeout(restartTimer);restartTimer=null;
  if (!isAutomaticRestart) restartAttempt = 0;
  twitchConnected = false;
  connectionState='connecting';roomJoined=false;metrics={};lastMetricSample=null;sendMetrics();refreshSecrets();
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', TWITCH_OAUTH: token, TWITCH_EVENTSUB_OAUTH: eventSubToken, TWITCH_EVENTSUB_USERNAME: settings.activeEventSubUsername||settings.twitchChannel, DATA_FILE: profilesPath, PORT: '0', HOST: '127.0.0.1',
    CGAMER_AUTO_TRANSLATE: String(settings.translationEnabled),
    CGAMER_TRANSLATION_TARGET: settings.translationTarget,
    CGAMER_PLATFORM_RUNTIME_BRIDGE:'true',
    CGAMER_RUNTIME:JSON.stringify(normalizeRuntime(settings)),CGAMER_PROVIDER:JSON.stringify(normalizeProvider(settings)),CGAMER_PROVIDER_KEY:getProviderKey(),
    CGAMER_FALLBACK_KEY:getProviderKey(settings.fallbackProvider),CGAMER_AUTOMATION:JSON.stringify(normalizeAutomation(settings)),CGAMER_TRANSLATION:JSON.stringify(normalizeTranslationSettings(settings))
  };
  try {
    const child = spawn(process.execPath, [file], { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
    bot = child;
    clearTimeout(oauthRotationTimer);oauthRotationTimer=null;
    if(getRefreshToken()||getEventSubRefreshToken()){
      oauthRotationTimer=setTimeout(async()=>{
        oauthRotationTimer=null;if(quitting||!bot||bot!==child)return;
        const chatRefresh=getRefreshToken()?await refreshTwitchAccessToken():getToken();
        const eventRefresh=getEventSubRefreshToken()?await refreshEventSubAccessToken():getEventSubToken();
        if(!chatRefresh){log('error','Не удалось обновить OAuth чат-бота. Переподключи cgamer_bot.');return;}
        if(getEventSubRefreshToken()&&!eventRefresh)log('warn','EventSub будет перезапущен без активной авторизации владельца канала.');
        log('info','Проверка и обновление Twitch OAuth завершены; перезапускаю подключения.');
        try{await stopAndWait();stoppingByUser=false;await startBot(true,true);}catch{log('error','Не удалось перезапустить бота после обновления токенов.');}
      },3*60*60*1000);
      oauthRotationTimer.unref?.();
    }
    const startedAt = Date.now();
    activeConnectionSettings={username:settings.botUsername,channel:settings.twitchChannel,token:settings.oauthEncrypted};
    log('info', 'Запуск cgamer_bot…');
    // readline сохраняет UTF-8 и целые строки при разделении stdout на части.
    readline.createInterface({ input: child.stdout }).on('line', line => { if (line) log(/warn|переподключение|отключение от twitch|пауза перевода|лимит переводчика/i.test(line)?'warn':'info', line); });
    readline.createInterface({ input: child.stderr }).on('line', line => {
      if (!line) return;
      const level = require('./renderer/runtime-messages').classify(line);
      if (level !== 'trace') log(level, line);
    });
    child.on('message', message => {
      if(child!==bot)return;
      if(message?.type==='studio-game-request'){
       const commands={studioCollection:'collection',studioShop:'shop',studioBuy:'buy',studioTeam:'team',studioSeason:'season'};
       let reply=null;
       try{if(commands[message.command])reply=studioGames.command(commands[message.command],message.username,message.platform,message.args);}catch{}
       if(child.connected)child.send({type:'studio-game-result',id:String(message.id||''),reply},()=>{});
       return;
      }
      if(message?.type==='viewer-presence'){
       if(!stoppingByUser&&!twitchSigningOut&&Array.isArray(message.usernames))
        viewerHistory.recordPresence(message.channel,message.usernames,message.time);
       return;
      }
      if(message?.type==='viewer-history-request'){
       const requestId=String(message.requestId||'');
       if(/^[0-9]{1,40}$/.test(requestId)&&child.connected)
        child.send({type:'viewer-history-result',requestId,history:viewerHistory.get(message.channel,message.username)},()=>{});
       return;
      }
      if(message?.type==='fishing-stats-request'){if(child.connected)child.send({type:'fishing-stats-updated',stats:fishingStore.getStats()},()=>{});return;}
      if(message?.type==='chat'){if(!stoppingByUser&&!twitchSigningOut)publishChat('twitch',message.entry);return;}
       if(message?.type==='twitch-chat-incoming'){
        if(!stoppingByUser&&!twitchSigningOut&&platformRuntime)platformRuntime.publish('twitch:primary',message.entry);
        return;
       }
       if(message?.type==='twitch-platform-send-result'){
        const requestId=String(message.requestId||'');const finish=pendingTwitchPlatformSends.get(requestId);
        if(finish){pendingTwitchPlatformSends.delete(requestId);finish(message.ok===true);}
        return;
       }
       if(message?.type==='platform-chat-send'){
        const requestId=String(message.requestId||'').slice(0,40);
        const connectionId=String(message.connectionId||'').slice(0,120),text=String(message.text||'').slice(0,500);
        if(!/^[0-9]{1,40}$/.test(requestId))return;
        Promise.resolve(platformRuntime&&connectionId&&text?platformRuntime.send(connectionId,text):{ok:false})
         .then(result=>{if(child===bot&&child.connected)child.send({type:'platform-chat-send-result',requestId,ok:result?.ok===true},()=>{});})
         .catch(()=>{if(child===bot&&child.connected)child.send({type:'platform-chat-send-result',requestId,ok:false},()=>{});});
        return;
       }
      if(message?.type==='twitch-event'){
       const event=normalizeTwitchEvent(message.event?.type,message.event?.payload);
       if(event){
        if(event.type==='twitch.follow')viewerHistory.recordFollow(event.payload.channel,event.payload.username,event.payload.followedAt);
        try{const totals=recordTwitchEvent(path.join(dataDir,'stream-statistics.json'),event);if(totals)emitManagerEvent('twitch.analytics.updated',totals);}catch{log('warn','Не удалось сохранить статистику событий Twitch.');}
        emitManagerEvent(event.type,event.payload);dispatchFishingEvent(event);
       }
       return;
      }
      if(message?.type==='metrics'){const next={};for(const k of ['messages','participants','commands','translations','ignored','timers','requests','characters','cacheHits','fallbacks','reconnects','latency']){const v=message.stats?.[k];if(Number.isFinite(v)&&v>=0)next[k]=v;else if(k==='latency')next[k]=null;}metrics=next;try{recordMetricSample(path.join(dataDir,'stream-statistics.json'),metrics,lastMetricSample||{});lastMetricSample={...metrics};}catch{log('warn','Не удалось сохранить дневную статистику.');}sendMetrics();return;}
      if(message?.type==='eventsub-status'){eventSubStatus=['ready','connecting','error','stopped'].includes(message.status)?message.status:'connecting';publishPlatforms();return;}
      if(message?.type==='room-status'){roomJoined=message.joined===true;return;}
      if(message?.type==='connection'){if(!stoppingByUser)handleConnection(message.state,message.detail);return;}
      if(message?.type !== 'translation' || !message.entry) return;
      const item = message.entry;
      const entry = {
        id: ++translationId, time: new Date().toLocaleTimeString('ru-RU'),
        username: String(item.username || '').slice(0, 50),
        text: String(item.text || '').slice(0, 500), translated: String(item.translated || '').slice(0, 4000),
        from: String(item.from || '').slice(0, 15), to: String(item.to || '').slice(0, 15),
        mode: item.mode === 'manual' ? 'manual' : 'auto', platform: ['twitch','kick','vk','youtube','goodgame'].includes(item.platform) ? item.platform : 'twitch',
        connectionId: String(item.connectionId || '').slice(0, 120), managerOnly:item.managerOnly===true,sentToChat: item.sentToChat === true,
        chatText: String(item.chatText || '').slice(0, 500)
      };
      translationBuffer.push(entry);
      if (translationBuffer.length > MAX_TRANSLATION_LINES) translationBuffer.shift();
      if (win && !win.isDestroyed()) win.webContents.send('translation-entry', entry);
    });
    child.on('error', e => { log('error', `Ошибка запуска процесса: ${e.message}`); if(child===bot&&!child.pid){bot=null;connectionState='stopped';failPendingTwitchPlatformSends();void platformRuntime?.disconnect('twitch:primary');sendStatus();} });
    child.on('exit', (code, signal) => {
      log(code === 0 ? 'info' : 'error', `Процесс бота завершился (код ${code}, сигнал ${signal || 'нет'}).`);
      const wasExpected = stoppingByUser || quitting;
      const crashed = !wasExpected;
      if (bot !== child) return;
      bot = null; activeConnectionSettings=null;clearTimeout(stoppingTimer);
      failPendingTwitchPlatformSends();
      void platformRuntime?.disconnect('twitch:primary');
      twitchConnected = false; roomJoined=false; connectionState='stopped';connectionSince=null;sendMetrics();
      if (Date.now() - startedAt > 5 * 60 * 1000) restartAttempt = 0;
      if(crashed)recordFault('crash');
      if (crashed) notify('CGamer Bot аварийно завершился', 'Менеджер попробует автоматически перезапустить бота.');
      if (crashed && settings.autoRestartBot && !quitting) {
        const delay = Math.min(5000 * (2 ** restartAttempt), 60000);
        restartAttempt = Math.min(restartAttempt + 1, 4);
        log('warn', `Повторный запуск через ${Math.round(delay / 1000)} сек. (попытка ${restartAttempt})…`);
        restartTimer = setTimeout(() => {restartTimer=null;startBot(true);}, delay);
      }
      sendStatus();
    });
    sendStatus();
    return { ok: true, message: 'Команда запуска отправлена.' };
  } catch (e) { log('error', `Не удалось запустить бота: ${e.message}`); return { ok: false, message: 'Не удалось запустить бота. Проверь журнал.' }; }
}
function stopBot() {
  stoppingByUser = true;eventSubStatus='stopped';publishPlatforms();clearTimeout(oauthRotationTimer);oauthRotationTimer=null;
  clearTimeout(restartTimer);restartTimer=null;
  if (!bot) return { ok: true, message: 'Бот уже остановлен.' };
  const current = bot;
  try { connectionState='stopping'; if(current.connected){current.send({type:'shutdown'},err=>{if(err)current.kill();});clearTimeout(stoppingTimer);stoppingTimer=setTimeout(()=>{if(bot===current)current.kill();},4000);}else current.kill(); log('warn', 'Остановка бота по команде пользователя.'); }
  catch (e) { log('error', `Ошибка остановки: ${e.message}`); }
  sendStatus();
  return { ok: true, message: 'Команда остановки отправлена.' };
}
async function stopAndWait(){
 if(exitPromise)return exitPromise;
 const child=bot;stopBot();
 if(!child)return;
 exitPromise=new Promise(resolve=>{let timer;const done=()=>{clearTimeout(timer);resolve();};child.once('exit',done);timer=setTimeout(()=>{child.removeListener('exit',done);resolve();},6500);});
 try{await exitPromise;if(bot===child)throw Error('Бот не завершил работу.');}finally{exitPromise=null;}
}
function sendStatus() { if (win && !win.isDestroyed()) win.webContents.send('bot-status', botStatus()); }
function createWindow() {
  win = new BrowserWindow({ width: 1180, height: 780, minWidth: 920, minHeight: 640, show: false, backgroundColor: '#0b1020', title: 'CGamer Bot Manager', webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.on('did-finish-load',()=>win.webContents.send('fishing-queue-updated',fishingQueueSnapshot));
  win.webContents.on('did-finish-load',()=>win.webContents.setZoomFactor(settings.zoom/100));
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',e=>e.preventDefault());
  win.once('ready-to-show', () => { if (!settings.startMinimized && !process.argv.includes('--start-minimized')) win.show(); });
  win.on('close', e => { if (!quitting && settings.closeToTray) { e.preventDefault(); win.hide(); } else if(!quitting){e.preventDefault();app.quit();} });
}
function openFishingOverlay({background=false}={}){
 if(fishingWindow&&!fishingWindow.isDestroyed()){if(!background){if(fishingWindow.isMinimized())fishingWindow.restore();fishingWindow.show();fishingWindow.focus();}return {ok:true};}
 fishingWindow=new BrowserWindow({width:1280,height:720,minWidth:760,minHeight:480,frame:false,title:'CGamer Fishing Overlay',transparent:true,backgroundColor:'#00000000',show:false,webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}});
 fishingWindow.setMenu(null);
 fishingWindowPinned=true;
 fishingWindow.setAlwaysOnTop(true,'floating');
 if(widgetState.enabled)applyWidget();
 const scheduleWidgetSave=()=>{if(!widgetState.enabled||!fishingWindow||fishingWindow.isDestroyed())return;widgetState.bounds=fishingWindow.getBounds();clearTimeout(widgetSaveTimer);widgetSaveTimer=setTimeout(saveWidget,350);};
 fishingWindow.on('move',scheduleWidgetSave);fishingWindow.on('resize',scheduleWidgetSave);
 fishingWindow.loadFile(path.join(__dirname,'fishing-game','overlay.html'),{query:{controller:'1'}});
 fishingWindow.webContents.on('did-finish-load',()=>{if(fishingWindow&&!fishingWindow.isDestroyed()){fishingWindow.webContents.send('fishing-display',fishingWindow.isVisible());fishingWindow.webContents.send('fishing-widget-updated',widgetSnapshot());fishingWindow.webContents.send('fishing-stats-updated',fishingStore.getStats());fishingWindow.webContents.send('fishing-settings-updated',fishingSettings);fishingWindow.webContents.send('fishing-queue-restore',fishingQueueSnapshot);const chats=pendingFishingChats;pendingFishingChats=[];for(const chat of chats)fishingWindow.webContents.send('fishing-chat',chat);}const pending=pendingFishingEvents;pendingFishingEvents=[];for(const event of pending){if(fishingWindow&&!fishingWindow.isDestroyed())fishingWindow.webContents.send('fishing-event',event);}});
 fishingWindow.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 fishingWindow.on('show',()=>{fishingWindow?.webContents.send('fishing-display',true);checkMonthlyFishing();});
 fishingWindow.on('hide',()=>fishingWindow?.webContents.send('fishing-display',false));
 fishingWindow.on('minimize',()=>{if(fishingWindow&&!fishingWindow.isDestroyed()){fishingWindow.setSkipTaskbar(false);fishingWindow.webContents.send('fishing-display',false);}});
 fishingWindow.on('restore',()=>{if(fishingWindow&&!fishingWindow.isDestroyed()){fishingWindow.setSkipTaskbar(widgetState.enabled);fishingWindow.webContents.send('fishing-display',true);}});
 fishingWindow.once('ready-to-show',()=>{if(!background)fishingWindow?.show();});
 fishingWindow.on('closed',()=>{fishingWindow=null;fishingObs.reset();});
 return {ok:true};
}
function dispatchFishingEvent(event){
 const payload=event?.payload||{};
 let username='';
 if(event?.type==='twitch.channel-points-redemption'&&fishingSettings.enableChannelPoints&&isFishingReward(payload.rewardTitle,fishingSettings))username=payload.username;
 else if(event?.type==='twitch.cheer'&&fishingSettings.enableBits&&Number(payload.bits)>=fishingSettings.bitsMinimum)username=payload.username;
 else if(['twitch.subscription','twitch.resubscription'].includes(event?.type)&&fishingSettings.enableSubscriptions)username=payload.username;
 else if(['twitch.subscription.gift','twitch.subscription.gift-bomb'].includes(event?.type)&&fishingSettings.enableGiftSubscriptions)username=payload.recipient||payload.username;
 if(!username)return;
 const fishingEvent={...event,payload:{...payload,username:String(username).slice(0,24)}};
 if(!fishingWindow||fishingWindow.isDestroyed()){pendingFishingEvents.push(fishingEvent);pendingFishingEvents=pendingFishingEvents.slice(-20);openFishingOverlay({background:true});return;}
 if(fishingWindow.webContents.isLoading()){pendingFishingEvents.push(fishingEvent);pendingFishingEvents=pendingFishingEvents.slice(-20);return;}
 fishingWindow.webContents.send('fishing-event',fishingEvent);
}
function createTray() {
  const icon = nativeImage.createFromDataURL('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAJUlEQVQ4T2NkoBAwUqifgXH///8ZGBgY/jMwMDAwMDAwGg0MAAB0GgQBGZ8D2QAAAABJRU5ErkJggg==');
  tray = new Tray(icon);
  tray.setToolTip('CGamer Bot Manager');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Открыть панель', click: () => { win.show(); win.focus(); } },
    { label: 'Запустить бота', click: async () => { const r = await startBot(); if (!r.ok) log('warn', r.message); } },
    { label: 'Остановить бота', click: () => stopBot() },
    { type: 'separator' },
    { label: 'Выход', click: () => app.quit() }
  ]));
  tray.on('double-click', () => { win.show(); win.focus(); });
}


const updates = createUpdateController({
  app, updater: autoUpdater, getChannel:()=>settings.updateChannel||'latest', sanitizeError:e=>redact(e?.message||String(e),secretValues),
  onState(state) {
    if (state.status !== 'downloading') log(state.status === 'error' ? 'error' : 'info', `[Обновление] ${state.message}`);
    if (win && !win.isDestroyed()) win.webContents.send('update-status', state);
  },
  onReady(info, install) {
    if (!win || win.isDestroyed()) return;
    dialog.showMessageBox(win, {
      type: 'info', title: 'Обновление готово',
      message: `CGamer Bot Manager ${info.version} загружен.`,
      detail: 'Приложение будет перезапущено для установки обновления.',
      buttons: ['Установить и перезапустить', 'Позже'], defaultId: 0, cancelId: 1
    }).then(({ response }) => { if (response === 0) install(); })
      .catch(e => log('error', `Не удалось показать диалог обновления: ${e.message}`));
  },
  async beforeInstall() {
    await stopAndWait();
    if(fs.existsSync(profilesPath)&&!createAutomaticBackup())throw Error('Не удалось создать проверенную копию профилей; установка отменена.');
    atomicJson(path.join(dataDir,'settings-before-update.json'),safePreferences(settings,secretValues));
    if(!automaticSettingsBackup())throw Error('Не удалось создать копию настроек; установка отменена.');
    flushJournal();flushManagerEvents();
    platformAccounts?.shutdown();channelCredentials?.shutdown();quitting=true;quitReady=true;
  }
});
function safeHandle(channel,handler){
 ipcMain.handle(channel,async(...args)=>{try{return await handler(...args);}catch{log('error','Не удалось выполнить операцию менеджера.');return {ok:false,message:'Операция не выполнена. Проверь журнал и повтори попытку.'};}});
}
function recordStudioEvent(type,payload={}){
 if(!studioPro)return;
 const entry=studioPro.event(type,payload);if(!entry)return;
 const config=studioPro.config();
 if(type!=='fault')studioOverlay?.broadcast(entry,config);
 if(config.autoClips&&config.clipEvents.includes(type))void createStudioClip(false);
}
function publishStudioWidgets(){
 if(!studioOverlay)return;
 const rows=fishingStore.getStats().leaderboard.slice(0,5).map(p=>({username:p.username,points:p.points}));
 studioOverlay.broadcast({type:'studio.stats',rows,live:studioObsSeenLive},studioPro.config());
}
async function createStudioClip(manual=true){
 if(!manual&&Date.now()-studioClipAt<300000)return {ok:false,message:'Пауза между автоклипами.'};
 const token=getEventSubToken(),channel=String(settings.activeEventSubUsername||settings.twitchChannel||'').toLowerCase();
 if(!token||!/^\w{1,25}$/.test(channel))return {ok:false,message:'Подключи аккаунт владельца Twitch с разрешением clips:edit.'};
 studioClipAt=Date.now();
 try{
  const headers={'Client-ID':TWITCH_CLIENT_ID,Authorization:'Bearer '+token.replace(/^oauth:/i,'')};
  const users=await axios.get('https://api.twitch.tv/helix/users',{headers,params:{login:channel},timeout:10000});
  const id=users.data?.data?.[0]?.id;if(!id)throw Error();
  const result=await axios.post('https://api.twitch.tv/helix/clips',null,{headers,params:{broadcaster_id:id},timeout:10000});
  const clip=result.data?.data?.[0];if(!clip?.id)throw Error();
  const timer=setTimeout(async()=>{
   try{
    const check=await axios.get('https://api.twitch.tv/helix/clips',{headers,params:{id:clip.id},timeout:10000});
    const saved=check.data?.data?.[0];
    if(saved)recordStudioEvent('clip.created',{detail:saved.url||'Клип создан'});
    else notify('Клип Twitch','Twitch ещё не подтвердил создание клипа. Проверь панель автора.','studio-clip-pending');
   }catch{notify('Клип Twitch','Не удалось проверить клип в Twitch.','studio-clip-check');}
  },20000);timer.unref?.();
  return {ok:true,url:typeof clip.edit_url==='string'&&clip.edit_url.startsWith('https://clips.twitch.tv/')?clip.edit_url:'',message:'Запрос на создание клипа отправлен.'};
 }catch{
  if(!manual)notify('Автоклип Twitch','Проверь, что эфир идёт и аккаунт владельца имеет разрешение clips:edit.','studio-clip-error');
  return {ok:false,message:'Twitch не создал клип. Проверь эфир, разрешение clips:edit и настройки клипов.'};
 }
}
let studioKeys=new Set();
function installStudioKeys(){
 for(const key of studioKeys)globalShortcut.unregister(key);studioKeys.clear();
 const failed=[];
 for(const [action,key] of Object.entries(studioPro.config().hotkeys)){
  try{if(globalShortcut.register(key,()=>{void runStudioScenario(action);}))studioKeys.add(key);else failed.push(key);}catch{failed.push(key);}
 }
 return failed;
}
async function runStudioScenario(action){
 if(action==='start'){studioPro.start();if(!bot?.connected&&getToken())await startBot();}
 else if(action==='break')studioPro.mark('Перерыв');
 else if(action==='mark')studioPro.mark();
 else if(action==='end')studioPro.end();
 else throw Error('Неизвестный сценарий.');
}
safeHandle('studio-pro-action',async(_event,input={})=>{
 try{
  switch(input.action){
   case 'snapshot':return {ok:true,studio:studioPro.snapshot(),games:studioGames.snapshot(),obsReady:studioObs.isReady(),overlay:studioOverlay?.url()||'',checks:[
    {name:'Токен чат-бота',ok:!!getToken(),hint:'Подключи чат-бота в разделе Twitch.'},
    {name:'Бот запущен',ok:!!bot?.connected,hint:'Запусти бота.'},
    {name:'Чат Twitch',ok:roomJoined,hint:'Проверь канал и токен Twitch.'},
    {name:'OBS WebSocket',ok:studioObs.isReady(),hint:'Включи WebSocket в OBS и подключись ниже.'},
    {name:'Источник виджетов',ok:!!studioOverlay?.url(),hint:'Проверь локальный сервер виджетов.'}]};
   case 'config':{
    const config=studioPro.configure(input.config||{}),failed=installStudioKeys();
    return {ok:true,config,failed};
   }
   case 'scenario':await runStudioScenario(input.scenario);return {ok:true};
   case 'mark':studioPro.mark(input.label||'Интересный момент');return {ok:true};
   case 'donation':recordStudioEvent('donation',{username:String(input.name||'Зритель').slice(0,25),detail:String(input.detail||'Донат').slice(0,120)});return {ok:true};
   case 'donation-setup':{
    const key=getStudioDonationKey();studioOverlay?.setDonationKey(key);
    return {ok:true,key,url:(studioOverlay?.url()||'').replace(/\/overlay$/,'/donation')};
   }
   case 'obs-connect':await studioObs.connect({port:input.port,password:String(input.password||'').slice(0,200)});return {ok:true,obs:await studioObs.snapshot()};
   case 'obs-disconnect':studioObs.disconnect();return {ok:true};
   case 'obs-snapshot':return {ok:true,obs:await studioObs.snapshot()};
   case 'obs-action':return {ok:true,result:await studioObs.action(input.operation)};
   case 'obs-theme':return {ok:true,result:await studioObs.createThemeScene(input.theme,studioOverlay?.url()||'')};
   case 'clip':return await createStudioClip(true);
   case 'open-clip':{
    const url=new URL(String(input.url||''));if(url.protocol!=='https:'||url.hostname!=='clips.twitch.tv')throw Error('Некорректная ссылка клипа.');
    await shell.openExternal(url.href);return {ok:true};
   }
   case 'media':{
    if(!['image','sound'].includes(input.kind))throw Error('Неизвестный тип файла.');
    const chosen=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:input.kind==='image'?'Изображение':'Звук',extensions:input.kind==='image'?['png','jpg','jpeg','gif','webp']:['mp3','wav','ogg']}]});
    if(chosen.canceled)return {ok:false,message:'Выбор отменён.'};
    studioOverlay.setMedia(input.kind,chosen.filePaths[0]);return {ok:true};
   }
   case 'preview':studioOverlay?.broadcast({type:'fishing.catch',user:'Зритель',detail:'Тестовое уведомление'}, {...studioPro.config(),alerts:true});return {ok:true};
   case 'compact':{
    if(studioCompactWindow&&!studioCompactWindow.isDestroyed()){studioCompactWindow.show();return {ok:true};}
    studioCompactWindow=new BrowserWindow({width:390,height:520,minWidth:300,minHeight:320,title:'CGamer · Панель эфира',webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false}});
    studioCompactWindow.loadFile(path.join(__dirname,'renderer','studio-compact.html'));
    studioCompactWindow.on('closed',()=>{studioCompactWindow=null;});return {ok:true};
   }
   case 'tournament-start':studioGames.startTournament(input.minutes,input.prizes);return {ok:true};
   case 'tournament-end':studioGames.finishTournament();return {ok:true};
   case 'team-start':studioGames.startTeam(input.goal,input.reward);return {ok:true};
   case 'shop-save':studioGames.setItems(input.items);return {ok:true};
   case 'reward-fulfill':studioGames.fulfill(String(input.id||''));return {ok:true};
   case 'report-export':{
    const report=studioPro.snapshot().reports[Number(input.index)];if(!report)throw Error('Отчёт не найден.');
    const result=await dialog.showSaveDialog(win,{defaultPath:'cgamer-stream-report.html',filters:[{name:'HTML',extensions:['html']}]});
    if(result.canceled)return {ok:false,message:'Экспорт отменён.'};
    fs.writeFileSync(result.filePath,require('./studio-pro').reportHtml(report),'utf8');return {ok:true};
   }
   default:throw Error('Неизвестное действие студии.');
  }
 }catch(error){return {ok:false,message:String(error.message||'Операция не выполнена.').slice(0,200)};}
});
safeHandle('fishing-overlay-open',()=>openFishingOverlay());
safeHandle('fishing-window-action',(_event,action)=>{
 if(!fishingWindow||fishingWindow.isDestroyed())return {ok:false};
 if(action==='minimize'){
  fishingWindow.setSkipTaskbar(false);
  fishingWindow.minimize();
 }else if(action==='pin'||action==='unpin'){
  fishingWindowPinned=action==='pin';
  fishingWindow.setAlwaysOnTop(widgetState.enabled||fishingWindowPinned,'floating');
  publishWidget();
 }else return {ok:false};
 return {ok:true,state:widgetSnapshot()};
});
safeHandle('fishing-obs-get',()=>fishingObs.status());
safeHandle('fishing-obs-copy',(_event,scale)=>{const status=fishingObs.status();if(!status.ready)return {ok:false,message:status.message};const url=new URL(status.url),size=require('./fishing-game/catch-card').normalizeScale(scale);if(size!==1)url.searchParams.set('cardScale',String(size));clipboard.writeText(url.toString());return {ok:true,url:url.toString()};});
safeHandle('fishing-monthly-get',()=>({ok:true,...fishingStore.monthlyStatus()}));
safeHandle('fishing-monthly-auto',(_event,enabled)=>{const result=fishingStore.setMonthlyAuto(enabled===true);if(result.ok&&enabled===true)checkMonthlyFishing();return result;});
safeHandle('fishing-monthly-show',()=>{const info=fishingStore.monthlyStatus();if(!info.rows.length)return {ok:false,message:'В этом месяце пока нет уловов.'};showMonthlyFishing(info.rows,info.current);return {ok:true};});
ipcMain.on('fishing-scene-state',(event,value)=>{
 if(fishingWindow&&!fishingWindow.isDestroyed()&&event.sender===fishingWindow.webContents&&value&&typeof value==='object')fishingObs.scene(value);
});
safeHandle('fishing-widget-get',()=>({ok:true,state:widgetSnapshot()}));
safeHandle('fishing-widget-action',(_event,action)=>{
 if(!['enable','disable','lock','unlock','reset','close'].includes(action))return {ok:false};
 if(action==='close'){if(fishingWindow&&!fishingWindow.isDestroyed())fishingWindow.close();return {ok:true};}
 if(action==='enable'){widgetState.enabled=true;}
 if(action==='disable'){widgetState.enabled=false;widgetState.locked=false;}
 if(action==='lock'||action==='unlock'){widgetState.locked=action==='lock';}
 if(action==='reset'){widgetState.bounds=defaultBounds(screen.getPrimaryDisplay().workArea);widgetState.enabled=true;widgetState.locked=false;}
 if(widgetState.enabled&&(!fishingWindow||fishingWindow.isDestroyed()||fishingWindow.isMinimized()))openFishingOverlay();
 applyWidget();saveWidget();publishWidget();return {ok:true,state:widgetSnapshot()};
});
safeHandle('fishing-widget-resize',(_event,size)=>{
 if(!widgetState.enabled||widgetState.locked||!fishingWindow||fishingWindow.isDestroyed())return {ok:false};
 const b=fishingWindow.getBounds();fishingWindow.setBounds(clampBounds({...b,width:size?.width,height:size?.height},widgetAreas()));return {ok:true};
});
safeHandle('fishing-queue-action',(_event,action)=>{const valid=['skip-current','clear-queue','pause-queue','resume-queue'].includes(action)||(action&&typeof action==='object'&&action.type==='remove'&&typeof action.id==='string'&&/^fish-\d{1,12}$/.test(action.id));if(!valid)return {ok:false,message:'Неизвестная команда очереди.'};if(!fishingWindow||fishingWindow.isDestroyed())return {ok:false,message:'Игровой оверлей не открыт.'};fishingWindow.webContents.send('fishing-queue-action',action);return {ok:true};});
ipcMain.on('fishing-queue-update',(event,queue)=>{if(!fishingWindow||fishingWindow.isDestroyed()||event.sender!==fishingWindow.webContents)return;if(!Array.isArray(queue))return;const saved=fishingQueueStore.save(queue);fishingQueueSnapshot=saved.queue;if(!saved.ok&&!fishingQueueWriteWarned){fishingQueueWriteWarned=true;log('warn','Не удалось сохранить очередь рыбалки. Текущая очередь останется доступна до закрытия приложения.');}else if(saved.ok)fishingQueueWriteWarned=false;if(win&&!win.isDestroyed())win.webContents.send('fishing-queue-updated',fishingQueueSnapshot);});
safeHandle('fishing-demo-cast',async(_event,name)=>{
 openFishingOverlay();
 const w=fishingWindow,label=String(name||'Тестовый зритель').replace(/[<>]/g,'').slice(0,24);
 if(!w||w.isDestroyed())return {ok:false,message:'Не удалось открыть рыбалку.'};
 if(w.webContents.isLoading()){
  const ready=await new Promise(resolve=>{
   const contents=w.webContents;
   const finish=ok=>{clearTimeout(timer);contents.removeListener('did-finish-load',loaded);contents.removeListener('did-fail-load',failed);w.removeListener('closed',failed);resolve(ok);};
   const loaded=()=>finish(true),failed=()=>finish(false),timer=setTimeout(failed,10000);
   contents.once('did-finish-load',loaded);contents.once('did-fail-load',failed);w.once('closed',failed);
  });
  if(!ready||w.isDestroyed())return {ok:false,message:'Игровая сцена не загрузилась.'};
 }
 w.webContents.send('fishing-demo-cast',label);return {ok:true};
});
ipcMain.on('fishing-demo-result',(event,value)=>{
 if(!fishingWindow||fishingWindow.isDestroyed()||event.sender!==fishingWindow.webContents||!value)return;
 fishingObs.caught({username:'Тестовый зритель',displayName:String(value.name||'Рыба').slice(0,32),emoji:value.emoji,platform:value.platform,image:value.image,rarity:String(value.rarity||'').slice(0,16),points:Number(value.points)||0});
});
safeHandle('fishing-catch-record',(_event,payload)=>{
 const result=fishingStore.recordCatch(payload||{});
 if(result.ok&&!result.duplicate){
  try{studioGames.catchFish(result.catch);}catch{log('warn','Не удалось сохранить прогресс студии.');}
  recordStudioEvent('fishing.catch',{username:result.catch.username,detail:result.catch.displayName});
  publishStudioWidgets();
  fishingObs.caught({...result.catch,image:fishingSettings.fishCatalog?.[result.catch.fishName]?.image});
  if(fishingWindow&&!fishingWindow.isDestroyed())fishingWindow.webContents.send('fishing-stats-updated',result.stats);
  if(win&&!win.isDestroyed())win.webContents.send('fishing-stats-updated',result.stats);
  if(bot?.connected)bot.send({type:'fishing-stats-updated',stats:result.stats},()=>{});
  const c=result.catch,key=c.platform+':'+c.username.toLocaleLowerCase('ru-RU');
  const route=fishingChatRoutes.get(key)||(c.platform==='twitch'&&c.username!=='Тестовый зритель'?'twitch:primary':'');
  if(route&&platformRuntime){
   const message='🎣 @'+c.username+' поймал '+c.displayName+'! '+c.rarity+' · +'+c.points+' оч.';
   Promise.resolve(platformRuntime.send(route,message)).catch(()=>{});
  }
 }
 return result;
});
safeHandle('fishing-stats-get',()=>({ok:true,stats:fishingStore.getStats()}));
safeHandle('fishing-settings-get',()=>({ok:true,settings:{...fishingSettings}}));
safeHandle('fishing-settings-save',(_event,input)=>{const next=normalizeFishingSettings(input);atomicJson(fishingSettingsPath,next);fishingSettings=next;fishingStore.setFishCatalog(fishingSettings.fishCatalog);if(win&&!win.isDestroyed())win.webContents.send('fishing-stats-updated',fishingStore.getStats());if(fishingWindow&&!fishingWindow.isDestroyed())fishingWindow.webContents.send('fishing-settings-updated',fishingSettings);return {ok:true,settings:{...fishingSettings}};});
function readBuildInfo(){
 try{
  const info=JSON.parse(fs.readFileSync(path.join(__dirname,'build-info.json'),'utf8'));
  return {buildNumber:Number.isInteger(info.buildNumber)?info.buildNumber:null,runAttempt:Number.isInteger(info.runAttempt)?info.runAttempt:null,commit:typeof info.commit==='string'?info.commit.slice(0,12):'',branch:typeof info.branch==='string'?info.branch:'',event:typeof info.event==='string'?info.event:'',builtAt:typeof info.builtAt==='string'?info.builtAt:''};
 }catch{return {buildNumber:null,runAttempt:null,commit:'',branch:'',event:'',builtAt:''};}
}
safeHandle('get-initial', () => ({
  version: app.getVersion(), buildInfo:readBuildInfo(), status: botStatus(), update: updates.getState(),
  logs: logBuffer, translations: translationBuffer, languages: LANGUAGES,metrics:{...metrics,connectionSince},faults,
  managerEvents:managerEvents.getHistory(), dailyStats:readDailyStats(path.join(dataDir,'stream-statistics.json')),
  viewerAnalytics:readViewerActivity(path.join(dataDir,'viewer-analytics.json')),
  settings: {...preferences(settings),hasToken:!!settings.oauthEncrypted,hasEventSubToken:!!getEventSubToken(),eventSubAccounts:eventSubAccountNames(),activeEventSubUsername:settings.activeEventSubUsername,hasProviderKey:!!settings.providerKeys?.[settings.translationProvider]},

  profileFile: profilesPath, configProfiles:readConfigProfiles(), commandGroups:COMMAND_GROUPS, platforms:platformSnapshot(), platformChat:chatBuffer
}));
function readConfigProfiles(){
 try{return normalizeProfiles(readJson(configProfilesPath,2*1024*1024),{allowEmpty:true});}
 catch{return normalizeProfiles({},{allowEmpty:true});}
}
safeHandle('config-profiles-list',()=>readConfigProfiles());
safeHandle('config-profiles-save',(_e,input={})=>{
 const name=String(input.name||'').trim().slice(0,40);
 if(!name)return {ok:false,message:'Укажи название профиля.'};
 const current=readConfigProfiles();
 const id='profile-'+Date.now().toString(36);
 const profiles=[...current.profiles,{id,name,settings:preferences(settings),channels:[]}].slice(-20);
 const next=normalizeProfiles({profiles,activeId:id},{allowEmpty:true});
 atomicJson(configProfilesPath,next);
 emitManagerEvent('config.profile.saved',{id,name});
 return {ok:true,message:'Профиль конфигурации сохранён без OAuth-токенов и API-ключей.',profiles:next};
});
safeHandle('config-profiles-apply',(_e,id)=>{
 const current=readConfigProfiles(),profile=current.profiles.find(item=>item.id===String(id||''));
 if(!profile)return {ok:false,message:'Профиль не найден.'};
 const previous=settings,previousChannel=updates.getState().channel||'latest';
 const normalized=preferences({...settings,...profile.settings}),nextChannel=normalized.updateChannel||'latest';
 const updateState=updates.getState();
 if(nextChannel!==previousChannel&&['checking','available','downloading','downloaded'].includes(updateState.status))return {ok:false,message:'Дождись завершения текущего обновления перед переключением профиля.'};
 settings={...settings,...normalized};
 try{
  saveSettings();setLoginStartup(settings.launchAtLogin);try{win?.webContents.setZoomFactor(settings.zoom/100);}catch{}
  if(nextChannel!==previousChannel){const channelResult=updates.setChannel(nextChannel);if(!channelResult.ok)throw Error(channelResult.message);}
 }
 catch{
  settings=previous;
  try{saveSettings();updates.setChannel(previousChannel);}catch{}
  return {ok:false,message:'Не удалось применить профиль. Текущие настройки сохранены.'};
 }
 const updated=normalizeProfiles({...current,activeId:profile.id},{allowEmpty:true});atomicJson(configProfilesPath,updated);
 if(bot?.connected){sendLive('runtime-settings',normalizeRuntime(settings));sendLive('automation-settings',normalizeAutomation(settings));sendLive('translation-settings',normalizeTranslationSettings(settings));}
 const restartRequired=['botUsername','twitchChannel','translationProvider','fallbackProvider','libreEndpoint','autoReconnect'].some(key=>previous[key]!==settings[key]);
 emitManagerEvent('config.profile.applied',{id:profile.id,name:profile.name});
 return {ok:true,message:restartRequired?'Профиль применён. Для обновления подключения перезапусти бота.':'Профиль применён.',profiles:updated,settings:preferences(settings),restartRequired};
});
safeHandle('config-profiles-delete',(_e,id)=>{
 const current=readConfigProfiles(),profiles=current.profiles.filter(item=>item.id!==String(id||''));
 if(profiles.length===current.profiles.length)return {ok:false,message:'Профиль не найден.'};
 const next=normalizeProfiles({profiles,activeId:current.activeId===id?profiles[0]?.id:current.activeId},{allowEmpty:true});
 atomicJson(configProfilesPath,next);
 emitManagerEvent('config.profile.deleted',{id:String(id||'')});
 return {ok:true,message:'Профиль удалён.',profiles:next};
});
safeHandle('stats-export',async()=>{const stats=readDailyStats(path.join(dataDir,'stream-statistics.json'));const result=await dialog.showSaveDialog(win,{title:'Экспорт статистики',defaultPath:'cgamer-stream-statistics.csv',filters:[{name:'CSV',extensions:['csv']}]});if(result.canceled||!result.filePath)return {ok:false,message:'Экспорт отменён.'};fs.writeFileSync(result.filePath,toCsv(stats),'utf8');return {ok:true,message:'Статистика экспортирована в CSV.'};});
safeHandle('platform-connect',async(_e,input={})=>{const result=await platformAccounts.connect(input.platform,input);if(result.ok)clearPlatformChat(input.platform);return result;});
safeHandle('channel-add',(_e,input={})=>{const result=channelRegistry.add(input);if(result.ok)publishPlatforms();return result;});
safeHandle('channel-credential-save',async(_e,input={})=>{
 const channel=channelRegistry.list().find(item=>item.id===String(input.id||''));
 if(!channel)return {ok:false,message:'Сначала добавь канал в список.'};
 const connection=platformRuntime?.snapshot().find(item=>item.id==='channel:'+channel.id.toLowerCase());
 if(connection&&connection.status!=='disconnected'&&connection.status!=='error')return {ok:false,message:'Сначала отключи этот канал, затем обнови его токен.'};
 let username=input.username||'';
 if(channel.platform==='twitch'){
  const validation=await validateTwitchToken(axios,input.token,'',['chat:read','chat:edit']);
  if(!validation.ok)return validation;
  username=validation.login;
 }else if(channel.platform==='goodgame'){
  const validation=await validateGoodGameToken(axios,input.token);
  if(!validation.ok)return validation;
  username=validation.userId;
 }
 const result=channelCredentials?.save(channel.id,{platform:channel.platform,username,channel:channel.handle,token:input.token});
 if(result?.ok)publishPlatforms();
 return result||{ok:false,message:'Защищённое хранилище авторизаций недоступно.'};
});
safeHandle('channel-credential-remove',async(_e,id)=>{
 const channel=channelRegistry.list().find(item=>item.id===String(id||''));
 if(!channel)return {ok:false,message:'Канал не найден.'};
 const active=platformRuntime?.snapshot().find(item=>item.id==='channel:'+channel.id.toLowerCase());
 if(active&&!['disconnected','error'].includes(active.status)){const stopped=await channelConnections?.disconnect(channel.id);if(!stopped?.ok)return stopped;}
 const result=channelCredentials?.remove(channel.id)||{ok:false,message:'Хранилище авторизаций недоступно.'};
 if(result.ok)publishPlatforms();
 return result;
});
safeHandle('channel-connect',async(_e,input={})=>{const result=await channelConnections?.connect(input.id,{channelId:input.channelId});publishPlatforms();return result||{ok:false,message:'Менеджер каналов недоступен.'};});
safeHandle('channel-disconnect',async(_e,id)=>{const result=await channelConnections?.disconnect(id);publishPlatforms();return result||{ok:false,message:'Менеджер каналов недоступен.'};});
safeHandle('channel-remove',async(_e,id)=>{const result=await channelConnections?.remove(id)||channelRegistry.remove(id);if(result.ok){channelCredentials?.remove(String(id||''));publishPlatforms();}return result;});
safeHandle('channel-reorder',(_e,input={})=>{const result=channelRegistry.move(input.id,input.direction);if(result.ok)publishPlatforms();return result;});
safeHandle('youtube-connect',(_e,input={})=>youtubeAccounts.beginAuth(input));
safeHandle('youtube-chat-start',()=>platformRuntime.connect('youtube:primary'));
safeHandle('youtube-chat-stop',()=>platformRuntime.disconnect('youtube:primary'));
safeHandle('youtube-chat-send',(_e,text)=>platformRuntime.send('youtube:primary',text));
safeHandle('goodgame-chat-start',async(_e,input)=>{const result=await platformRuntime.connect('goodgame:primary',input);if(result.ok)clearPlatformChat('goodgame');return result;});
safeHandle('goodgame-chat-stop',()=>platformRuntime.disconnect('goodgame:primary'));
safeHandle('kick-start',()=>platformRuntime.connect('kick:primary'));
safeHandle('kick-stop',()=>platformRuntime.disconnect('kick:primary'));
safeHandle('kick-subscribe',()=>platformAccounts.subscribe());
safeHandle('kick-send',(_e,text)=>platformRuntime.send('kick:primary',text));
safeHandle('platform-chat-send',(_e,input={})=>platformRuntime?.send(input.connectionId,input.text)||{ok:false,message:'Runtime платформ недоступен.'});
safeHandle('platform-open',(_e,platform)=>{
 const urls={goodgame:'https://goodgame.ru/',kick:'https://kick.com/',vk:'https://live.vkvideo.ru/',kickDocs:'https://docs.kick.com/',vkDocs:'https://dev.live.vkvideo.ru/docs/',youtubeDocs:'https://developers.google.com/youtube/v3/live/getting-started'};
 if(!Object.hasOwn(urls,platform))return {ok:false,message:'Неизвестная платформа.'};
 const channel=platform==='vk'?channelName(platformAccounts.snapshot().vk.channel):'';
 return shell.openExternal(urls[platform]+(channel?encodeURIComponent(channel):''));
});
safeHandle('platform-logout',async(_e,platform)=>{
 if(!['twitch','kick','vk','vk-bot','youtube','goodgame'].includes(platform))return {ok:false,message:'Неизвестная платформа.'};
 if(platform==='twitch'&&twitchSigningOut)return {ok:false,message:'Выход уже выполняется.'};
 const confirm=await dialog.showMessageBox(win,{type:'warning',message:'Выйти из '+({twitch:'Twitch',kick:'Kick',vk:'VK Play Live · владелец канала','vk-bot':'VK Play Live · аккаунт бота',youtube:'YouTube',goodgame:'GoodGame'})[platform]+'?',detail:'Будет остановлено подключение этой платформы и удалён сохранённый локальный токен. Остальные настройки останутся. Токен на стороне сервиса отзывается отдельно.',buttons:['Отмена','Выйти'],defaultId:0,cancelId:0});
 if(confirm.response!==1)return {ok:false,message:'Выход отменён.'};
 if(platform==='goodgame'){await platformRuntime.disconnect('goodgame:primary');clearPlatformChat('goodgame');return {ok:true,message:'Чат GoodGame остановлен.'};}
 if(platform==='youtube'){await platformRuntime.disconnect('youtube:primary');const result=youtubeAccounts.logout();if(result.ok)clearPlatformChat(platform);return result;}
 if(platform==='kick')await platformRuntime.disconnect('kick:primary');
 if(platform!=='twitch'){const result=platformAccounts.logout(platform);if(result.ok)clearPlatformChat(platform==='vk-bot'?'vk':platform);return result;}
 if(twitchSigningOut)return {ok:false,message:'Выход уже выполняется.'};
 twitchSigningOut=true;
 try{
  await stopAndWait();
  const previous=settings;settings={...settings,oauthEncrypted:'',oauthRefreshEncrypted:''};
  try{saveSettings();}catch{settings=previous;return {ok:false,message:'Не удалось удалить токен с диска. Бот остановлен.'};}
  translationBuffer=[];clearPlatformChat('twitch');publishPlatforms();sendStatus();
  if(win&&!win.isDestroyed())win.webContents.send('twitch-signed-out');
  log('info','Локальная авторизация Twitch удалена.');return {ok:true,message:'Выход из Twitch выполнен. Для входа добавь новый токен в настройках.'};
 }finally{twitchSigningOut=false;}
});
safeHandle('update-check', () => updates.check());
safeHandle('update-install', () => updates.install());
safeHandle('update-channel-set', (_e, channel) => {
  const result=updates.setChannel(channel);
  if(!result.ok)return result;
  settings.updateChannel=result.channel;
  saveSettings();
  return result;
});
safeHandle('bot-start', () => startBot());
safeHandle('bot-stop', () => stopBot());
safeHandle('settings-save', (_e, input) => {
  if(twitchSigningOut)return {ok:false,message:'Дождись завершения выхода из Twitch.'};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, message: 'Некорректные настройки.' };
  if (!LANGUAGES.some(language => language.code === input.translationTarget)) {
    return { ok: false, message: 'Выбери поддерживаемый язык перевода.' };
  }
  const previous = settings;
  const normalizedAutomation=normalizeAutomation(input);
  if(Array.isArray(input.customCommands)&&normalizedAutomation.customCommands.length!==input.customCommands.length)return {ok:false,message:'Проверь пользовательские команды: уникальное имя !команда, непустой ответ, без встроенных имён и управляющих команд.'};
  if(Array.isArray(input.timers)&&normalizedAutomation.timers.length!==input.timers.length)return {ok:false,message:'Проверь тексты таймеров: непустое сообщение, без управляющих команд.'};

  if(!/^[a-z0-9_]{1,25}$/i.test(String(input.botUsername||''))||!/^[a-z0-9_]{1,25}$/i.test(String(input.twitchChannel||'')))return {ok:false,message:'Проверь логин бота и канал Twitch (латиница, цифры, _).'};
  if(input.translationProvider==='libretranslate'&&!endpoint(input.libreEndpoint))return {ok:false,message:'Укажи HTTPS-адрес LibreTranslate или локальный HTTP-адрес.'};
  const provider=normalizeProvider(input);
  let encryptedToken=previous.oauthEncrypted;
  if(typeof input.providerKey==='string'&&input.providerKey.trim()&&provider.translationProvider!=='mymemory'){
    if(!safeStorage.isEncryptionAvailable())return {ok:false,message:'Защищённое хранилище недоступно.'};
    provider.newKey=safeStorage.encryptString(input.providerKey.trim()).toString('base64');
  }

  if (typeof input.oauth === 'string' && input.oauth.trim()) {
    const token = input.oauth.trim();
    if (!/^oauth:[A-Za-z0-9]+$/i.test(token)) return { ok: false, message: 'Неверный формат токена. Вставь Twitch OAuth-токен, начинающийся с oauth:.' };
    if (!safeStorage.isEncryptionAvailable()) return { ok: false, message: 'Защищённое хранилище Windows недоступно. Токен не сохранён.' };
    encryptedToken = safeStorage.encryptString(token).toString('base64');
  }
  settings={...previous,oauthEncrypted:encryptedToken,oauthRefreshEncrypted:(typeof input.oauth==='string'&&input.oauth.trim())?'':previous.oauthRefreshEncrypted};
  settings.autoStartBot = input.autoStartBot === true;
  settings.autoRestartBot = input.autoRestartBot !== false;
  settings.launchAtLogin = input.launchAtLogin === true;
  settings.startMinimized = input.startMinimized === true;
  if(provider.newKey){settings.providerKeys={...settings.providerKeys,[provider.translationProvider]:provider.newKey};delete provider.newKey;}
  Object.assign(settings, preferences(input),provider);
  try { saveSettings(); }
  catch { settings = previous; return { ok: false, message: 'Не удалось сохранить настройки.' }; }
  refreshSecrets();automaticSettingsBackup();setLoginStartup(settings.launchAtLogin);publishPlatforms();
  try{win?.webContents.setZoomFactor(settings.zoom/100);}catch{}
  const restartRequired=['botUsername','twitchChannel','translationProvider','fallbackProvider','libreEndpoint','autoReconnect','oauthEncrypted'].some(k=>previous[k]!==settings[k])||JSON.stringify(previous.providerKeys)!==JSON.stringify(settings.providerKeys);
  if(bot?.connected){sendLive('runtime-settings',normalizeRuntime(settings));sendLive('automation-settings',normalizeAutomation(settings));}
  const changed = JSON.stringify(normalizeTranslationSettings(previous))!==JSON.stringify(normalizeTranslationSettings(settings));
  if (changed && bot && !bot.killed) {
    if (!bot.connected) return { ok: true, hasToken: !!settings.oauthEncrypted, restartRequired, status: botStatus(), message: 'Настройки сохранены. Перезапусти бота для применения перевода.' };
    sendLive('translation-settings',normalizeTranslationSettings(settings));
  }
  return { ok: true, hasToken: !!settings.oauthEncrypted, restartRequired, status: botStatus(), message: bot&&restartRequired?'Настройки сохранены. Перезапусти бота для применения подключения и сервиса перевода.':'Настройки сохранены.' };
});
function sendLive(type,value){
 if(!bot)return true;
 if(!bot.connected)return false;
 try{bot.send({type,settings:value},error=>{if(error)log('warn','Не удалось применить настройку к боту. Перезапусти процесс.');});return true;}catch{return false;}
}
safeHandle('quick-settings',(_e,input)=>{
 let patch;try{patch=quickPatch(input);}catch{return {ok:false,message:'Некорректный переключатель.'};}
 const old=settings;settings={...settings,...patch};
 try{saveSettings();}catch{settings=old;return {ok:false,message:'Не удалось сохранить переключатель.'};}
 const key=Object.keys(patch)[0];
 const live=key==='notificationsEnabled'||(key==='translationEnabled'?sendLive('translation-settings',normalizeTranslationSettings(settings)):sendLive('automation-settings',normalizeAutomation(settings)));
 return {ok:true,value:settings[key],message:live?'Настройка сохранена.':'Настройка сохранена. Для применения перезапусти бота.'};
});
safeHandle('command-modules-save',(_e,disabledModules)=>{
 if(!Array.isArray(disabledModules)||disabledModules.length>COMMAND_MODULES.length||disabledModules.some(id=>!COMMAND_MODULES.some(module=>module.id===id)))return {ok:false,message:'Некорректный список модулей.'};
 const previous=settings,next=normalizeRuntime({...settings,disabledCommandModules:disabledModules});
 settings={...settings,disabledCommandModules:next.disabledCommandModules};
 try{saveSettings();}catch{settings=previous;return {ok:false,message:'Не удалось сохранить модули.'};}
 const live=!!bot?.connected&&sendLive('runtime-settings',normalizeRuntime(settings));
 emitManagerEvent('bot.modules.changed',{disabled:next.disabledCommandModules});
 return {ok:true,message:live?'Модули бота обновлены без перезапуска.':'Модули сохранены. Для применения запусти или перезапусти бота.',disabledModules:next.disabledCommandModules};
});
safeHandle('settings-rollback',()=>{
 if(bot&&bot.exitCode===null)return {ok:false,message:'Перед откатом настроек останови бота.'};
 const file=path.join(dataDir,'settings-before-update.json');
 if(!fs.existsSync(file))return {ok:false,message:'Нет копии настроек, созданной перед обновлением.'};
 if(!automaticSettingsBackup())return {ok:false,message:'Не удалось сохранить текущие настройки перед откатом.'};
 let restored;try{restored=importPreferences(readJson(file,2*1024*1024));}catch{return {ok:false,message:'Копия настроек повреждена или имеет неверный формат.'};}
 const updateState=updates.getState();
 if(['checking','available','downloading','downloaded'].includes(updateState.status))return {ok:false,message:'Дождись завершения текущего обновления перед восстановлением настроек.'};
 const previous=settings,previousChannel=updateState.channel||'latest',nextChannel=restored.updateChannel||'latest';
 settings={...settings,...restored};
 try{
  saveSettings();refreshSecrets();
  const channelResult=updates.setChannel(nextChannel);
  if(!channelResult.ok)throw Error(channelResult.message);
 }catch{
  settings=previous;
  try{saveSettings();refreshSecrets();updates.setChannel(previousChannel);}catch{}
  return {ok:false,message:'Не удалось восстановить настройки. Текущая конфигурация сохранена.'};
 }
 emitManagerEvent('settings.rollback',{source:'settings-before-update.json'});
 log('warn','Настройки восстановлены из копии перед обновлением. Версия приложения не изменялась.');
 return {ok:true,message:'Настройки восстановлены из копии перед обновлением. Версия приложения не изменялась.',settings:preferences(settings)};
});
safeHandle('settings-backup',()=>{
 if(!automaticSettingsBackup())return {ok:false,message:'Не удалось создать копию.'};
 return {ok:true,message:'Копия настроек без токенов и ключей сохранена в папке backups.'};
});
safeHandle('twitch-diagnostic',async()=>{
 if(diagnosticBusy||Date.now()-lastDiagnosticAt<10000)return {ok:false,message:'Подожди 10 секунд между проверками.'};
 diagnosticBusy=true;lastDiagnosticAt=Date.now();
 try{const token=await validateTwitchToken(axios,getToken(),settings.botUsername);const changed=!!activeConnectionSettings&&(activeConnectionSettings.username!==settings.botUsername||activeConnectionSettings.channel!==settings.twitchChannel||activeConnectionSettings.token!==settings.oauthEncrypted);
 const result=diagnosis(token,botStatus(),metrics,roomJoined&&!changed);
 if(changed){result.advice='Настройки подключения изменены. Перезапусти бота, чтобы проверить новый аккаунт или канал.';result.latency=null;}
 return {ok:true,result};}
 finally{diagnosticBusy=false;}
});
safeHandle('logs-export',async(_e,filter={})=>{
 const level=['info','warn','error'].includes(filter?.level)?filter.level:'all';
 const query=String(filter?.query||'').slice(0,200).toLowerCase();
 const selected=logBuffer.filter(e=>(level==='all'||e.level===level)&&e.message.toLowerCase().includes(query));
 const {filePath,canceled}=await dialog.showSaveDialog(win,{defaultPath:'cgamer-events-'+new Date().toISOString().slice(0,10)+'.txt',filters:[{name:'Text',extensions:['txt']}]});
 if(canceled||!filePath)return {ok:false,message:'Экспорт отменён.'};
 try{fs.writeFileSync(filePath,selected.map(e=>e.time+' ['+e.level+'] '+e.message).join('\n'),'utf8');return {ok:true,message:'Экспортировано записей: '+selected.length};}catch{return {ok:false,message:'Не удалось сохранить журнал.'};}
});
safeHandle('backup-create', async () => {
  if (!fs.existsSync(profilesPath)) return { ok: false, message: 'Файл профилей пока не создан.' };
  const { filePath, canceled } = await dialog.showSaveDialog(win, { title: 'Сохранить резервную копию профилей', defaultPath: `cgamer-profiles-${new Date().toISOString().slice(0,10)}.json`, filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (canceled || !filePath) return { ok: false, message: 'Сохранение отменено.' };
  try{fs.copyFileSync(profilesPath, filePath); return { ok: true, message: 'Резервная копия сохранена.' };}catch(e){log('error','Не удалось создать резервную копию.');return {ok:false,message:'Не удалось сохранить копию.'};}
});
safeHandle('appearance-save',(_e,input={})=>{
 const previous=settings;settings={...settings,theme:input.theme==='light'?'light':'dark',zoom:[80,90,100,110,125].includes(Number(input.zoom))?Number(input.zoom):100};
 try{saveSettings();win?.webContents.setZoomFactor(settings.zoom/100);return {ok:true,message:'Внешний вид сохранён.'};}catch{settings=previous;return {ok:false,message:'Не удалось сохранить внешний вид.'};}
});
safeHandle('twitch-device-connect',async()=>{
 if(deviceAuthBusy)return {ok:false,message:'Авторизация Twitch уже выполняется.'};
 deviceAuthBusy=true;
 try{
  const device=await axios.post('https://id.twitch.tv/oauth2/device',new URLSearchParams({client_id:TWITCH_CLIENT_ID,scopes:'chat:read chat:edit'}),{timeout:15000,maxRedirects:0,headers:{'Content-Type':'application/x-www-form-urlencoded'}});
  const d=device.data||{};if(!d.device_code||!d.user_code||!d.verification_uri)throw new Error('Twitch не вернул код устройства.');
  await shell.openExternal(d.verification_uri);
  if(win&&!win.isDestroyed())win.webContents.send('twitch-device-code',{userCode:d.user_code,verificationUri:d.verification_uri});
  let interval=Math.max(5,Number(d.interval)||5),deadline=Date.now()+Math.max(60,Number(d.expires_in)||600)*1000;
  while(Date.now()<deadline){await new Promise(r=>setTimeout(r,interval*1000));
   try{const token=await axios.post('https://id.twitch.tv/oauth2/token',new URLSearchParams({client_id:TWITCH_CLIENT_ID,device_code:d.device_code,grant_type:'urn:ietf:params:oauth:grant-type:device_code'}),{timeout:15000,maxRedirects:0,headers:{'Content-Type':'application/x-www-form-urlencoded'}});
    const a=token.data||{};if(!a.access_token||!a.refresh_token)throw new Error('Неполный ответ Twitch.');
    const valid=await validateTwitchToken(axios,'oauth:'+a.access_token,settings.botUsername);if(!valid.ok)return {ok:false,message:valid.message};
    const previous=settings;settings={...settings,oauthEncrypted:encryptSecret('oauth:'+a.access_token),oauthRefreshEncrypted:encryptSecret(a.refresh_token)};
    try{saveSettings();refreshSecrets();publishPlatforms();}catch(e){settings=previous;throw e;}
    if(win&&!win.isDestroyed())win.webContents.send('twitch-device-code',{complete:true});
    log('info','Авторизация Twitch успешно сохранена в защищённом хранилище.');return {ok:true,hasToken:true,message:'Twitch подключён. Токены сохранены защищённо; Access Token будет обновляться автоматически.'};
   }catch(e){const code=e.response?.data?.message||e.response?.data?.error||'';if(code==='authorization_pending')continue;if(code==='slow_down'){interval+=5;continue;}if(code==='expired_token')return {ok:false,message:'Код авторизации истёк. Нажми «Подключить Twitch» ещё раз.'};if(code==='access_denied')return {ok:false,message:'Авторизация Twitch отклонена.'};throw e;}
  }
  return {ok:false,message:'Время ожидания истекло. Запусти подключение заново.'};
 }catch(e){log('warn','Не удалось выполнить авторизацию Twitch через устройство.');return {ok:false,message:'Не удалось подключиться к Twitch. Проверь интернет и Client ID приложения.'};}
 finally{deviceAuthBusy=false;}
});
safeHandle('twitch-eventsub-device-connect',async()=>{
 if(deviceAuthBusy)return {ok:false,message:'Авторизация Twitch уже выполняется.'};
 deviceAuthBusy=true;
 try{
  const scopes='channel:read:subscriptions bits:read moderator:read:followers channel:read:redemptions moderator:read:chatters clips:edit';
  const device=await axios.post('https://id.twitch.tv/oauth2/device',new URLSearchParams({client_id:TWITCH_CLIENT_ID,scopes}),{timeout:15000,maxRedirects:0,headers:{'Content-Type':'application/x-www-form-urlencoded'}});
  const d=device.data||{};if(!d.device_code||!d.user_code||!d.verification_uri)throw new Error('Twitch не вернул код устройства.');
  await shell.openExternal(d.verification_uri);
  if(win&&!win.isDestroyed())win.webContents.send('twitch-eventsub-device-code',{userCode:d.user_code,verificationUri:d.verification_uri});
  let interval=Math.max(5,Number(d.interval)||5),deadline=Date.now()+Math.max(60,Number(d.expires_in)||600)*1000;
  while(Date.now()<deadline){await new Promise(r=>setTimeout(r,interval*1000));
   try{const token=await axios.post('https://id.twitch.tv/oauth2/token',new URLSearchParams({client_id:TWITCH_CLIENT_ID,device_code:d.device_code,grant_type:'urn:ietf:params:oauth:grant-type:device_code'}),{timeout:15000,maxRedirects:0,headers:{'Content-Type':'application/x-www-form-urlencoded'}});
    const a=token.data||{};if(!a.access_token||!a.refresh_token)throw new Error('Неполный ответ Twitch.');
    const access='oauth:'+a.access_token;const valid=await validateTwitchToken(axios,access,'',['channel:read:subscriptions','bits:read','moderator:read:followers','moderator:read:chatters']);
    if(!valid.ok)return {ok:false,message:valid.message};
    const required=['channel:read:subscriptions','bits:read','moderator:read:followers','moderator:read:chatters'];
    const missing=required.filter(scope=>!valid.scopes?.includes(scope));
    if(missing.length)return {ok:false,message:'Twitch не выдал необходимые разрешения: '+missing.join(', ')+'. Повтори подключение и подтверди все разрешения.'};
    const previous=settings;const username=String(valid.login).toLowerCase();const accessEncrypted=encryptSecret(access),refreshEncrypted=encryptSecret(a.refresh_token);const accounts=(settings.eventsubAccounts||[]).filter(x=>String(x.username).toLowerCase()!==username);accounts.push({username,accessEncrypted,refreshEncrypted});settings={...settings,eventsubAccounts:accounts,activeEventSubUsername:username,eventsubOAuthEncrypted:accessEncrypted,eventsubOAuthRefreshEncrypted:refreshEncrypted};
    try{saveSettings();refreshSecrets();publishPlatforms();}catch(e){settings=previous;throw e;}
    if(win&&!win.isDestroyed())win.webContents.send('twitch-eventsub-device-code',{complete:true});
    log('info','OAuth EventSub сохранён для '+username+'. Аккаунт добавлен в список; чат-бот не изменён.');
    if(bot?.connected){log('info','Перезапусти бота, чтобы применить новую авторизацию EventSub.');}
    return {ok:true,username,hasEventSubToken:true,message:'Аккаунт '+username+' добавлен и выбран для EventSub. Чат-бот cgamer_bot не изменён.'};
   }catch(e){const code=e.response?.data?.message||e.response?.data?.error||'';if(code==='authorization_pending')continue;if(code==='slow_down'){interval+=5;continue;}if(code==='expired_token')return {ok:false,message:'Код авторизации истёк. Нажми подключение EventSub ещё раз.'};if(code==='access_denied')return {ok:false,message:'Авторизация Twitch отклонена.'};throw e;}
  }
  return {ok:false,message:'Время ожидания истекло. Запусти подключение EventSub заново.'};
 }catch(e){log('warn','Не удалось выполнить авторизацию Twitch EventSub через устройство.');return {ok:false,message:'Не удалось подключить владельца канала к EventSub. Проверь интернет и повтори попытку.'};}
 finally{deviceAuthBusy=false;}
});
safeHandle('twitch-eventsub-select',async(_e,username)=>{
 const selected=String(username||'').trim().toLowerCase();if(!/^[a-z0-9_]{1,25}$/.test(selected))return {ok:false,message:'Некорректный логин Twitch.'};
 const account=(settings.eventsubAccounts||[]).find(x=>String(x.username).toLowerCase()===selected);if(!account)return {ok:false,message:'Этот Twitch-аккаунт ещё не подключён.'};
 const previous=settings;settings={...settings,activeEventSubUsername:selected,eventsubOAuthEncrypted:account.accessEncrypted,eventsubOAuthRefreshEncrypted:account.refreshEncrypted||''};
 try{saveSettings();refreshSecrets();publishPlatforms();}catch{settings=previous;return {ok:false,message:'Не удалось сохранить выбранный аккаунт.'};}
 if(bot?.connected)log('info','Выбран EventSub-аккаунт '+selected+'. Перезапусти бота для применения.');
 return {ok:true,username:selected,message:'Активный аккаунт EventSub: '+selected+'. Перезапусти бота для применения.'};
});
safeHandle('twitch-eventsub-logout',async()=>{
 const selected=String(settings.activeEventSubUsername||'').toLowerCase();if(!selected)return {ok:true,message:'Нет выбранного аккаунта EventSub.'};
 const previous=settings;const accounts=(settings.eventsubAccounts||[]).filter(x=>String(x.username).toLowerCase()!==selected);const next=accounts[0]||null;
 settings={...settings,eventsubAccounts:accounts,activeEventSubUsername:next?.username||'',eventsubOAuthEncrypted:next?.accessEncrypted||'',eventsubOAuthRefreshEncrypted:next?.refreshEncrypted||''};
 try{saveSettings();refreshSecrets();publishPlatforms();}catch{settings=previous;return {ok:false,message:'Не удалось удалить аккаунт EventSub.'};}
 log('info','Удалён EventSub-аккаунт '+selected+'. Остальные аккаунты сохранены.');
 return {ok:true,username:settings.activeEventSubUsername,message:next?'Аккаунт '+selected+' удалён. Выбран '+next.username+'. Перезапусти бота.':'Аккаунт '+selected+' удалён. Других аккаунтов EventSub нет.'};
});
safeHandle('token-test',async(_e,input={})=>validateTwitchToken(axios,typeof input.oauth==='string'&&input.oauth.trim()?input.oauth.trim():getToken(),String(input.botUsername||settings.botUsername)));
safeHandle('provider-test',async()=>{
 if(Date.now()-lastTest<30000)return {ok:false,message:'Повтори проверку через 30 секунд.'};lastTest=Date.now();
 try{const from=settings.translationTarget==='en'?'ru':'en';const text=from==='ru'?'Проверка перевода':'Translation test';const result=await createProviderRequester(axios,settings,getProviderKey())(text,from,settings.translationTarget);return {ok:!!result,message:result?'Сервис ответил на тестовую фразу.':'Сервис не вернул перевод.'};}catch{return {ok:false,message:'Сервис недоступен, проверь ключ, адрес и языковую пару.'};}
});
safeHandle('faults-get',()=>faults);
safeHandle('diagnostic-copy',()=>{clipboard.writeText(JSON.stringify({version:app.getVersion(),platform:process.platform,connectionState,roomJoined,metrics,faults:faults.map(x=>({kind:x.kind,time:x.time})),updateState:updates.getState().status},null,2));return {ok:true,message:'Диагностика без токенов, имён и сообщений скопирована.'};});
safeHandle('logs-copy',(_e,filter={})=>{const level=filter?.level||'all',query=String(filter?.query||'').toLowerCase();clipboard.writeText(logBuffer.filter(e=>(level==='all'||e.level===level)&&e.message.toLowerCase().includes(query)).map(e=>e.time+' ['+e.level+'] '+e.message).join('\n'));return {ok:true,message:'Журнал скопирован. Проверь личные данные перед отправкой.'};});
safeHandle('settings-export',async()=>{
 const {filePath,canceled}=await dialog.showSaveDialog(win,{defaultPath:'cgamer-preferences.json',filters:[{name:'JSON',extensions:['json']}]});
 if(canceled||!filePath)return {ok:false,message:'Экспорт отменён.'};
 try{atomicJson(filePath,safePreferences(settings,secretValues));return {ok:true,message:'Настройки экспортированы без токенов и ключей.'};}catch{return {ok:false,message:'Ошибка экспорта.'};}
});
safeHandle('settings-import',async()=>{
 if(bot||restartTimer)return {ok:false,message:'Сначала останови бота.'};
 const {filePaths,canceled}=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:'JSON',extensions:['json']}]});
 if(canceled)return {ok:false,message:'Импорт отменён.'};
 try{const imported=importPreferences(readJson(filePaths[0],1024*1024));const confirm=await dialog.showMessageBox(win,{type:'warning',message:'Заменить настройки? Токены и ключи останутся локальными.',buttons:['Отмена','Импортировать'],defaultId:0,cancelId:0});if(confirm.response!==1)return {ok:false,message:'Импорт отменён.'};if(bot||restartTimer)return {ok:false,message:'Бот запущен. Сначала останови его.'};
 const old=settings;settings={...settings,...imported};try{atomicJson(path.join(dataDir,'settings-before-import.json'),safePreferences(old,secretValues));saveSettings();}catch(e){settings=old;throw e;}
 setLoginStartup(settings.launchAtLogin);win.webContents.reload();return {ok:true,message:'Настройки импортированы.'};
 }catch{return {ok:false,message:'Не удалось импортировать настройки. Проверь формат файла.'};}
});
safeHandle('profiles-restore',async()=>{
 if(bot||restartTimer)return {ok:false,message:'Сначала останови бота.'};
 const {filePaths,canceled}=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:'JSON',extensions:['json']}]});
 if(canceled)return {ok:false,message:'Восстановление отменено.'};
 try{
  validateProfiles(readJson(filePaths[0]));
  const result=await dialog.showMessageBox(win,{type:'warning',message:'Заменить профили зрителей из выбранной копии? Текущий файл будет сохранён перед восстановлением.',buttons:['Отмена','Восстановить'],defaultId:0,cancelId:0});
  if(result.response!==1)return {ok:false,message:'Восстановление отменено.'};
  if(bot||restartTimer)return {ok:false,message:'Бот запущен. Сначала останови его.'};
  const backup=restoreProfiles({sourceFile:filePaths[0],destinationFile:profilesPath,backupDir:path.join(dataDir,'backups')});
  log('info',backup.backupFile?'Профили восстановлены; предыдущая версия сохранена.':'Профили восстановлены из проверенной копии.');
  return {ok:true,message:backup.backupFile?'Профили восстановлены. Предыдущий файл сохранён в backups.':'Профили восстановлены.'};
 }catch(e){log('error','Восстановление профилей не выполнено: '+e.message);return {ok:false,message:'Файл некорректен или не удалось сохранить предыдущую версию. Исходные данные не заменены.'};}
});
safeHandle('release-history',()=>shell.openExternal('https://github.com/cgamerrrr/cgamer-bot-manager/releases'));
safeHandle('open-data-folder', () => require('electron').shell.openPath(dataDir));
safeHandle('diagnostic-screenshot',async(_event,options={})=>{
 if(!win||win.isDestroyed())return {ok:false,message:'Окно приложения недоступно.'};
 const image=await win.webContents.capturePage();
 const metadata={capturedAt:new Date().toISOString(),version:app.getVersion(),buildInfo:readBuildInfo(),imageSize:{width:image.getSize().width,height:image.getSize().height}};
 // Temporary frames used by region/scroll stitching are returned in memory only; never register them as report attachments.
 if(options?.persist===false)return {ok:true,dataUrl:image.toDataURL(),metadata};
 const folder=path.join(dataDir,'diagnostics');fs.mkdirSync(folder,{recursive:true});
 const stamp=new Date().toISOString().replace(/[:.]/g,'-');
 const filePath=path.join(folder,'cgamer-ui-'+stamp+'.png');
 fs.writeFileSync(filePath,image.toPNG());lastDiagnosticScreenshotPath=filePath;diagnosticScreenshotPaths.push(filePath);
 log('info','Создан скриншот для диагностики интерфейса.');
 return {ok:true,fileName:path.basename(filePath),dataUrl:image.toDataURL(),metadata};
});
safeHandle('diagnostic-screenshot-crop',async(_event,dataUrl,captureMode='selected-region')=>{
 try{
  if(typeof dataUrl!=='string'||dataUrl.length>24000000||!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(dataUrl))return {ok:false,message:'Некорректное изображение области.'};
  const buffer=Buffer.from(dataUrl.slice(dataUrl.indexOf(',')+1),'base64');
  if(!buffer.length||buffer.length>18000000)return {ok:false,message:'Размер выбранной области слишком велик.'};
  const image=require('electron').nativeImage.createFromBuffer(buffer);
  if(image.isEmpty())return {ok:false,message:'Не удалось обработать выделенную область.'};
  const folder=path.join(dataDir,'diagnostics');fs.mkdirSync(folder,{recursive:true});
  const stamp=new Date().toISOString().replace(/[:.]/g,'-');
  const mode=['selected-region','scroll-sequence'].includes(captureMode)?captureMode:'selected-region';
  const filePath=path.join(folder,'cgamer-ui-'+(mode==='scroll-sequence'?'scroll-':'region-')+stamp+'.png');
  fs.writeFileSync(filePath,image.toPNG());lastDiagnosticScreenshotPath=filePath;diagnosticScreenshotPaths.push(filePath);
  const metadata={capturedAt:new Date().toISOString(),version:app.getVersion(),buildInfo:readBuildInfo(),imageSize:{width:image.getSize().width,height:image.getSize().height},captureMode:mode};
  log('info','Создан скриншот выделенной области интерфейса.');
  return {ok:true,fileName:path.basename(filePath),dataUrl:image.toDataURL(),metadata};
 }catch(error){log('error','Не удалось сохранить выделенную область: '+error.message);return {ok:false,message:'Не удалось сохранить выделенную область.'};}
});
safeHandle('diagnostic-layout-save',async(_event,input={})=>{
 try{
  const source=input&&typeof input==='object'?input:{};
  const safe={
   capturedAt:String(source.capturedAt||new Date().toISOString()).slice(0,40),
   appVersion:app.getVersion(),
   buildInfo:readBuildInfo(),
   viewport:source.viewport&&typeof source.viewport==='object'?{
    innerWidth:Number(source.viewport.innerWidth)||0,innerHeight:Number(source.viewport.innerHeight)||0,devicePixelRatio:Number(source.viewport.devicePixelRatio)||1,
    visualViewport:source.viewport.visualViewport&&typeof source.viewport.visualViewport==='object'?{width:Number(source.viewport.visualViewport.width)||0,height:Number(source.viewport.visualViewport.height)||0,scale:Number(source.viewport.visualViewport.scale)||1}:null
   }:null,
   activePage:String(source.activePage||'').slice(0,80),
   activeNavigation:Array.isArray(source.activeNavigation)?source.activeNavigation.map(x=>String(x).slice(0,40)).slice(0,20):[],
   layout:source.layout&&typeof source.layout==='object'?source.layout:{},
   stylesheets:Array.isArray(source.stylesheets)?source.stylesheets.slice(0,30).map(x=>({href:String(x?.href||'').slice(0,200),disabled:!!x?.disabled})):[],
   note:'Содержимое DOM, тексты чата, сообщения, OAuth-токены и API-ключи не собираются.'
  };
  const folder=path.join(dataDir,'diagnostics');fs.mkdirSync(folder,{recursive:true});
  const stamp=new Date().toISOString().replace(/[:.]/g,'-'),fileName='cgamer-layout-'+stamp+'.json',filePath=path.join(folder,fileName);
  const output=JSON.stringify(safe,null,2);if(output.length>30000)return {ok:false,message:'Отчёт диагностики слишком большой.'};
  fs.writeFileSync(filePath,output,'utf8');lastDiagnosticLayoutPath=filePath;clipboard.writeText(output);
  log('info','Сохранена безопасная диагностика геометрии интерфейса.');
  return {ok:true,fileName,folder,message:'Отчёт сохранён и скопирован.'};
 }catch{return {ok:false,message:'Не удалось сохранить диагностику интерфейса.'};}
});
safeHandle('diagnostic-image-select',async()=>{
 const result=await dialog.showOpenDialog(win,{title:'Выбери скриншот интерфейса',properties:['openFile'],filters:[{name:'Изображения',extensions:['png','jpg','jpeg','webp']}]});
 if(result.canceled||!result.filePaths?.[0])return {ok:false,canceled:true};
 const selected=path.resolve(result.filePaths[0]);
 const image=require('electron').nativeImage.createFromPath(selected);
 if(image.isEmpty())return {ok:false,message:'Не удалось прочитать выбранное изображение.'};
 const folder=path.join(dataDir,'diagnostics');fs.mkdirSync(folder,{recursive:true});
 const stamp=new Date().toISOString().replace(/[:.]/g,'-');
 const extension=path.extname(selected).toLowerCase()||'.png';
 const filePath=path.join(folder,'cgamer-ui-'+stamp+extension);
 fs.copyFileSync(selected,filePath);lastDiagnosticScreenshotPath=filePath;diagnosticScreenshotPaths.push(filePath);
 log('info','Добавлено изображение для диагностики интерфейса.');
 return {ok:true,fileName:path.basename(filePath),dataUrl:image.toDataURL(),modifiedAt:fs.statSync(filePath).mtime.toISOString(),metadata:{version:app.getVersion(),buildInfo:readBuildInfo()}};
});
safeHandle('diagnostic-screenshot-queue-update',async(_event,fileNames)=>{
 if(!Array.isArray(fileNames)||fileNames.length>40||fileNames.some(name=>typeof name!=='string'||path.basename(name)!==name))return {ok:false,message:'Некорректный список скриншотов.'};
 const requested=fileNames.map(name=>diagnosticScreenshotPaths.find(file=>path.basename(file)===name)).filter(Boolean);
 if(requested.length!==fileNames.length||new Set(requested).size!==requested.length)return {ok:false,message:'Один из скриншотов больше недоступен.'};
 const keep=new Set(requested);
 for(const file of diagnosticScreenshotPaths){if(!keep.has(file)){try{if(fs.existsSync(file))fs.unlinkSync(file);}catch{}}}
 diagnosticScreenshotPaths.splice(0,diagnosticScreenshotPaths.length,...requested);
 lastDiagnosticScreenshotPath=requested[requested.length-1]||null;
 lastDiagnosticReportPath=null;lastDiagnosticJsonPath=null;
 return {ok:true,count:requested.length};
});
safeHandle('diagnostic-report-save',async(_event,description)=>{
 const screenshots=diagnosticScreenshotPaths.filter(file=>file&&fs.existsSync(file));
 if(!screenshots.length)return {ok:false,message:'Сначала сделай хотя бы один скриншот.'};
 const descriptionText=typeof description==='string'?description:description&&typeof description==='object'?String(description.description||description.message||JSON.stringify(description)):String(description||'');
 const text=descriptionText.trim().slice(0,3000);
 if(!text)return {ok:false,message:'Добавь краткое описание проблемы.'};
 const folder=path.dirname(screenshots[screenshots.length-1]);
 const reportPath=path.join(folder,'cgamer-diagnostic-'+Date.now()+'.md');
 const jsonPath=reportPath.replace(/\\.md$/,'.json');
 const safeDescription=redact(text,secretValues);
 const capturedAt=new Date().toISOString(),buildInfo=readBuildInfo();
 const screenshotNames=screenshots.map((file,index)=>({file,name:'screenshot-'+String(index+1).padStart(2,'0')+(path.extname(file).toLowerCase()||'.png')}));
 const report=[
  '# Диагностика интерфейса CGamer Bot Manager','',
  '- Дата и время: '+capturedAt,
  '- Версия приложения: '+app.getVersion(),
  '- Номер билда: '+(buildInfo.buildNumber??'—'),
  '- Попытка сборки: '+(buildInfo.runAttempt??'—'),
  '- Git commit: '+(buildInfo.commit||'—'),
  '- Ветка: '+(buildInfo.branch||'—'),
  '- Время сборки: '+(buildInfo.builtAt||'—'),
  '- Количество скриншотов: '+screenshots.length,
  ...screenshotNames.map(item=>'- Скриншот: '+item.name),
  '',
  '## Описание проблемы','',
  safeDescription,'',
  '## Безопасность',
  'Проверь все скриншоты на наличие токенов, паролей и личных данных перед отправкой.'
 ].join('\n');
 fs.writeFileSync(reportPath,report,'utf8');
 fs.writeFileSync(jsonPath,JSON.stringify({format:'cgamer-ui-diagnostic',schema:2,capturedAt,app:{name:'CGamer Bot Manager',version:app.getVersion()},build:buildInfo,screenshots:screenshotNames.map(item=>path.basename(item.file)),description:safeDescription},null,2),'utf8');
 lastDiagnosticReportPath=reportPath;lastDiagnosticJsonPath=jsonPath;
 log('info','Подготовлен пакет диагностики интерфейса: '+screenshots.length+' скриншотов.');
 return {ok:true,fileName:path.basename(reportPath),jsonFileName:path.basename(jsonPath),folder,screenshotCount:screenshots.length};
});
safeHandle('diagnostics-folder-open',()=>{
 const folder=path.join(dataDir,'diagnostics');fs.mkdirSync(folder,{recursive:true});return shell.openPath(folder);
});
safeHandle('diagnostic-issue-open',()=>shell.openExternal('https://github.com/cgamerrrr/cgamer-ui-diagnostics/issues/new?template=ui-diagnostic.yml'));
function diagnosticGitHubOperation(operation){
 return Promise.resolve().then(operation).catch(error=>{
  const status=Number(error?.response?.status||0);
  const message=status===404?'Не найден приватный cgamer-ui-diagnostics или у аккаунта нет доступа к нему.':
   status===401?'GitHub отклонил авторизацию. Подключи аккаунт заново.':
   status===403?'GitHub запретил запись. Проверь разрешение repo и права записи в репозиторий.':
   String(error?.message||'Не удалось выполнить операцию GitHub.').slice(0,240);
  log('warn','GitHub диагностика: '+message);
  return {ok:false,message};
 });
}
safeHandle('diagnostic-github-state',()=>diagnosticGitHub.state());
safeHandle('diagnostic-github-start',(_event,clientId)=>diagnosticGitHubOperation(()=>diagnosticGitHub.startDeviceFlow(clientId)));
safeHandle('diagnostic-github-poll',()=>diagnosticGitHubOperation(()=>diagnosticGitHub.pollDeviceFlow()));
safeHandle('diagnostic-github-open-auth',()=>diagnosticGitHub.openAuthorizationPage('https://github.com/login/device'));
safeHandle('diagnostic-github-disconnect',()=>diagnosticGitHub.disconnect());
safeHandle('diagnostic-github-send',async(_event,description)=>diagnosticGitHubOperation(async()=>{
 const screenshots=diagnosticScreenshotPaths.filter(file=>file&&fs.existsSync(file));
 if(!screenshots.length)return {ok:false,message:'Сначала сделай скриншот приложения.'};
 const reportPath=lastDiagnosticReportPath,jsonPath=lastDiagnosticJsonPath;
 if(!fs.existsSync(reportPath)||!fs.existsSync(jsonPath))return {ok:false,message:'Сначала нажми «Подготовить обращение».'};
 const result=await diagnosticGitHub.sendDiagnostic({screenshotPath:lastDiagnosticScreenshotPath,screenshotPaths:screenshots,reportPath,jsonPath,layoutPath:lastDiagnosticLayoutPath,description:String(description||''),appVersion:app.getVersion()});
 log('info','Диагностика интерфейса отправлена в приватный GitHub-репозиторий. Обращение #'+result.issueNumber+'.');
 return result;
}));

const primary=app.requestSingleInstanceLock();
if(!primary)app.quit();
else {app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.show();win.focus();}});
app.whenReady().then(() => {
  fishingObs.start();
  monthlyFishingTimer=setInterval(checkMonthlyFishing,60000);monthlyFishingTimer.unref();
  loadSettings();
  channelCredentials=createChannelCredentials({file:path.join(dataDir,'channel-credentials.json'),safeStorage,onSecret:secret=>{secretValues=[...new Set([...secretValues,secret])].slice(-30);}});
  platformAccounts=createPlatformAccounts({axios,safeStorage,file:path.join(dataDir,'platform-accounts.json'),onChat:publishIncomingChat,onChange:publishPlatforms,onSecret:secret=>{secretValues=[...new Set([...secretValues,secret])].slice(-30);}});
  youtubeAccounts=createYouTubeAccounts({axios,safeStorage,file:path.join(dataDir,'youtube-account.json'),onChat:publishIncomingChat,onChange:publishPlatforms,openExternal:url=>shell.openExternal(url)});
  goodGameChat=createGoodGameChat({onChat:publishIncomingChat,onChange:publishPlatforms});
  platformRuntime=createPlatformRuntime({
    onMessage:entry=>{
       // Every platform, including Twitch, must enter the same unified chat
       // store before the message is forwarded to the shared command engine.
       publishChat(entry.platform,entry);
       if(bot?.connected)bot.send({type:'platform-chat-message',entry},()=>{});
     },
    onChange:()=>publishPlatforms()
  });
  platformRuntime.register({id:'twitch:primary',platform:'twitch',adapter:{connect:async()=>({ok:true,channel:settings.twitchChannel}),disconnect:async()=>({ok:true}),send:requestTwitchPlatformSend},capabilities:{chatRead:true,chatWrite:true},channel:settings.twitchChannel});
  platformRuntime.register({id:'kick:primary',platform:'kick',adapter:{connect:()=>platformAccounts.start(),disconnect:()=>platformAccounts.stop(),send:text=>platformAccounts.send(text)},capabilities:{chatRead:true,chatWrite:true}});
  platformRuntime.register({id:'youtube:primary',platform:'youtube',adapter:{connect:()=>youtubeAccounts.startChat(),disconnect:()=>youtubeAccounts.stopChat(),send:text=>youtubeAccounts.send(text)},capabilities:{chatRead:true,chatWrite:true}});
  platformRuntime.register({id:'goodgame:primary',platform:'goodgame',adapter:{connect:config=>goodGameChat.start(config),disconnect:()=>goodGameChat.stop(),send:async()=>({ok:false,message:'Отправка недоступна: гостевой чат GoodGame работает только на чтение.'})},capabilities:{chatRead:true,chatWrite:false}});
  channelConnections=createChannelConnections({registry:channelRegistry,runtime:platformRuntime,adapterFactories:{twitch:(channel,connectionId)=>{
    const account=channelCredentials.get(channel.id),token=channelCredentials.getToken(channel.id);
    if(!account?.username||!token)throw Error('Missing Twitch account credentials');
    return createTwitchChannelAdapter({Client:tmi.Client,channel:channel.handle,connectionId,token,username:account.username,onMessage:entry=>platformRuntime.publish(connectionId,entry)});
  },goodgame:(channel,connectionId)=>{
    const account=channelCredentials.get(channel.id),token=channelCredentials.getToken(channel.id);
    const auth=account?.username&&token?{userId:account.username,token}:{userId:'0',token:''};
    const chat=createGoodGameChat({resolveChannelId:async handle=>{
      const headers={'Accept':'application/json','User-Agent':'CGamer-Bot-Manager/1.27'};
      const unwrap=payload=>payload?.data??payload;
      const normalizeId=value=>normalizeGoodGameChannelId(value);
      const streamReference=(payload,allowRootId=false)=>{
        const seen=new Set(), queue=[{value:unwrap(payload),depth:0,nested:false}];
        while(queue.length){
          const current=queue.shift(), value=current.value;
          if(!value||typeof value!=='object'||seen.has(value)||current.depth>7)continue;
          seen.add(value);
          if(Array.isArray(value)){for(const item of value)queue.push({value:item,depth:current.depth+1,nested:current.nested});continue;}
          const key=String(value.channel_key??value.channelkey??value.stream_key??value.streamkey??'').trim();
          const directId=normalizeId(value.channel_id??value.stream_id??((current.nested||allowRootId)?value.id:''));
          if(directId||key)return {id:directId,key};
          for(const [name,child] of Object.entries(value)){
            if(!child||typeof child!=='object')continue;
            const streamLike=/channel|stream/i.test(name);
            queue.push({value:child,depth:current.depth+1,nested:current.nested||streamLike});
          }
        }
        return null;
      };
      const resolveKey=async key=>{
        if(!key)return '';
        try{
          const current=await axios.get('https://goodgame.ru/api/4/stream/'+encodeURIComponent(key)+'/',{headers,timeout:15000});
          const ref=streamReference(current?.data,true);
          if(ref?.id)return ref.id;
        }catch{}
        try{
          const legacy=await axios.get('https://goodgame.ru/api/getchannelstatus',{params:{id:key,fmt:'json'},headers,timeout:15000});
          const ref=streamReference(legacy?.data,true);
          if(ref?.id)return ref.id;
        }catch{}
        return '';
      };
      if(handle.startsWith('user:')){
        const userId=handle.slice(5);
        // Resolve the profile first: the numeric user ID is not the chat channel ID.
        for(const endpoint of [
          'https://goodgame.ru/api/4/user/'+encodeURIComponent(userId)+'/view',
          'https://goodgame.ru/api/4/users/'+encodeURIComponent(userId)
        ]){
          try{
            const profile=await axios.get(endpoint,{headers,timeout:15000});
            const ref=streamReference(profile?.data);
            if(ref?.id)return ref.id;
            if(ref?.key){
              const id=await resolveKey(ref.key);
              if(id)return id;
            }
          }catch{}
        }
        return '';
      }
      return await resolveKey(handle);
    },onChat:entry=>platformRuntime.publish(connectionId,{...entry,connectionId}),onChange:publishPlatforms});
    return {adapter:{connect:config=>chat.start({...config,handle:channel.handle,auth}),disconnect:()=>chat.stop(),send:text=>chat.send(text)},capabilities:{chatRead:true,chatWrite:auth.userId!=='0'},channel:channel.handle,getStatus:()=>chat.snapshot(),cleanup:()=>chat.shutdown()};
  }},onChange:publishPlatforms});
  // Restore saved GoodGame channel connections on every application start.
  // The registry persists channel links; runtime adapters are intentionally
  // recreated after launch, so reconnect them once the factories are ready.
  for(const channel of channelRegistry.list()){
    if(channel.platform==='goodgame'||(channel.platform==='twitch'&&channelCredentials.getToken(channel.id))){
      void channelConnections.connect(channel.id).then(result=>{
        if(!result?.ok)log('warn','Автоподключение GoodGame ('+channel.handle+') не выполнено: '+(result?.message||'неизвестная ошибка'));
        publishPlatforms();
      }).catch(()=>log('warn','Не удалось восстановить подключение GoodGame ('+channel.handle+').'));
    }
  }
  createWindow(); createTray(); setLoginStartup(settings.launchAtLogin);
  studioOverlay=studioOverlayService({directory:path.join(__dirname,'renderer'),mediaDirectory:path.join(dataDir,'studio-media'),onDonation:p=>recordStudioEvent('donation',p)});
  try{if(fs.existsSync(studioDonationKeyFile))studioOverlay.setDonationKey(getStudioDonationKey());}catch{}
  publishStudioWidgets();
  installStudioKeys();
  studioTimer=setInterval(async()=>{
   if(studioPollBusy)return;studioPollBusy=true;
   try{
    studioPro.tick();studioGames.tick();
    if(studioObs.isReady()&&studioPro.config().autoReport){
     const status=await studioObs.streamStatus();
     if(status.outputActive&&!studioObsSeenLive){studioObsSeenLive=true;studioAutoSession=studioPro.currentSession()?.source==='obs'?studioPro.currentSession():studioPro.currentSession()?null:studioPro.start('obs');}
     else if(!status.outputActive&&studioObsSeenLive){studioObsSeenLive=false;if(studioPro.isCurrentSession(studioAutoSession))studioPro.end();studioAutoSession=null;}
     else if(!status.outputActive&&studioPro.currentSession()?.source==='obs'){studioPro.end();studioAutoSession=null;}
    }else if(!studioPro.config().autoReport){studioObsSeenLive=false;studioAutoSession=null;}
    publishStudioWidgets();
   }catch{}finally{studioPollBusy=false;}
  },30000);studioTimer.unref?.();
  startBackupSchedule();
  clearInterval(scheduleTimer);scheduleTimer=setInterval(()=>runAutomationSchedules(),15000);scheduleTimer.unref?.();
  updates.start();
  if (settings.autoStartBot && getToken()) startBot();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); else { win.show(); win.focus(); } });
});
app.on('before-quit', e => {
 if(!studioStopped){
  studioStopped=true;clearInterval(studioTimer);studioObs.disconnect();studioOverlay?.close();
  for(const key of studioKeys)globalShortcut.unregister(key);
  try{studioPro.flush();}catch{}
 }
 console.error('[shutdown-trace] before-quit', {quitReady,quitting,hasFinalizer:typeof completeShutdown==='function'});
 clearInterval(scheduleTimer);scheduleTimer=null;
 if(quitReady){console.error('[shutdown-trace] already ready; requesting quit');app.quit();return;}
 e.preventDefault();
 if(quitting){
  console.error('[shutdown-trace] repeated request; entering finalizer');
  try{completeShutdown?.();}catch(error){console.error('[shutdown-trace] finalizer threw',error);}
  if(!quitReady){quitReady=true;try{console.error('[shutdown-trace] repeated request fallback app.quit');app.quit();}catch(error){console.error('[shutdown-trace] app.quit threw',error);}}
  return;
 }
 quitting=true;
 console.error('[shutdown-trace] starting shutdown');
 let shutdownFinished=false;
 let shutdownFallback=null;
 const finishShutdown=()=>{
  if(shutdownFinished)return;
  shutdownFinished=true;
  try{
   if(shutdownFallback)clearTimeout(shutdownFallback);
   // Persistence is best-effort; it must never block application exit.
   try{flushJournal();}catch{}
   try{flushManagerEvents();}catch{}
   try{viewerHistory.flush();}catch{try{log('warn','Не удалось сохранить историю зрителей.');}catch{}}
   try{if(viewerAnalyticsTimer)clearTimeout(viewerAnalyticsTimer);viewerAnalyticsTimer=null;flushViewerActivity(path.join(dataDir,'viewer-analytics.json'));}catch{try{log('warn','Не удалось сохранить аналитику зрителей перед выходом.');}catch{}}
  }finally{
   completeShutdown=null;
   quitReady=true;
   try{console.error('[shutdown-trace] finalizer app.quit');app.quit();}catch(error){console.error('[shutdown-trace] finalizer app.quit threw',error);}
  }
 };
 completeShutdown=finishShutdown;
 // Independent hard deadline: never wait indefinitely for platform or bot shutdown.
 shutdownFallback=setTimeout(()=>{console.error('[shutdown-trace] hard deadline fired');try{bot?.kill();}catch{}finishShutdown();},4000);
 const shutdownTasks=[];
 for(const shutdown of [
  ()=>platformRuntime?.shutdown(),
  ()=>platformAccounts?.shutdown(),
  ()=>youtubeAccounts?.shutdown(),
  ()=>channelConnections?.shutdown(),
  ()=>channelCredentials?.shutdown(),
  ()=>goodGameChat?.shutdown()
 ]){
  try{shutdownTasks.push(Promise.resolve(shutdown()));}catch{}
 }
 stoppingByUser=true;clearTimeout(restartTimer);restartTimer=null;clearInterval(backupTimer);
 try{updates.stop();}catch{}
 let botShutdown;
 try{botShutdown=Promise.resolve(stopAndWait()).catch(()=>{try{bot?.kill();}catch{}});}
 catch{try{bot?.kill();}catch{}botShutdown=Promise.resolve();}
 Promise.allSettled([...shutdownTasks,botShutdown]).then(finishShutdown,finishShutdown);
});}
app.on('will-quit',()=>{clearInterval(monthlyFishingTimer);fishingObs.close();});
app.on('window-all-closed', () => {});
