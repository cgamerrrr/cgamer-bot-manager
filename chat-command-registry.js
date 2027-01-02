'use strict';

const COMMAND_ALIASES = Object.freeze({
  help: ['!помощь', '!help'], profile: ['!профиль', '!profile'], balance: ['!баланс', '!balance'],
  transfer: ['!перевести', '!pay'], history: ['!история', '!history'], fish: ['!рыбалка_монеты'],
  daily: ['!ежедневно', '!daily'], shop: ['!магазин', '!shop'], rewards: ['!награды', '!rewards'],
  addreward: ['!добавитьнаграду', '!addreward'], delreward: ['!удалитьнаграду', '!delreward'],
  redeem: ['!заказать', '!redeem'], myrewards: ['!моинаграды', '!myrewards'], buy: ['!купить', '!buy'],
  top: ['!топ', '!top'], leveltop: ['!топуровней', '!leveltop'], fishtop: ['!топрыбаки', '!fishtop'], fishstats: ['!рыбстат', '!fishstats'], fishdex: ['!рыбодекс', '!fishdex'], fishrecent: ['!последниеуловы', '!fishrecent'], fishtournament: ['!турнир', '!fishtournament'],
  weather: ['!погода', '!weather'], time: ['!время', '!time'], rate: ['!курс', '!rate'],
  convert: ['!конверт', '!money'], translate: ['!перевод', '!translate'], 'translate-to': ['!на'],
  luck: ['!повезет', '!повезёт'], roulette: ['!рулетка'], fortune: ['!удача'], duel: ['!дуэль'],
  skuf: ['!скуф', '!skuf'], bite: ['!кусь', '!kus'], viewerstat: ['!стат', '!stats', '!статистика'],
  studioCollection:['!коллекция'],studioShop:['!витрина'],studioBuy:['!обмен'],studioTeam:['!команда'],studioSeason:['!сезон']
});
const ALIAS_TO_COMMAND = new Map(Object.entries(COMMAND_ALIASES).flatMap(([key, aliases]) => aliases.map(alias => [alias, key])));
function resolveChatCommand(command) {
  return ALIAS_TO_COMMAND.get(String(command || '').trim().toLowerCase()) || null;
}
function listChatCommands() {
  return Object.freeze(Object.entries(COMMAND_ALIASES).map(([key, aliases]) => Object.freeze({ key, aliases: Object.freeze([...aliases]) })));
}
module.exports = { COMMAND_ALIASES, resolveChatCommand, listChatCommands };
