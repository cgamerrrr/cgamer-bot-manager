'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateProfiles, preferences } = require('../data-safety');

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
