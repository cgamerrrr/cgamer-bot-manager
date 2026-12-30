'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateProfiles, preferences, readJsonRecover, validateSettingsDocument, validateFishingSettingsDocument, validateConfigProfilesDocument } = require('../data-safety');

test('validates legacy viewer profile keys', () => {
  const profiles = { viewer_1: { level: 1, xp: 5, coins: 100 } };
  assert.equal(validateProfiles(profiles), profiles);
});

test('validates namespaced profiles for independent platform connections', () => {
  const profiles = {
    '@v1:twitch:twitch:primary:viewer': { level: 2, xp: 10, coins: 150 },
    '@v1:kick:kick:primary:viewer': { level: 1, xp: 5, coins: 100 },
    '@v1:youtube:youtube:creator:viewer': { level: 1, xp: 0, coins: 100 }
  };
  assert.equal(validateProfiles(profiles), profiles);
});

test('rejects malformed namespaced keys and unsafe viewer names', () => {
  assert.throws(() => validateProfiles({ '@v1::twitch:primary:viewer': {} }), /Неверная запись профиля/);
  assert.throws(() => validateProfiles({ '@v1:twitch:twitch:primary:constructor': {} }), /Неверная запись профиля/);
  assert.throws(() => validateProfiles({ viewer: { coins: -1 } }), /Неверные числовые данные профиля/);
});

test('preferences normalize weekly bot schedules and reject invalid entries',()=>{
 const value=preferences({schedules:[
  {id:'weekday-start',action:'start',days:[1,2,2,7],time:'08:30',enabled:true},
  {id:'bad-time',action:'stop',days:[1],time:'25:90',enabled:true},
  {id:'no-days',action:'stop',days:[],time:'10:00',enabled:true}
 ]});
 assert.deepEqual(value.schedules,[{id:'weekday-start',action:'start',days:[1,2],time:'08:30',lastRun:'',enabled:true},{id:'bad-time',action:'stop',days:[1],time:'09:00',lastRun:'',enabled:true}]);
});

test('preferences preserve only supported update channels',()=>{assert.equal(preferences({updateChannel:'beta'}).updateChannel,'beta');assert.equal(preferences({updateChannel:'unknown'}).updateChannel,'latest');});

test('preserves corrupt JSON before allowing a replacement', t => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { readJsonRecover } = require('../data-safety');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cgamer-recovery-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'settings.json');
  const original = '{"broken":';
  fs.writeFileSync(file, original);
  const result = readJsonRecover(file, 1024, () => 1234);
  assert.equal(result.ok, false);
  assert.equal(result.writeBlocked, false);
  assert.equal(fs.readFileSync(result.recoveryFile, 'utf8'), original);
  assert.equal(fs.existsSync(file), true);
});
test('blocks writes when corrupt JSON cannot be preserved', t => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { readJsonRecover } = require('../data-safety');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cgamer-recovery-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'settings.json');
  fs.writeFileSync(file, '{"broken":');
  const copy = fs.copyFileSync;
  fs.copyFileSync = () => { throw Error('simulated copy failure'); };
  let result;
  try { result = readJsonRecover(file, 1024, () => 1234); } finally { fs.copyFileSync = copy; }
  assert.equal(result.ok, false);
  assert.equal(result.writeBlocked, true);
  assert.equal(fs.readFileSync(file, 'utf8'), '{"broken":');
});
test('returns defaults signal for a missing JSON file without creating a recovery copy', t => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { readJsonRecover } = require('../data-safety');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cgamer-recovery-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const result = readJsonRecover(path.join(dir, 'missing.json'));
  assert.deepEqual(result, { exists: false, ok: true, value: null, recoveryFile: '', writeBlocked: false });
});

test('rejects syntactically valid settings with malformed nested structures', () => {
  assert.equal(validateSettingsDocument({ twitchChannel: 'creator', providerKeys: { deepl: 'secret' }, eventsubAccounts: [{ username: 'creator', accessEncrypted: 'cipher' }] }), true);
  assert.equal(validateSettingsDocument({ providerKeys: [] }), false);
  assert.equal(validateSettingsDocument({ eventsubAccounts: [{ username: 42 }] }), false);
  assert.equal(validateSettingsDocument({ schedules: {} }), false);
  assert.equal(validateSettingsDocument({ commandCooldowns: { '!help': 'slow' } }), false);
});
test('backs up structurally invalid settings before recovery', t => {
  const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgamer-structure-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'settings.json'),original=JSON.stringify({providerKeys:[],eventsubAccounts:[{username:42}]});
  fs.writeFileSync(file,original);
  const result=readJsonRecover(file,1024,()=>5678,validateSettingsDocument);
  assert.equal(result.ok,false);assert.equal(result.writeBlocked,false);
  assert.equal(fs.readFileSync(result.recoveryFile,'utf8'),original);
  assert.equal(fs.readFileSync(file,'utf8'),original);
});
test('validates fishing settings nested data before normalization', () => {
  assert.equal(validateFishingSettingsDocument({command:'!рыба',fishWeights:{Окунь:10},fishCatalog:{Окунь:{points:1}}}),true);
  assert.equal(validateFishingSettingsDocument({fishWeights:[]}),false);
  assert.equal(validateFishingSettingsDocument({customFish:[null]}),false);
  assert.equal(validateFishingSettingsDocument({fishCatalog:{Окунь:'broken'}}),false);
});

test('validates configuration profile document structure', () => {
  const valid = { profiles: [{ id: 'profile-one', name: 'Основной', settings: {}, channels: [] }], activeId: 'profile-one' };
  assert.equal(validateConfigProfilesDocument(valid), true);
  assert.equal(validateConfigProfilesDocument({ profiles: 'broken' }), false);
  assert.equal(validateConfigProfilesDocument({ profiles: [{ settings: [] }] }), false);
  assert.equal(validateConfigProfilesDocument({ profiles: [{ channels: [{ channel: 42 }] }] }), false);
});
