'use strict';

const LUCKY = [
  '✨ Сегодня удача на твоей стороне — стрим принесёт приятный сюрприз!',
  '🍀 Джекпот удачи! День явно складывается в твою пользу.',
  '🎉 Удача улыбнулась — забирай свой виртуальный приз!',
  '🌟 Звёзды сошлись: сегодня всё идёт как надо.'
];
const UNLUCKY = [
  '😅 Сегодня фортуна решила взять выходной. Попробуй ещё раз позже!',
  '🙃 Почти повезло! Но удача пока играет за другую команду.',
  '🎲 Неудачный бросок. Зато есть повод красиво отыграться!',
  '🫣 Фортуна отвернулась на секунду. Следующий раунд может быть твоим.'
];
const ROULETTE = [
  '🎯 Щёлк… повезло! Ты избежал неприятностей и выходишь сухим из воды.',
  '🍀 Раунд пройден! Сегодня удача явно на твоей стороне.',
  '😎 Без единой царапины — фортуна выбрала тебя!',
  '😵 Неудачный раунд! Но это только игра — попробуй снова.',
  '🎲 Барабан остановился… сегодня ты везунчик!',
  '✨ Шанс был на твоей стороне — ты победил в этой игре!'
];
const DUEL_WIN = [
  '🏆 {winner} побеждает в дуэли с {loser}! Точный расчёт и немного удачи.',
  '⚡ {winner} забирает раунд у {loser}! Зал аплодирует!',
  '🎯 Победа за {winner}! {loser}, реванш ещё впереди.'
];
const DUEL_DRAW = [
  '🤝 {first} и {second} сыграли вничью! Нужен реванш.',
  '🎲 Равный бой: {first} и {second} не уступили друг другу.'
];

const SKUF = [
  '☕ У {target} {percent}% скуф-режима. Чай уже заварен!',
  '🛋️ {target} — скуф на {percent}%. Диван одобряет!',
  '🍵 Скуфометр показывает у {target} {percent}%!',
  '📺 У {target} целых {percent}% скуфа. Пульт на месте!',
  '🧦 Уровень скуфа у {target} — {percent}%!'
];
const BITE = [
  'PogChamp {actor} попытался(ась) сделать кусь и укусил(а) {target} за ногу!',
  '🐱 {actor} подкрался(ась) к {target} и сделал(а) легонький кусь за пятку!',
  '🦷 {actor} сделал(а) шуточный кусь в сторону {target}!',
  'PogChamp {actor} ловко поймал(а) {target} за рукав и сделал(а) кусь!',
  '🐾 {actor} попытался(ась) кусьнуть {target} за ногу. Кусь!',
  '✨ {actor} отправил(а) виртуальный кусь для {target}!'
];
const BITE_BOT = [
  'PogChamp {actor} попытался(ась) сделать кусь @{bot} и сломал(а) зубы!',
  '🦷 {actor} куснул(а) @{bot}. Железный бот выиграл, зубы проиграли!',
  '🤖 @{bot} увернулся! {actor} остался(ась) с виртуальным сломанным зубом.',
  'PogChamp {actor} попробовал(а) кусь, но @{bot} оказался крепче зубов!',
  '🔧 {actor} сделал(а) кусь @{bot}. Зубы отправились на виртуальный ремонт!',
  '🐾 @{bot} получил попытку кусь от {actor}. Кусь отскочил от брони!'
];

function createRandomEventCommands({ say, random = Math.random, botUsername = '' } = {}) {
  if (typeof say !== 'function') throw new TypeError('Random event commands require say.');
  const pick = list => list[Math.min(list.length - 1, Math.max(0, Math.floor(random() * list.length)))];
  const roll = () => Math.min(0.999999999, Math.max(0, Number(random()) || 0));

  function luckCommand(username) {
    const lucky = roll() < 0.25;
    say(`🍀 @${username}, ${pick(lucky ? LUCKY : UNLUCKY)}`);
  }

  function rouletteCommand(username) {
    const result = Math.floor(roll() * ROULETTE.length);
    say(`🎲 @${username}, ${ROULETTE[result]}`);
  }

  function fortuneCommand(username) {
    const chance = Math.floor(roll() * 100) + 1;
    const mood = chance >= 75 ? '🔥 Отличный день для побед!' : chance >= 45 ? '🙂 Всё зависит от твоего настроя.' : '🍀 Не сдавайся — удача переменчива.';
    say(`🔮 @${username}, твой уровень удачи сегодня: ${chance}/100. ${mood}`);
  }

  function duelCommand(username, target) {
    const opponent = String(target || '').replace(/^@/, '').replace(/[^a-z0-9_]/gi, '').slice(0, 25).toLowerCase();
    if (!opponent) {
      say(`⚔️ @${username}, укажи соперника: !дуэль @ник`);
      return;
    }
    if (opponent === String(username).toLowerCase()) {
      say(`😄 @${username}, с самим собой дуэлиться нельзя. Найди соперника!`);
      return;
    }
    if (roll() < 0.08) {
      say(pick(DUEL_DRAW).replace('{first}', `@${username}`).replace('{second}', `@${opponent}`));
      return;
    }
    const winner = roll() < 0.5 ? String(username).toLowerCase() : opponent;
    const loser = winner === String(username).toLowerCase() ? opponent : String(username).toLowerCase();
    say(pick(DUEL_WIN).replace('{winner}', `@${winner}`).replace('{loser}', `@${loser}`));
  }

  function skufCommand(username, target) {
    const match = target == null ? null : /^@?([a-z0-9_]{1,25})$/i.exec(String(target).trim());
    if (target != null && !match) {
      say(`@${username}, укажи ник: !скуф @ник`);
      return;
    }
    const percent = Math.floor(roll() * 101);
    say(pick(SKUF).replace('{target}', '@' + (match ? match[1] : username)).replace('{percent}', String(percent)));
  }
  function biteCommand(username, target) {
    const match = /^@?([a-z0-9_]{1,25})$/i.exec(String(target || '').trim());
    if (!match) {
      say(`@${username}, укажи ник: !кусь @ник`);
      return;
    }
    const bot = String(botUsername || '').trim().replace(/^@/, '');
    if (bot && match[1].toLowerCase() === bot.toLowerCase()) {
      say(pick(BITE_BOT).replace('{actor}', '@' + username).replace('{bot}', bot));
      return;
    }
    say(pick(BITE).replace('{actor}', '@' + username).replace('{target}', '@' + match[1]));
  }
  return Object.freeze({ luckCommand, rouletteCommand, fortuneCommand, duelCommand, skufCommand, biteCommand });
}

module.exports = { createRandomEventCommands };
