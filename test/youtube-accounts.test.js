'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { pkcePair, normalizeYouTubeMessage, SCOPE } = require('../youtube-accounts');

test('creates a valid high-entropy PKCE S256 pair', () => {
  const pair = pkcePair();
  assert.match(pair.verifier, /^[A-Za-z0-9_-]{43,128}$/);
  assert.match(pair.challenge, /^[A-Za-z0-9_-]{43,}$/);
  assert.notEqual(pair.verifier, pair.challenge);
});

test('normalizes YouTube live chat messages and ignores incomplete events', () => {
  const entry = normalizeYouTubeMessage({
    id: 'message-1',
    snippet: { displayMessage: 'Hello chat' },
    authorDetails: { displayName: 'Creator', channelId: 'UC123' }
  });
  assert.deepEqual(entry, { username: 'Creator', text: 'Hello chat', channel: 'UC123' });
  assert.equal(normalizeYouTubeMessage({ id: 'x', snippet: {}, authorDetails: {} }), null);
});

test('requests the least broad YouTube live-chat scope needed for read and write', () => {
  assert.equal(SCOPE, 'https://www.googleapis.com/auth/youtube.force-ssl');
});
