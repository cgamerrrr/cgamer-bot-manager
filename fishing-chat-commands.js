'use strict';

const PLATFORMS = new Set(['twitch', 'goodgame', 'youtube', 'kick', 'vk']);
const PLATFORM_LABELS = Object.freeze({ twitch: 'Twitch', goodgame: 'GoodGame', youtube: 'YouTube', kick: 'Kick', vk: 'VK' });
const clean = (value, max = 32) => String(value ?? '').replace(/[<>\x00-\x1f]/g, '').trim().slice(0, max);
const number = value => Number.isFinite(Number(value)) ? Math.max(0, Math.floor(Number(value))) : 0;

function createFishingChatCommands({ getStats = () => null, say = () => {} } = {}) {
  function statsFor(username, platform = 'twitch') {
    const stats = typeof getStats === 'function' ? getStats() : null;
    const source = stats && typeof stats === 'object' ? stats : {};
    const safePlatform = PLATFORMS.has(String(platform).toLowerCase()) ? String(platform).toLowerCase() : 'twitch';
    const player = (Array.isArray(source.players) ? source.players : Array.isArray(source.leaderboard) ? source.leaderboard : []).find(item =>
      String(item?.username || '').toLocaleLowerCase('ru-RU') === clean(username, 24).toLocaleLowerCase('ru-RU') &&
      String(item?.platform || 'twitch').toLowerCase() === safePlatform
    );
    return { source, player };
  }

  function fishStatsCommand(username, platform) {
    const { player } = statsFor(username, platform);
    if (!player) {
      say(`🎣 @${clean(username, 24)}, у тебя пока нет улова. Напиши !рыба, чтобы начать!`);
      return;
    }
    const collection = Object.entries(player.fish || {}).filter(([, count]) => number(count) > 0)
      .sort((a, b) => number(b[1]) - number(a[1])).slice(0, 3)
      .map(([name, count]) => `${clean(name, 22)} ×${number(count)}`);
    const achievements = Array.isArray(player.achievements) ? player.achievements.slice(0, 2).map(v => clean(v, 24)) : [];
    const line = `🎣 @${clean(username, 24)}: ${number(player.catches)} уловов · ${number(player.points)} очков · редких ${number(player.rareCatches)}`;
    say([line, collection.length ? 'Коллекция: ' + collection.join(', ') : '', achievements.length ? 'Достижения: ' + achievements.join(', ') : ''].filter(Boolean).join(' | ').slice(0, 450));
  }

  function fishDexCommand() {
    const { source } = statsFor('', 'twitch');
    const dex = Array.isArray(source.fishDex) ? source.fishDex : [];
    if (!dex.length) { say('📖 Каталог рыб пока пуст.'); return; }
    const entries = dex.slice(0, 8).map(item =>
      item.discovered
        ? `${item.emoji || '🐟'} ${clean(item.name, 24)} — ${clean(item.rarity, 16)}, ${number(item.points)} оч.`
        : '❔ Неизвестная рыба — поймай её, чтобы открыть запись'
    );
    say(`📖 КАТАЛОГ РЫБ · ${number(source.totalCatches)} уловов: ${entries.join(' | ')}`.slice(0, 450));
  }

  function fishTopCommand() {
    const { source } = statsFor('', 'twitch');
    const rows = Array.isArray(source.leaderboard) ? source.leaderboard.slice(0, 5) : [];
    if (!rows.length) { say('🏆 Пока нет рыбаков в рейтинге.'); return; }
    const entries = rows.map((item, index) =>
      `${index + 1}. ${clean(item.username, 20)} [${clean(item.platform, 10)}] — ${number(item.points)} оч. / ${number(item.catches)} ул.`
    );
    say('🎣 ТОП РЫБАКОВ: ' + entries.join(' | ').slice(0, 420));
  }

  function fishRecentCommand() {
    const { source } = statsFor('', 'twitch');
    const rows = Array.isArray(source.recentCatches) ? source.recentCatches.slice(0, 5) : [];
    if (!rows.length) { say('🎣 Пока нет сохранённых уловов.'); return; }
    const entries = rows.map(item => {
      const platform = String(item?.platform || 'twitch').toLowerCase();
      const player = clean(item?.username, 20) || 'Рыбак';
      const fish = clean(item?.displayName || item?.fishName, 28) || 'Рыба';
      const rarity = clean(item?.rarity, 16);
      return `${clean(PLATFORM_LABELS[platform] || 'Чат', 10)}: ${player} — ${clean(item?.emoji, 4)} ${fish}${rarity ? ' (' + rarity + ')' : ''}`;
    });
    say('🕒 ПОСЛЕДНИЕ УЛОВЫ: ' + entries.join(' | ').slice(0, 420));
  }

  function fishTournamentCommand(){
    const rows=getStats()?.tournament?.rows||[];
    if(!rows.length){say('🏆 Недельный турнир начался. Пока нет уловов.');return;}
    const entries=rows.slice(0,5).map((row,i)=>`${i+1}. ${clean(row.username,20)} — ${number(row.points)} оч. / ${number(row.catches)} ул.`);
    say('🏆 ТУРНИР НЕДЕЛИ: '+entries.join(' | ').slice(0,400));
  }
  return Object.freeze({ fishStatsCommand, fishDexCommand, fishTopCommand, fishRecentCommand, fishTournamentCommand });
}

module.exports = { createFishingChatCommands };
