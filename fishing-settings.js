'use strict';
const {FISHING_COMMANDS}=require('./fishing-game/game-engine');

const DEFAULTS = Object.freeze({
  autoCatch:true,weatherMode:'auto',bitsMinimum:100,rewardKeywords:'рыбалка, fishing, удочка, cast',cooldownSeconds:30,command:'!рыба',queueLimit:50,castDurationMs:2600,biteDurationMs:1600,enableChatCommands:true,enableChannelPoints:true,enableBits:true,enableSubscriptions:true,enableGiftSubscriptions:true,
 fishWeights:{'Окунь':35,'Карась':35,'Щука':18,'Золотой карп':9,'Лунная рыба':3,'Ледяной голец':8,'Весенний линь':8,'Солнечный тунец':8,'Медный лосось':8},
  fishCatalog:{
    'Окунь':{displayName:'Окунь',emoji:'🐟',rarity:'Обычная',points:1},
    'Карась':{displayName:'Карась',emoji:'🐠',rarity:'Обычная',points:1},
    'Щука':{displayName:'Щука',emoji:'🐡',rarity:'Редкая',points:3},
    'Золотой карп':{displayName:'Золотой карп',emoji:'🐠',rarity:'Эпическая',points:7},
    'Лунная рыба':{displayName:'Лунная рыба',emoji:'🌟',rarity:'Легендарная',points:15},
    'Ледяной голец':{displayName:'Ледяной голец',emoji:'❄️',rarity:'Редкая',points:4},
    'Весенний линь':{displayName:'Весенний линь',emoji:'🌱',rarity:'Редкая',points:4},
    'Солнечный тунец':{displayName:'Солнечный тунец',emoji:'☀️',rarity:'Редкая',points:4},
    'Медный лосось':{displayName:'Медный лосось',emoji:'🍂',rarity:'Редкая',points:4}
  }
});
const RARITIES=['Обычная','Редкая','Эпическая','Легендарная'];
const clamp=(value,fallback,min,max)=>{const n=Number(value);return Number.isFinite(n)?Math.min(max,Math.max(min,Math.round(n))):fallback;};
function cleanText(value,max,fallback=''){return String(value??fallback).replace(/[<>\u0000-\u001f]/g,'').trim().slice(0,max)||fallback;}
function imageData(value){
 const data=String(value||'');
 const [header,payload,...extra]=data.split(',');
 const valid=['data:image/png;base64','data:image/jpeg;base64','data:image/webp;base64'].includes(header.toLowerCase())&&/^[A-Za-z0-9+/]+={0,2}$/.test(payload||'')&&!extra.length;
 return data.length<=350000&&valid?data:'';
}
function normalizeFishingSettings(input={}){
 const source=input&&typeof input==='object'&&!Array.isArray(input)?input:{};
 const keywords=String(source.rewardKeywords??DEFAULTS.rewardKeywords).split(',').map(v=>v.trim().slice(0,40)).filter(Boolean).slice(0,12);
 const requestedCommand=String(source.command??DEFAULTS.command).trim().toLowerCase();
 // !рыбалка belongs to the legacy coin-fishing command; migrate its old default to the viewer queue game.
 const command=(requestedCommand==='!рыбалка'?'!рыба':requestedCommand);
 const fishCatalog={};
 for(const [id,fallback] of Object.entries(DEFAULTS.fishCatalog)){
  const item=source.fishCatalog?.[id]&&typeof source.fishCatalog[id]==='object'?source.fishCatalog[id]:{};
  fishCatalog[id]={displayName:cleanText(item.displayName,32,fallback.displayName),emoji:Array.from(cleanText(item.emoji,16,fallback.emoji)).slice(0,4).join(''),rarity:RARITIES.includes(item.rarity)?item.rarity:fallback.rarity,points:clamp(item.points,fallback.points,0,10000)};
 }
 const customFish=Array.isArray(source.customFish)?source.customFish.slice(0,50):[];
 for(const raw of customFish){
  if(!raw||typeof raw!=='object')continue;
  const id=String(raw.id??'').trim().toLowerCase();
  if(!/^[a-z0-9_-]{1,24}$/.test(id)||['__proto__','prototype','constructor'].includes(id))continue;
  if(!id||Object.hasOwn(fishCatalog,id)||Object.keys(fishCatalog).length>=55)continue;
  const displayName=cleanText(raw.displayName,32);
  if(!displayName)continue;
  fishCatalog[id]={displayName,emoji:Array.from(cleanText(raw.emoji,16,'🐟')).slice(0,4).join(''),rarity:RARITIES.includes(raw.rarity)?raw.rarity:'Обычная',points:clamp(raw.points,1,0,10000),...(imageData(raw.image)?{image:imageData(raw.image)}:{})};
 }
 const fishWeights={};
 for(const [id,item] of Object.entries(fishCatalog)){
  const custom=customFish.find(raw=>raw&&String(raw.id||'').toLowerCase().replace(/[^a-z0-9_-]/g,'')===id);
  const fallback=DEFAULTS.fishWeights[id]??clamp(custom?.weight,1,0,1000);
  fishWeights[id]=clamp(source.fishWeights?.[id],fallback,0,1000);
 }
 if(Object.values(fishWeights).every(v=>v===0)||(source.fishWeights&&Object.keys(source.fishWeights).length&&Object.values(source.fishWeights).every(v=>Number(v)===0)))Object.assign(fishWeights,DEFAULTS.fishWeights);
 return {autoCatch:source.autoCatch!==false,weatherMode:['auto','sunny','cloudy','rain','night'].includes(source.weatherMode)?source.weatherMode:'auto',enableChatCommands:source.enableChatCommands!==false,enableChannelPoints:source.enableChannelPoints!==false,enableBits:source.enableBits!==false,enableSubscriptions:source.enableSubscriptions!==false,enableGiftSubscriptions:source.enableGiftSubscriptions!==false,bitsMinimum:clamp(source.bitsMinimum,100,1,100000),rewardKeywords:keywords.length?keywords.join(', '):DEFAULTS.rewardKeywords,cooldownSeconds:clamp(source.cooldownSeconds,30,0,3600),command:/^![a-zа-яё0-9_]{1,24}$/i.test(command)?command:DEFAULTS.command,queueLimit:clamp(source.queueLimit,50,1,500),castDurationMs:clamp(source.castDurationMs,2600,500,15000),biteDurationMs:clamp(source.biteDurationMs,1600,300,10000),fishWeights,fishCatalog,customFish:Object.entries(fishCatalog).filter(([id])=>!Object.hasOwn(DEFAULTS.fishCatalog,id)).map(([id,item])=>({id,...item,weight:fishWeights[id]}))};
}
function isFishingJoinCommand(text,settings={}){const command=String(text||'').trim().split(/\s+/,1)[0].toLocaleLowerCase('ru-RU');return FISHING_COMMANDS.includes(command)||command===String(settings.command||DEFAULTS.command).toLocaleLowerCase('ru-RU');}
function isFishingReward(title,settings){const normalized=normalizeFishingSettings(settings);const value=String(title||'').toLocaleLowerCase('ru-RU');return normalized.rewardKeywords.split(',').some(k=>value.includes(k.toLocaleLowerCase('ru-RU')));}
module.exports={DEFAULTS,normalizeFishingSettings,isFishingReward,isFishingJoinCommand};
