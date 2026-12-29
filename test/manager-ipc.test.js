'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {EventEmitter}=require('node:events');
const Module=require('node:module');
test('real main IPC: quick switch, secret-free backups, diagnostic and persistent log across initial load',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-main-')),handlers=new Map();
 let quitCalled=false,quitCalls=0,quitCallStacks=[],shutdownInvocationErrors=[],mainShutdownHandler=null,listenersImmediatelyAfterRequire=null,mainRequireError=null;
 const app=new EventEmitter(),appLifecycleTrace=[],electronLoadTrace=[];
 const originalAppOn=app.on.bind(app),originalAppRemoveListener=app.removeListener.bind(app),originalAppRemoveAllListeners=app.removeAllListeners.bind(app);
 app.on=(event,...listeners)=>{appLifecycleTrace.push({action:'on',event,stack:new Error('listener registered').stack});return originalAppOn(event,...listeners);};
 app.removeListener=(event,listener)=>{appLifecycleTrace.push({action:'removeListener',event,stack:new Error('listener removed').stack});return originalAppRemoveListener(event,listener);};
 app.removeAllListeners=event=>{appLifecycleTrace.push({action:'removeAllListeners',event:event??'*',stack:new Error('listeners cleared').stack});return originalAppRemoveAllListeners(event);};
 let singleInstanceLockCalls=0;
 Object.assign(app,{getPath:()=>dir,getVersion:()=>require('../package.json').version,requestSingleInstanceLock:()=>{singleInstanceLockCalls++;return true;},whenReady:()=>Promise.resolve(),setLoginItemSettings(){},quit(){quitCalls++;quitCalled=true;quitCallStacks.push(new Error('app.quit called').stack);},isPackaged:false});
 class Window extends EventEmitter{constructor(){super();this.webContents=new EventEmitter();Object.assign(this.webContents,{send(){},setZoomFactor(){},setWindowOpenHandler(){}});}loadFile(){}isDestroyed(){return false;}}
 class Tray extends EventEmitter{setToolTip(){}setContextMenu(){}}
 const electron={app,BrowserWindow:Window,Tray,Menu:{buildFromTemplate:x=>x},ipcMain:{handle:(k,v)=>handlers.set(k,v),on:()=>{}},nativeImage:{createFromDataURL:()=>({})},safeStorage:{isEncryptionAvailable:()=>true,decryptString:x=>x.toString(),encryptString:x=>Buffer.from(x)},Notification:{isSupported:()=>false},dialog:{showMessageBox:async()=>({response:1})},shell:{},clipboard:{}};
 const initialBeforeQuitListeners=app.listenerCount('before-quit');
 const load=Module._load;
 // main.js registers Electron lifecycle listeners at module evaluation time.
 // Ensure this test evaluates it against its own isolated Electron mock rather than
 // reusing a cached module bound to a different app instance.
 const mainPath=require.resolve('../main');
 const cachedMain=require.cache[mainPath];
 delete require.cache[mainPath];
 const token='oauth:secret123456';
 fs.writeFileSync(path.join(dir,'settings.json'),JSON.stringify({autoStartBot:false,oauthEncrypted:Buffer.from(token).toString('base64'),botUsername:'demo_bot',providerKeys:{deepl:Buffer.from('provider-secret').toString('base64')}}));
 fs.writeFileSync(path.join(dir,'events.json'),JSON.stringify([{time:'2026-12-23T10:00:00Z',level:'info',message:'Previous '+token}]));
 fs.writeFileSync(path.join(dir,'settings-before-update.json'),JSON.stringify({oauthEncrypted:'oldcipher',providerKeys:{deepl:'oldkey'},theme:'light'}));
 Module._load=function(request,...args){
  if(request==='electron'){electronLoadTrace.push({request,mainLoaded:!!require.cache[mainPath]});return electron;}
  if(request==='electron-updater')return {autoUpdater:{}};
  if(request==='axios')return {get:async()=>({data:{login:'demo_bot',scopes:['chat:read','chat:edit'],expires_in:120}})};
  return load.call(this,request,...args);
 };
 try{
  require('../main');
  listenersImmediatelyAfterRequire={events:app.eventNames().map(String),beforeQuit:app.listenerCount('before-quit'),secondInstance:app.listenerCount('second-instance'),singleInstanceLockCalls};
  await new Promise(r=>setImmediate(r));
  const readyDeadline=Date.now()+5000;
  const findMainShutdownHandler=()=>app.listeners('before-quit').find(listener=>{const source=Function.prototype.toString.call(listener);return source.includes('quitReady')&&source.includes('stopAndWait');});
  while(!(mainShutdownHandler=findMainShutdownHandler())&&Date.now()<readyDeadline)await new Promise(r=>setTimeout(r,10));
  assert.ok(mainShutdownHandler,'main process should register its shutdown handler after initialization');
  const call=(key,v)=>handlers.get(key)({},v);
  const initial=await call('get-initial');
  assert.equal(initial.version,require('../package.json').version);assert.equal(initial.settings.hasToken,true);assert.ok(!JSON.stringify(initial).includes('secret123456'));assert.match(initial.logs[0].message,/скрыто/);
  assert.equal((await call('quick-settings',{commandsEnabled:false})).ok,true);
  assert.equal((await call('quick-settings',{oauth:'bad'})).ok,false);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'settings.json'))).commandsEnabled,false);
  const modules=await call('command-modules-save',['economy','games']);assert.equal(modules.ok,true);assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,'settings.json'))).disabledCommandModules,['economy','games']);assert.match(modules.message,/запусти или перезапусти/);
  const savedProfile=await call('config-profiles-save',{name:'Стрим'});
  assert.equal(savedProfile.ok,true);assert.equal(savedProfile.profiles.profiles.length,1);
  const configProfiles=JSON.parse(fs.readFileSync(path.join(dir,'configuration-profiles.json'),'utf8'));
  assert.equal(configProfiles.profiles[0].name,'Стрим');assert.ok(configProfiles.profiles[0].settings);
  assert.doesNotMatch(JSON.stringify(configProfiles),/oauthEncrypted|providerKeys|secret123456|provider-secret/);
  configProfiles.profiles[0].settings.updateChannel='beta';
  fs.writeFileSync(path.join(dir,'configuration-profiles.json'),JSON.stringify(configProfiles));
  const appliedProfile=await call('config-profiles-apply',configProfiles.profiles[0].id);
  assert.equal(appliedProfile.ok,true);assert.equal(appliedProfile.settings.botUsername,'demo_bot');assert.equal(appliedProfile.settings.updateChannel,'beta');assert.equal((await call('get-initial')).update.channel,'beta');
  const deletedProfile=await call('config-profiles-delete',configProfiles.profiles[0].id);
  assert.equal(deletedProfile.ok,true);assert.equal(deletedProfile.profiles.profiles.length,0);
  assert.equal((await call('settings-backup')).ok,true);
  const settingsAudit=(await call('get-initial')).managerEvents.filter(event=>event.type==='settings.changed');assert.ok(settingsAudit.length);assert.ok(settingsAudit.some(event=>event.payload.keys.includes('commandsEnabled')));assert.doesNotMatch(JSON.stringify(settingsAudit),/secret123456|provider-secret|oauthEncrypted|providerKeys/);
  for(const name of fs.readdirSync(path.join(dir,'backups'))){const raw=fs.readFileSync(path.join(dir,'backups',name),'utf8');assert.doesNotMatch(raw,/oauthEncrypted|providerKeys|secret123456|provider-secret/);}
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'settings-before-update.json'))).format,'cgamer-preferences');
  const beforeRollback=JSON.parse(fs.readFileSync(path.join(dir,'settings.json'),'utf8'));
  fs.writeFileSync(path.join(dir,'settings-before-update.json'),JSON.stringify({format:'cgamer-preferences',schema:1,settings:{theme:'light',botUsername:'demo_bot',twitchChannel:'demo',disabledCommandModules:['economy'],updateChannel:'beta'}}));
  const rollback=await call('settings-rollback');assert.equal(rollback.ok,true);assert.equal(rollback.settings.theme,'light');
  const afterRollback=JSON.parse(fs.readFileSync(path.join(dir,'settings.json'),'utf8'));
  assert.equal(afterRollback.oauthEncrypted,beforeRollback.oauthEncrypted);assert.equal(afterRollback.providerKeys.deepl,beforeRollback.providerKeys.deepl);assert.deepEqual(afterRollback.disabledCommandModules,['economy']);assert.equal(afterRollback.updateChannel,'beta');assert.equal((await call('get-initial')).update.channel,'beta');

  const diag=await call('twitch-diagnostic');
  assert.equal(diag.result.token.ok,true);assert.equal(diag.result.joined,false);assert.equal((await call('twitch-diagnostic')).ok,false);
  assert.equal((await call('platform-logout','twitch')).ok,true);
  const after=await call('get-initial');
  assert.equal(after.settings.hasToken,false);assert.equal(after.platforms.twitch.hasToken,false);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'settings.json'))).oauthEncrypted,'');
  assert.equal((await call('bot-start')).ok,false);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'settings.json'))).providerKeys.deepl,Buffer.from('provider-secret').toString('base64'));
 }catch(error){mainRequireError=String(error?.stack||error);throw error;
 }finally{
  // Invoke the exact main-process handler: other mocked Electron listeners must not
  // intercept the lifecycle event and make this test depend on listener ordering.
  const invokeShutdown=()=>{if(!mainShutdownHandler)return;try{mainShutdownHandler.call(app,{preventDefault(){}});}catch(error){shutdownInvocationErrors.push(String(error?.stack||error));}};
  invokeShutdown();
  // A second quit request must complete shutdown even if an earlier async stop is still pending.
  if(!quitCalled)invokeShutdown();
  const shutdownDeadline=Date.now()+10000;
  while(!mainRequireError&&!quitCalled&&Date.now()<shutdownDeadline)await new Promise(resolve=>setTimeout(resolve,25));
  try{
   assert.equal(quitCalled,true,`application should complete its asynchronous shutdown (quitCalls=${quitCalls}, handler=${Boolean(mainShutdownHandler)}, listenerCount=${app.listenerCount('before-quit')}, handlerSource=${String(mainShutdownHandler).slice(0,900)}, invocationErrors=${JSON.stringify(shutdownInvocationErrors)}, quitCallStacks=${JSON.stringify(quitCallStacks)}, mainRequireError=${JSON.stringify(mainRequireError)}, immediatelyAfterRequire=${JSON.stringify(listenersImmediatelyAfterRequire)}, lifecycleTrace=${JSON.stringify(appLifecycleTrace)}, electronLoads=${JSON.stringify(electronLoadTrace)})`);
   const raw=fs.readFileSync(path.join(dir,'events.json'),'utf8');assert.doesNotMatch(raw,/secret123456/);assert.match(raw,/Previous/);
  }finally{
   Module._load=load;
   delete require.cache[mainPath];
   if(cachedMain)require.cache[mainPath]=cachedMain;
   fs.rmSync(dir,{recursive:true,force:true});
  }
 }
});
