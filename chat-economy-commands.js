'use strict';

function createEconomyCommands({ getProfile, saveProfiles, economyLedger, say, getScope = () => 'legacy', logger = console } = {}) {
  if (typeof getProfile !== 'function' || typeof saveProfiles !== 'function' ||
      !economyLedger || typeof say !== 'function') {
    throw new TypeError('Economy commands require getProfile, saveProfiles, economyLedger and say.');
  }

  function profileCommand(username) {
    const p = getProfile(username);
    say(`👤 @${username}: уровень ${p.level}, XP ${p.xp}/${p.level * 100}, монеты ${p.coins}, рыба ${p.fish}, редкая ${p.rareFish}, легендарная ${p.legendaryFish}, всего уловов ${p.totalCatches}, удочка ${p.rod}.`);
  }

  function balanceCommand(username) {
    const p = getProfile(username);
    say(`💰 @${username}, баланс: ${p.coins} монет. Уровень: ${p.level}. XP: ${p.xp}/${p.level * 100}.`);
  }

  function transferCommand(username, targetInput, amountInput) {
    const sender = String(username || '').toLowerCase();
    const recipient = String(targetInput || '').replace(/^@/, '').toLowerCase();
    const amountText = String(amountInput || '');
    if (!/^[a-z0-9_]{1,25}$/.test(recipient) || !/^\d{1,9}$/.test(amountText)) {
      say(`@${sender}, пример: !перевести viewer 100`);
      return;
    }
    const amount = Number(amountText);
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1000000) {
      say(`@${sender}, сумма должна быть от 1 до 1 000 000 монет.`);
      return;
    }
    if (sender === recipient) {
      say(`@${sender}, нельзя переводить монеты самому себе.`);
      return;
    }
    const from = getProfile(sender);
    const to = getProfile(recipient);
    if (from.coins < amount) {
      say(`@${sender}, недостаточно монет. Баланс: ${from.coins}.`);
      return;
    }
    const oldFrom = from.coins;
    const oldTo = to.coins;
    from.coins -= amount;
    to.coins += amount;
    if (!saveProfiles()) {
      from.coins = oldFrom;
      to.coins = oldTo;
      say(`@${sender}, не удалось сохранить перевод. Попробуй позже.`);
      return;
    }
    try {
      const entry = economyLedger.recordTransfer(sender, recipient, amount, getScope());
      say(`💸 @${sender} перевёл @${recipient} ${amount} монет. Новый баланс: ${from.coins}. Перевод №${entry.id}.`);
    } catch (error) {
      from.coins = oldFrom;
      to.coins = oldTo;
      if (!saveProfiles()) logger.error('Не удалось откатить баланс после ошибки журнала экономики.');
      logger.error('Не удалось записать перевод в журнал экономики.');
      say(`@${sender}, перевод не выполнен: журнал операций недоступен.`);
    }
  }

  function economyHistoryCommand(username) {
    const entries = economyLedger.getHistory(username, 5, getScope());
    if (!entries.length) {
      say(`@${username}, история переводов пока пуста.`);
      return;
    }
    const rows = entries.map(entry => {
      const sent = entry.from === username;
      const other = sent ? entry.to : entry.from;
      const direction = sent ? 'отправил' : 'получил';
      const date = new Date(entry.createdAt).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      return `#${entry.id} ${direction} ${entry.amount} @${other} (${date})`;
    });
    say(`📜 @${username}, последние операции: ${rows.join(' | ')}`);
  }

  return Object.freeze({ profileCommand, balanceCommand, transferCommand, economyHistoryCommand });
}

module.exports = { createEconomyCommands };
