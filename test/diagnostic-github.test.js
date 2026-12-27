'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createDiagnosticGitHub } = require('../diagnostic-github');

test('GitHub device authorization encrypts token and uploads diagnostic files to private repository', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cgamer-github-diagnostic-'));
  const calls = { posts: [], puts: [] };
  const axios = {
    post: async (url, body, options) => {
      calls.posts.push({ url, body, options });
      if (url.endsWith('/login/device/code')) return { data: { device_code: 'device-code', user_code: 'ABCD-EFGH', verification_uri: 'https://github.com/login/device', interval: 5, expires_in: 900 } };
      if (url.endsWith('/login/oauth/access_token')) return { data: { access_token: 'private-test-token' } };
      if (url.endsWith('/issues')) return { data: { number: 17, html_url: 'https://github.com/cgamerrrr/cgamer-ui-diagnostics/issues/17' } };
      throw new Error('Unexpected POST ' + url);
    },
    get: async url => {
      if (url.endsWith('/user')) return { data: { login: 'cgamerrrr' } };
      if (url.endsWith('/repos/cgamerrrr/cgamer-ui-diagnostics')) return { data: { private: true, default_branch: 'main', permissions: { push: true } } };
      throw new Error('Unexpected GET ' + url);
    },
    put: async (url, body) => { calls.puts.push({ url, body }); return { data: { content: { path: url } } }; }
  };
  const safeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: value => Buffer.from('encrypted:' + value),
    decryptString: value => value.toString().replace(/^encrypted:/, '')
  };
  try {
    const client = createDiagnosticGitHub({ axios, safeStorage, dataDir });
    const device = await client.startDeviceFlow('ClientId0123456789');
    assert.equal(device.userCode, 'ABCD-EFGH');
    assert.equal((await client.pollDeviceFlow()).connected, true);
    const tokenFile = fs.readFileSync(path.join(dataDir, 'github-diagnostics-token.bin'), 'utf8');
    assert.match(tokenFile, /^encrypted:/);
    assert.equal((await client.state()).username, 'cgamerrrr');

    const screenshotPath = path.join(dataDir, 'screenshot.png');
    const reportPath = path.join(dataDir, 'description.md');
    const jsonPath = path.join(dataDir, 'report.json');
    const layoutPath = path.join(dataDir, 'layout.json');
    fs.writeFileSync(screenshotPath, Buffer.from([1, 2, 3, 4]));
    fs.writeFileSync(reportPath, '# UI issue');
    fs.writeFileSync(jsonPath, '{"safe":true}');
    fs.writeFileSync(layoutPath, '{"viewport":{"width":1280}}');
    const sent = await client.sendDiagnostic({ screenshotPath, reportPath, jsonPath, layoutPath, description: 'Правая колонка уехала вниз', appVersion: '1.27.0-beta' });
    assert.equal(sent.issueNumber, 17);
    assert.equal(calls.puts.length, 4);
    assert.equal(calls.posts.filter(call => call.url.endsWith('/issues')).length, 1);
    assert.match(calls.posts.find(call => call.url.endsWith('/issues')).body.body, /layout-diagnostic\.json/);
    await client.disconnect();
    assert.equal(fs.existsSync(path.join(dataDir, 'github-diagnostics-token.bin')), false);
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('GitHub device flow rejects malformed Client IDs and non-private or non-writable targets', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cgamer-github-diagnostic-invalid-'));
  const safeStorage = { isEncryptionAvailable: () => true, encryptString: value => Buffer.from(value), decryptString: value => value.toString() };
  const axios = {
    post: async url => url.endsWith('/login/device/code')
      ? ({ data: { device_code: 'd', user_code: 'U', verification_uri: 'https://github.com/login/device', interval: 5, expires_in: 60 } })
      : ({ data: { access_token: 'test-token' } }),
    get: async url => url.endsWith('/user') ? { data: { login: 'cgamerrrr' } } : { data: { private: false, default_branch: 'main', permissions: { push: true } } }
  };
  try {
    const client = createDiagnosticGitHub({ axios, safeStorage, dataDir });
    await assert.rejects(() => client.startDeviceFlow('bad'), /Client ID/);
    await client.startDeviceFlow('ClientId0123456789');
    await assert.rejects(() => client.pollDeviceFlow(), /приватным/);
  } finally { fs.rmSync(dataDir, { recursive: true, force: true }); }
});
