'use strict';
(function(root,factory){
 const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else if(root)root.CGamerCatchCard=api;
})(typeof globalThis!=='undefined'?globalThis:null,function(){
 const platforms={twitch:'TWITCH',goodgame:'GOODGAME',youtube:'YOUTUBE',kick:'KICK',vk:'VK'};
 const scales=Object.freeze([0.8,1,1.25,1.5]);
 function normalizeScale(value){const n=Number(value);return scales.includes(n)?n:1;}
 function render(element,card){
  if(!element||!card)return;
  const doc=element.ownerDocument;element.replaceChildren();
  const who=doc.createElement('span'),name=doc.createElement('strong'),meta=doc.createElement('small');
  who.className='catch-who';who.textContent='🎣 @'+String(card.username||'Рыбак').replace(/^@/,'')+' поймал';
  name.textContent=(card.emoji||'🐟')+' '+(card.displayName||card.name||'Рыба');
  meta.textContent=(platforms[card.platform]||'CHAT')+' • '+(card.rarity||'Обычная')+' • +'+(Number(card.points)||0)+' очков';
  element.append(who);
  if(typeof card.image==='string'&&/^data:image\/(png|jpeg|webp);base64,/i.test(card.image)){
   const image=doc.createElement('img');image.src=card.image;image.alt='';image.className='catch-image';element.append(image);
  }
  element.append(name,meta);
 }
 return Object.freeze({render,normalizeScale,scales});
});
