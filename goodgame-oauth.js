'use strict';

const GOODGAME_CURRENT_USER_URL = 'https://goodgame.ru/api/4/users/@me';
const USER_ID_PATTERN = /^[1-9]\d{0,11}$/;

async function validateGoodGameToken(axios, token) {
  if (typeof token !== 'string' || !/^[\x21-\x7e]{8,4096}$/.test(token)) {
    return { ok: false, message: 'Введи действительный OAuth-токен GoodGame.' };
  }
  try {
    const response = await axios.get(GOODGAME_CURRENT_USER_URL, {
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/json',
        'User-Agent': 'CGamer-Bot-Manager/1.28'
      },
      timeout: 12000,
      maxRedirects: 0,
      maxContentLength: 256 * 1024
    });
    const profile = response?.data?.data ?? response?.data;
    const userId = String(profile?.id ?? profile?.user_id ?? '').trim();
    if (!USER_ID_PATTERN.test(userId)) {
      return { ok: false, message: 'GoodGame не подтвердил пользователя по OAuth-токену. Проверь токен.' };
    }
    return { ok: true, userId };
  } catch (error) {
    const status = error?.response?.status;
    return {
      ok: false,
      message: status === 401 || status === 403
        ? 'GoodGame отклонил OAuth-токен. Авторизуй аккаунт заново.'
        : 'Не удалось проверить OAuth-токен GoodGame через API.'
    };
  }
}

module.exports = { validateGoodGameToken, GOODGAME_CURRENT_USER_URL };
