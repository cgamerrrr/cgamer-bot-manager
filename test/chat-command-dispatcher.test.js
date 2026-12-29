'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createChatCommandDispatcher } = require('../chat-command-dispatcher');

test('dispatches aliases through canonical keys and preserves handler arguments', async () => {
  const calls = [];
  const dispatch = createChatCommandDispatcher({
    handlers: {
      profileCommand: (...args) => calls.push(['profile', ...args]),
      addRewardCommand: (...args) => calls.push(['addreward', ...args]),
      weatherCommand: async (...args) => calls.push(['weather', ...args])
    }
  });
  await dispatch({ username: 'viewer', command: '!ПРОФИЛЬ', args: [], roles: {} });
  await dispatch({ username: 'streamer', command: '!добавитьнаграду', args: ['250', 'VIP'], roles: { broadcaster: true } });
  await dispatch({ username: 'viewer', command: '!weather', args: ['London'], roles: {} });
  assert.deepEqual(calls[0], ['profile', 'viewer']);
  assert.equal(calls[1][0], 'addreward');
  assert.equal(calls[1][1], 'streamer');
  assert.equal(calls[1][2].owner, true);
  assert.deepEqual(calls[1][3], ['250', 'VIP']);
  assert.deepEqual(calls[2], ['weather', 'viewer', 'London']);
});

test('keeps usage replies and catches handler failures', async () => {
  const replies = [];
  const errors = [];
  const dispatch = createChatCommandDispatcher({
    say: message => replies.push(message),
    handlers: { weatherCommand: async () => { throw new Error('failure'); } },
    onError: error => errors.push(error.message)
  });
  await dispatch({ username: 'viewer', command: '!buy', args: [] });
  await dispatch({ username: 'viewer', command: '!weather', args: ['Paris'] });
  assert.match(replies[0], /!купить/);
  assert.deepEqual(errors, ['failure']);
});


test('dispatches random event commands to their handlers', async () => {
  const calls = [];
  const dispatch = createChatCommandDispatcher({ handlers: {
    luckCommand: (...args) => calls.push(['luck', ...args]),
    rouletteCommand: (...args) => calls.push(['roulette', ...args]),
    fortuneCommand: (...args) => calls.push(['fortune', ...args]),
    duelCommand: (...args) => calls.push(['duel', ...args])
  }});
  await dispatch({ username: 'viewer', command: '!повезёт', args: [], roles: {} });
  await dispatch({ username: 'viewer', command: '!рулетка', args: [], roles: {} });
  await dispatch({ username: 'viewer', command: '!удача', args: [], roles: {} });
  await dispatch({ username: 'viewer', command: '!дуэль', args: ['rival'], roles: {} });
  assert.deepEqual(calls, [['luck', 'viewer'], ['roulette', 'viewer'], ['fortune', 'viewer'], ['duel', 'viewer', 'rival']]);
});
