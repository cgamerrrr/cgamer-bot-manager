'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateGoodGameToken, GOODGAME_CURRENT_USER_URL } = require('../goodgame-oauth');

function mockAxios(handler) {
  const calls = [];
  return {
    calls,
    axios: { get: async (...args) => { calls.push(args); return handler(...args); } }
  };
}

test('validates GoodGame OAuth against the documented current-user endpoint', async () => {
  const { axios, calls } = mockAxios(async () => ({ data: { id: 378870, username: 'creator' } }));
  const result = await validateGoodGameToken(axios, 'goodgame-access-token-123');
  assert.deepEqual(result, { ok: true, userId: '378870' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], GOODGAME_CURRENT_USER_URL);
  assert.equal(calls[0][1].headers.Authorization, 'Bearer goodgame-access-token-123');
  assert.equal(calls[0][1].timeout, 12000);
  assert.equal(calls[0][1].maxRedirects, 0);
});

test('accepts wrapped data and user_id response fields', async () => {
  const { axios } = mockAxios(async () => ({ data: { data: { user_id: '42' } } }));
  assert.deepEqual(await validateGoodGameToken(axios, 'goodgame-access-token-123'), { ok: true, userId: '42' });
});

test('rejects malformed tokens without making a network request', async () => {
  let called = false;
  const axios = { get: async () => { called = true; throw Error('unexpected'); } };
  const result = await validateGoodGameToken(axios, 'short');
  assert.equal(result.ok, false);
  assert.match(result.message, /действительный OAuth-токен/i);
  assert.equal(called, false);
});

test('rejects successful responses without a valid numeric user ID', async () => {
  const { axios } = mockAxios(async () => ({ data: { data: { id: '0' } } }));
  const result = await validateGoodGameToken(axios, 'goodgame-access-token-123');
  assert.equal(result.ok, false);
  assert.match(result.message, /не подтвердил пользователя/i);
});

test('reports rejected OAuth tokens without exposing the token', async () => {
  const { axios } = mockAxios(async () => {
    const error = Error('unauthorized');
    error.response = { status: 401 };
    throw error;
  });
  const result = await validateGoodGameToken(axios, 'goodgame-access-token-123');
  assert.deepEqual(result, { ok: false, message: 'GoodGame отклонил OAuth-токен. Авторизуй аккаунт заново.' });
  assert.doesNotMatch(JSON.stringify(result), /goodgame-access-token-123/);
});

test('reports network failures safely without exposing token or server details', async () => {
  const { axios } = mockAxios(async () => { throw Error('socket failed for goodgame-access-token-123'); });
  const result = await validateGoodGameToken(axios, 'goodgame-access-token-123');
  assert.deepEqual(result, { ok: false, message: 'Не удалось проверить OAuth-токен GoodGame через API.' });
  assert.doesNotMatch(JSON.stringify(result), /goodgame-access-token-123|socket failed/);
});
