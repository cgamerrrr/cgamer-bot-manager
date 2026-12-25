
'use strict';

async function validateTwitchToken(axios, token, login) {
  const value = String(token || '').trim();

  if (!value) {
    return {
      ok: false,
      invalid: true,
      code: 'missing',
      message: 'OAuth-токен не добавлен.'
    };
  }

  if (!/^oauth:[a-z0-9]+$/i.test(value)) {
    return {
      ok: false,
      invalid: true,
      code: 'format',
      message: 'Неверный формат OAuth-токена.'
    };
  }

  try {
    const { data } = await axios.get(
      'https://id.twitch.tv/oauth2/validate',
      {
        headers: {
          Authorization: 'OAuth ' + value.slice(6)
        },
        timeout: 10000,
        maxRedirects: 0
      }
    );

    if (!data || !data.login) {
      return {
        ok: false,
        invalid: true,
        code: 'identity',
        message: 'Twitch не подтвердил владельца токена.'
      };
    }

    const expected = String(login || '')
      .trim()
      .replace(/^@/, '')
      .toLowerCase();

    if (data.login.toLowerCase() !== expected) {
      return {
        ok: false,
        invalid: true,
        code: 'wrong-account',
        login: data.login,
        message: `Токен принадлежит ${data.login}, а не ${expected}.`
      };
    }

    const scopes = Array.isArray(data.scopes)
      ? data.scopes
      : [];

    const missing = ['chat:read', 'chat:edit']
      .filter(scope => !scopes.includes(scope));

    if (missing.length) {
      return {
        ok: false,
        invalid: true,
        code: 'scopes',
        message: 'Не хватает разрешений: ' + missing.join(', ')
      };
    }

    const expires = Number(data.expires_in);

    return {
      ok: true,
      invalid: false,
      code: 'valid',
      login: data.login,
      scopes,
      expiresIn:
        Number.isFinite(expires) && expires >= 0
          ? expires
          : null,
      message: 'Токен действителен, аккаунт и разрешения совпадают.'
    };

  } catch (error) {
    const status = Number(error.response?.status);

    if (status === 401) {
      return {
        ok: false,
        invalid: true,
        code: 'revoked-or-expired',
        message: 'Токен истёк, отозван или недействителен.'
      };
    }

    if (status === 403) {
      return {
        ok: false,
        invalid: true,
        code: 'forbidden',
        message: 'Twitch отказал в проверке токена.'
      };
    }

    return {
      ok: false,
      invalid: false,
      code: 'network',
      message: 'Не удалось связаться с Twitch. Проверь интернет.'
    };
  }
}

module.exports = { validateTwitchToken };
