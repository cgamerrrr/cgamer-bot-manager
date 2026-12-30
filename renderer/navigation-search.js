'use strict';

(function(root){
 const normalize=value=>String(value??'').toLocaleLowerCase('ru').replace(/ё/g,'е').trim().replace(/\s+/g,' ');
 function search(entries,query){
  const term=normalize(query);
  if(!term)return entries.slice();
  const words=term.split(' ');
  return entries.map((item,index)=>{
   const label=normalize(item.label);
   const haystack=normalize([item.label,item.hint,item.keywords].filter(Boolean).join(' '));
   if(!words.every(word=>haystack.includes(word)))return null;
   const score=label===term?0:label.startsWith(term)?1:label.includes(term)?2:3;
   return {item,index,score};
  }).filter(Boolean).sort((a,b)=>a.score-b.score||a.index-b.index).map(result=>result.item);
 }
 const api={normalize,search};
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.cgamerNavigationSearch=api;
})(typeof window==='undefined'?globalThis:window);
