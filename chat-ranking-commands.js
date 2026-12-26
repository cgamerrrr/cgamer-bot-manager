'use strict';

function createChatRankingCommands({ profiles, getProfiles, normalizeProfile, say } = {}) {
  const readProfiles = typeof getProfiles === 'function' ? getProfiles : () => profiles;
  if ((!profiles && typeof getProfiles !== 'function') || typeof normalizeProfile !== 'function' || typeof say !== 'function') {
    throw new TypeError('Ranking commands require profiles (or getProfiles), normalizeProfile and say.');
  }

  function topCommand() {
    const top = Object.entries(readProfiles() || {})
      .map(([name, p]) => [name, normalizeProfile(p)])
      .sort((a, b) => b[1].coins - a[1].coins)
      .slice(0, 5);
    if (!top.length) {
      say('Пока нет игроков в рейтинге.');
      return;
    }
    const result = top.map(([name, p], i) => (i + 1) + '. ' + name + ' — ' + p.coins + ' монет');
    say('🏆 ТОП БОГАЧЕЙ: ' + result.join(' | '));
  }

  function levelTopCommand() {
    const top = Object.entries(readProfiles() || {})
      .map(([name, p]) => [name, normalizeProfile(p)])
      .sort((a, b) => b[1].level - a[1].level || b[1].xp - a[1].xp || b[1].coins - a[1].coins)
      .slice(0, 5);
    if (!top.length) {
      say('Пока нет зрителей в рейтинге уровней.');
      return;
    }
    const result = top.map(([name, p], i) => (i + 1) + '. ' + name + ' — ' + p.level + ' ур. (' + p.xp + '/' + p.level * 100 + ' XP)');
    say('⭐ ТОП УРОВНЕЙ: ' + result.join(' | '));
  }

  function fishTopCommand() {
    const top = Object.entries(readProfiles() || {})
      .map(([name, p]) => [name, normalizeProfile(p)])
      .sort((a, b) => b[1].totalCatches - a[1].totalCatches)
      .slice(0, 5);
    if (!top.length) {
      say('Пока нет рыбаков в рейтинге.');
      return;
    }
    const result = top.map(([name, p], i) => (i + 1) + '. ' + name + ' — ' + p.totalCatches + ' уловов');
    say('🎣 ТОП РЫБАКОВ: ' + result.join(' | '));
  }

  return Object.freeze({ topCommand, levelTopCommand, fishTopCommand });
}

module.exports = { createChatRankingCommands };
