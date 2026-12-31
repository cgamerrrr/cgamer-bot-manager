'use strict';
(function(root,factory){
 const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.CGamerWidgetLayout=api;
})(typeof globalThis==='undefined'?window:globalThis,function(){
 const defaults={catch:{x:50,y:48,scale:1,opacity:1},top:{x:80,y:18,scale:1,opacity:1},hud:{x:82,y:85,scale:1,opacity:1},alert:{x:50,y:15,scale:1,opacity:1}};
 const templates={follow:'{user} подписался на канал',subscription:'{user} оформил подписку',cheer:'{user} отправил {count} Bits',raid:'Рейд от {user} · {count} зрителей'};
 const bound=(v,min,max,fallback)=>v!==undefined&&Number.isFinite(Number(v))?Math.max(min,Math.min(max,Number(v))):fallback;
 function normalize(input={}){
  const out={};
  for(const [id,d] of Object.entries(defaults)){
   const v=input?.[id]||{};
   out[id]={x:bound(v.x,0,100,d.x),y:bound(v.y,0,100,d.y),scale:bound(v.scale,.5,2,d.scale),opacity:bound(v.opacity,.2,1,d.opacity)};
  }
  return out;
 }
 function normalizeTemplates(input={}){
  return Object.fromEntries(Object.entries(templates).map(([key,fallback])=>[key,typeof input?.[key]==='string'&&input[key].trim()?input[key].trim().slice(0,120):fallback]));
 }
 function alertKind(type){return ({'twitch.follow':'follow','twitch.subscription':'subscription','twitch.resubscription':'subscription','twitch.cheer':'cheer','twitch.raid':'raid'})[type]||null;}
 function formatAlert(kind,data={},custom={}){
  const template=normalizeTemplates(custom)[kind];if(!template)return '';
  const user=String(data.username||'Зритель').slice(0,50),count=Math.max(0,Number(data.bits||data.viewers)||0);
  return template.replace(/\{user\}/g,user).replace(/\{count\}/g,String(count));
 }
 return {normalize,normalizeTemplates,alertKind,formatAlert,defaults,templates};
});
