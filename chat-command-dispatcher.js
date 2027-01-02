'use strict';

const { resolveChatCommand } = require('./chat-command-registry');

function createChatCommandDispatcher({ handlers = {}, say = () => {}, parseLanguageAndText = () => null, onError = () => {} } = {}) {
  const call = (name, ...args) => {
    if (typeof handlers[name] === 'function') return handlers[name](...args);
    return undefined;
  };

  return async function dispatchChatCommand({ username, command, commandKey, args = [], roles = {}, platform = 'twitch', channel = '' }) {
    commandKey = commandKey || resolveChatCommand(command);
    const tags = {
      username,
      owner: roles.owner === true || roles.broadcaster === true,
      mod: roles.moderator === true,
      badges: {
        moderator: roles.moderator ? '1' : undefined,
        broadcaster: roles.broadcaster ? '1' : undefined,
        subscriber: roles.subscriber ? '1' : undefined
      }
    };

    try {
      switch (commandKey) {
        case 'help': call('helpCommand'); break;
        case 'profile': call('profileCommand', username); break;
        case 'balance': call('balanceCommand', username); break;
        case 'transfer':
          if (args.length < 2) say(`@${username}, пример: !перевести viewer 100`);
          else call('transferCommand', username, args[0], args[1]);
          break;
        case 'history': call('economyHistoryCommand', username); break;
        case 'fish': call('fishCommand', username); break;
        case 'daily': call('dailyCommand', username); break;
        case 'shop': call('shopCommand'); break;
        case 'rewards': call('rewardListCommand', username); break;
        case 'addreward': call('addRewardCommand', username, tags, args); break;
        case 'delreward': call('removeRewardCommand', username, tags, args[0]); break;
        case 'redeem': call('redeemRewardCommand', username, args[0]); break;
        case 'myrewards': call('myRewardsCommand', username); break;
        case 'buy':
          if (!args[0]) say(`@${username}, напиши !купить улучшенная или !купить золотая.`);
          else call('buyRodCommand', username, args.join(' '));
          break;
        case 'top': call('topCommand'); break;
        case 'leveltop': call('levelTopCommand'); break;
        case 'fishtop': call('fishTopCommand'); break;
        case 'fishstats': call('fishStatsCommand', username, platform); break;
        case 'fishdex': call('fishDexCommand'); break;
        case 'fishrecent': call('fishRecentCommand'); break;
        case 'fishtournament': call('fishTournamentCommand'); break;
        case 'weather': await call('weatherCommand', username, args.join(' ')); break;
        case 'time': await call('timeCommand', username, args.join(' ')); break;
        case 'rate':
          if (!args[0]) say(`@${username}, пример: !курс USD`);
          else await call('currencyCommand', username, args[0]);
          break;
        case 'convert':
          if (args.length < 2) say(`@${username}, пример: !конверт 100 USD`);
          else await call('convertCommand', username, args[0], args[1]);
          break;
        case 'translate':
          if (!args.length) say(`@${username}, пример: !перевод Hello, how are you?`);
          else await call('manualTranslateCommand', username, args.join(' '));
          break;
        case 'luck': call('luckCommand', username); break;
        case 'roulette': call('rouletteCommand', username); break;
        case 'fortune': call('fortuneCommand', username); break;
        case 'duel': call('duelCommand', username, args[0]); break;
        case 'skuf': call('skufCommand', username, args[0]); break;
        case 'bite': call('biteCommand', username, args[0]); break;
        case 'viewerstat': await call('viewerStatCommand', username, platform, channel); break;
        case 'studioCollection': case 'studioShop': case 'studioBuy': case 'studioTeam': case 'studioSeason':
          await call('studioGameCommand',commandKey,username,platform,args);break;
        case 'translate-to': {
          if (args.length < 2) {
            say(`@${username}, пример: !на английский Привет, как дела?`);
            break;
          }
          const parsed = parseLanguageAndText(args);
          if (!parsed || !parsed.message) {
            say(`@${username}, пример: !на английский язык Привет, как дела?`);
          } else {
            await call('translateFromRussianCommand', username, parsed.language, parsed.message);
          }
          break;
        }
        default: break;
      }
    } catch (error) {
      onError(error);
    }
  };
}

module.exports = { createChatCommandDispatcher };
