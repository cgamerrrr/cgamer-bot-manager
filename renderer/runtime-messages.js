'use strict';
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.cgamerRuntimeMessages=api;
})(typeof window==='undefined'?globalThis:window,function(){
 function classify(line){
  const text=String(line||'').trim();
  if(/^\(Use .*--trace-(?:deprecation|warnings|uncaught).*\)$/i.test(text))return 'trace';
  if(/\b(?:DeprecationWarning|ExperimentalWarning|Warning):/.test(text))return 'warn';
  return 'error';
 }
 function summary(line){
  const text=String(line||'');
  if(/\[DEP0040\].*DeprecationWarning:.*punycode/i.test(text))
   return 'Предупреждение Node.js: модуль punycode устарел. Это сообщение само по себе не означает остановку бота.';
  return text;
 }
 return {classify,summary};
});
