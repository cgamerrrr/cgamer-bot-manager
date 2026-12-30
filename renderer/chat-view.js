'use strict';
(function(root){
 const normalize=value=>String(value??'').toLocaleLowerCase('ru-RU').replace(/ё/g,'е').trim();
 function select(entries,filters={}){
  const {platform='all',channel='all',author='',query='',sort='newest'}=filters;
  const a=normalize(author),q=normalize(query);
  return entries.filter(entry=>(platform==='all'||entry.platform===platform)
   &&(channel==='all'||entry.platform+'|'+entry.channel===channel)
   &&(!a||normalize(entry.username).includes(a))&&(!q||normalize(entry.text).includes(q)))
   .sort((x,y)=>sort==='newest'?y.id-x.id:x.id-y.id);
 }
 const api={select};
 if(typeof module==='object'&&module.exports)module.exports=api;else root.cgamerChatView=api;
})(typeof window==='undefined'?globalThis:window);
