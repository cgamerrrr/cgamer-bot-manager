'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const {NsisUpdater} = require('electron-updater');
const {createUpdateController,isNewerStable,isNewerForChannel,CHECK_INTERVAL_MS} = require('../update-controller');
const pkg = require('../package.json');
const lock = require('../package-lock.json');
const nextTick=()=>new Promise(r=>setImmediate(r));

test('semantic comparison incl 1.2.10, equal, older, invalid, build metadata and prereleases',()=>{
  for(const [current,next,expected] of [
    ['1.2.0','1.2.1',true],['1.2.1','1.2.1',false],['1.2.1','1.2.0',false],
    ['1.2.0','1.2.2',true],['1.2.1','1.2.2',true],['1.2.2','1.2.2',false],['1.2.2','1.2.3',true],['1.2.3','1.2.2',false],['1.2.2','1.2.1',false],
    ['1.2.9','1.2.10',true],['1.9.9','1.10.0',true],['1.2.1','foo',false],
    ['1.2.1','1.2.1+new',false],['1.2.1','1.2.2-beta.1',false]
  ]) assert.equal(isNewerStable(current,next),expected);
});
test('release candidates are strictly isolated by selected channel',()=>{
  assert.equal(isNewerForChannel('1.24.0','1.27.0-beta.646','latest'),false);
  assert.equal(isNewerForChannel('1.27.0-beta.646','1.27.0-beta.647','latest'),false);
  assert.equal(isNewerForChannel('1.27.0-beta.646','1.27.0','latest'),true);
  assert.equal(isNewerForChannel('1.24.0','1.27.0-beta.646','beta'),true);
  assert.equal(isNewerForChannel('1.27.0-beta.646','1.27.0-beta.647','beta'),true);
  assert.equal(isNewerForChannel('1.24.0','1.27.0','beta'),false);
  assert.equal(isNewerStable('1.24.0','1.27.0-beta.646'),false);
});
function fake(version = '1.2.1') {
  const updater = new EventEmitter();
  let checks=0, installs=0, ready=0, stopped=0, scheduled=null, canceled=null;
  updater.checkForUpdates=async()=>{checks++;};
  updater.quitAndInstall=(silent,runAfter)=>{assert.equal(silent,false);assert.equal(runAfter,true);installs++;};
  const app={isPackaged:true,getVersion:()=> version};
  const states=[];
  const controller=createUpdateController({app,updater,onState:s=>states.push(s),onReady:()=>{ready++;},beforeInstall:()=>{stopped++;},
    schedule:(fn,ms)=>{scheduled={fn,ms};return 7;},unschedule:id=>{canceled=id;}});
  return {updater,app,controller,states,stats:()=>({checks,installs,ready,stopped,scheduled,canceled})};
}
test('auto at start+6h, duplicate check blocked, download progress then install',async()=>{
  const f=fake(), {updater,controller}=f;
  controller.start();
  assert.equal(updater.autoDownload,true);
  assert.equal(updater.autoInstallOnAppQuit,false);
  assert.equal(updater.allowDowngrade,false);
  assert.notEqual(updater.allowPrerelease,true);
  assert.equal(updater.isUpdateSupported({version:'1.2.2-beta.0'}),false);
  assert.equal(f.stats().scheduled.ms,CHECK_INTERVAL_MS);
  controller.check();
  assert.equal(f.stats().checks,1);
  updater.emit('update-available',{version:'1.2.2'});
  updater.emit('download-progress',{percent:42.6});
  assert.equal(controller.getState().percent,43);
  assert.equal((await controller.install()).ok,false);
  updater.emit('update-downloaded',{version:'1.2.2'});
  assert.equal(controller.getState().status,'downloaded');
  assert.equal(f.stats().ready,1);
  controller.check();
  assert.equal(f.stats().checks,1);
  assert.equal((await controller.install()).ok,true);
  assert.equal(f.stats().stopped,1);
  assert.equal(f.stats().installs,1);
  controller.stop();
  assert.equal(f.stats().canceled,7);
  await nextTick();
});
test('switches between stable and beta channels without allowing downgrade',async()=>{
  const f=fake();
  f.controller.start();
  assert.equal(f.updater.channel,'latest');
  assert.equal(f.updater.allowPrerelease,false);
  f.updater.emit('update-not-available',{version:'1.2.1'});
  const beta=f.controller.setChannel('beta');
  assert.equal(beta.ok,true);
  assert.equal(f.updater.channel,'beta');
  assert.equal(f.updater.allowPrerelease,true);
  assert.equal(f.updater.allowDowngrade,false);
  assert.equal(f.controller.getState().channel,'beta');
  f.updater.emit('update-not-available',{version:'1.2.1'});
  const stable=f.controller.setChannel('latest');
  assert.equal(stable.ok,true);
  assert.equal(f.updater.channel,'latest');
  assert.equal(f.updater.allowPrerelease,false);
  assert.equal(f.updater.allowDowngrade,false);
  f.updater.emit('update-available',{version:'1.2.2'});
  assert.equal(f.controller.setChannel('beta').ok,false);
  f.controller.stop();
});

test('prerelease installations are pinned to beta and cannot switch to stable', async () => {
  const f = fake('1.27.0-beta.975');
  f.controller.start();
  assert.equal(f.updater.channel, 'beta');
  assert.equal(f.updater.allowPrerelease, true);
  assert.equal(f.updater.isUpdateSupported({ version: '1.27.1' }), false);
  assert.equal(f.updater.isUpdateSupported({ version: '1.27.0-beta.976' }), true);
  const stable = f.controller.setChannel('latest');
  assert.equal(stable.ok, false);
  assert.equal(f.updater.channel, 'beta');
  assert.equal(f.controller.getState().channel, 'beta');
  f.controller.stop();
});

test('stable channel never offers beta and beta channel only offers newer prereleases',async()=>{
  const f=fake('1.27.0-beta.646');
  f.controller.start();
  assert.match(f.controller.getState().message,/тестовые предварительные версии/);
  assert.equal(f.updater.channel,'beta');
  assert.equal(f.updater.isUpdateSupported({version:'1.27.0-beta.647'}),true);
  assert.equal(f.updater.isUpdateSupported({version:'1.24.0'}),false);
  assert.equal(f.updater.isUpdateSupported({version:'1.27.0'}),false);
  f.updater.emit('update-available',{version:'1.27.0-beta.647'});
  assert.equal(f.controller.getState().status,'available');
  assert.equal(f.controller.getState().version,'1.27.0-beta.647');
  assert.equal(f.controller.setChannel('latest').ok,false);
  assert.equal(f.updater.channel,'beta');
  f.controller.stop();
});

test('no update: reports installed version and does not offer downgrade',async()=>{
  const f=fake();f.controller.start();
  f.updater.emit('update-not-available',{version:'1.2.0'});
  assert.equal(f.controller.getState().version,'1.2.1');
  assert.match(f.controller.getState().message,/новее/);
  f.updater.emit('update-downloaded',{version:'1.2.0'});
  assert.equal((await f.controller.install()).ok,false);
  await nextTick();
  f.stats().scheduled.fn();
  assert.equal(f.stats().checks,2);
});
test('check/download promise rejection is shown and can be retried',async()=>{
  const f=fake();
  f.updater.checkForUpdates=async()=>({downloadPromise:Promise.reject(new Error('offline'))});
  f.controller.start();
  await nextTick();
  assert.equal(f.controller.getState().status,'error');
  assert.match(f.controller.getState().message,/offline/);
  assert.equal(f.controller.check().ok,true);
  await nextTick();
});
test('dev mode has no auto update',()=>{
  const f=fake();f.app.isPackaged=false;f.controller.start();
  assert.equal(f.stats().checks,0);
  assert.equal(f.controller.getState().status,'dev');
  assert.equal(f.controller.check().ok,false);
});
test('real electron-updater NsisUpdater comparison with stable release metadata',async()=>{
  for(const [installed,available,expected] of [
    ['1.2.0','1.2.1',true],['1.2.1','1.2.1',false],['1.2.2','1.2.1',false],['1.2.9','1.2.10',true],
    ['1.2.0','1.2.2',true],['1.2.1','1.2.2',true],['1.2.2','1.2.2',false],['1.2.2','1.2.3',true],['1.2.3','1.2.2',false]
  ]) {
    const updater=new NsisUpdater(null,{version:installed,isPackaged:true,name:'CGamer test'});
    updater.allowDowngrade=false;
    updater.isUserWithinRollout=async()=>true;
    updater.isUpdateSupported=async()=>true;
    assert.equal(await updater.isUpdateAvailable({version:available}),expected);
  }
});

test('release version matches dependency lock and updater accepts the new release',()=>{
  assert.equal(pkg.version,lock.version);
  assert.equal(pkg.version,lock.packages[''].version);
  assert.equal(isNewerStable('1.2.1',pkg.version),true);
  assert.equal(isNewerStable('1.3.0',pkg.version),true);
  assert.equal(isNewerStable(pkg.version,pkg.version),false);
});

test('installation waits for data backup and aborts if backup fails',async()=>{
 const updater=new EventEmitter();let installed=0,release;
 updater.checkForUpdates=async()=>{};updater.quitAndInstall=()=>{installed++;};
 const c=createUpdateController({app:{isPackaged:true,getVersion:()=> '1.2.3'},updater,beforeInstall:()=>new Promise((_,reject)=>{release=reject;}),schedule:()=>1,unschedule:()=>{}});
 c.start();updater.emit('update-downloaded',{version:'1.3.0'});
 const pending=c.install();assert.equal(installed,0);assert.equal((await c.install()).ok,false);
 release(Error('backup failed'));assert.equal((await pending).ok,false);assert.equal(installed,0);c.stop();
});

test('a silent updater response times out with a visible error and can be retried', async () => {
  const updater = new EventEmitter();
  let timeoutCallback = null, timeoutCleared = false, checks = 0;
  updater.checkForUpdates = () => { checks++; return Promise.resolve(); };
  updater.quitAndInstall = () => {};
  const states = [];
  const controller = createUpdateController({
    app: { isPackaged: true, getVersion: () => '1.27.0-beta.993' },
    updater,
    onState: state => states.push(state),
    schedule: () => 1,
    unschedule: () => {},
    setTimeoutFn: fn => { timeoutCallback = fn; return { unref() {} }; },
    clearTimeoutFn: () => { timeoutCleared = true; },
    checkTimeoutMs: 60 * 1000
  });
  controller.start();
  await nextTick();
  assert.equal(controller.getState().status, 'checking');
  assert.equal(checks, 1);
  timeoutCallback();
  assert.equal(controller.getState().status, 'error');
  assert.match(controller.getState().message, /не ответил за 60 секунд/);
  assert.equal(timeoutCleared, true);

  updater.checkForUpdates = () => {
    checks++;
    updater.emit('update-not-available', { version: '1.27.0-beta.993' });
    return Promise.resolve();
  };
  assert.equal(controller.check().ok, true);
  assert.equal(controller.getState().status, 'current');
  assert.equal(checks, 2);
  controller.stop();
});
