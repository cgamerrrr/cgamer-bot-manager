'use strict';

const { normalizeTwitchChatMessage } = require('./twitch-chat-adapter');

function createTwitchChannelAdapter({ Client, channel, connectionId, token, username, onMessage = () => {} } = {}) {
  const room = typeof channel === 'string' ? channel.trim().replace(/^#/, '').toLowerCase() : '';
  const login = typeof username === 'string' ? username.trim().replace(/^@/, '').toLowerCase() : '';
  if (typeof Client !== 'function' || !/^[a-z0-9_]{1,25}$/.test(room) ||
      !/^[a-z0-9_]{1,25}$/.test(login) || typeof token !== 'string' ||
      !/^oauth:[a-z0-9]+$/i.test(token) || typeof connectionId !== 'string' ||
      !/^channel:twitch:[a-z0-9._-]{1,120}$/i.test(connectionId)) {
    throw new TypeError('A valid Twitch channel, account token and connection ID are required.');
  }

  let client = null;
  let closed = false;
  let connecting = null;

  async function connect() {
    if (closed) return { ok: false, message: 'Подключение Twitch закрыто.' };
    if (client) return { ok: true, message: 'Подключение Twitch уже создано.', channel: room };
    if (connecting) return connecting;

    connecting = (async () => {
      let instance;
      try {
        instance = new Client({
          options: { debug: false },
          connection: { reconnect: true, secure: true },
          identity: { username: login, password: token },
          channels: [room]
        });
        instance.on('message', (actualChannel, tags, message, self) => {
          const entry = normalizeTwitchChatMessage({
            channel: actualChannel,
            expectedChannel: '#' + room,
            tags,
            message,
            self,
            connectionId
          });
          if (entry) {
            try { onMessage(entry); } catch {}
          }
        });
        client = instance;
        await instance.connect();
        if (closed || client !== instance) {
          try { await instance.disconnect(); } catch {}
          return { ok: false, message: 'Подключение Twitch отменено.' };
        }
        return { ok: true, message: 'Чат Twitch подключён.', channel: room };
      } catch {
        if (client === instance) client = null;
        try { await instance?.disconnect?.(); } catch {}
        return { ok: false, message: 'Не удалось подключить аккаунт Twitch к каналу.' };
      }
    })().finally(() => { connecting = null; });
    return connecting;
  }

  async function disconnect() {
    const instance = client;
    client = null;
    if (!instance) return { ok: true, message: 'Подключение Twitch остановлено.' };
    try {
      await instance.disconnect();
      return { ok: true, message: 'Подключение Twitch остановлено.' };
    } catch {
      return { ok: false, message: 'Не удалось корректно отключить Twitch.' };
    }
  }

  async function send(input) {
    const message = typeof input === 'string' ? input.trim().slice(0, 500) : '';
    if (!client || !message) return { ok: false, message: 'Сначала подключи этот канал Twitch.' };
    try {
      await client.say(room, message);
      return { ok: true, message: 'Сообщение отправлено в Twitch.' };
    } catch {
      return { ok: false, message: 'Не удалось отправить сообщение в Twitch.' };
    }
  }

  async function cleanup() {
    closed = true;
    return disconnect();
  }

  return Object.freeze({
    adapter: { connect, disconnect, send },
    capabilities: { chatRead: true, chatWrite: true, events: false },
    channel: room,
    cleanup
  });
}

module.exports = { createTwitchChannelAdapter };
