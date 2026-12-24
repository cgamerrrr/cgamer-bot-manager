'use strict';
const { createMyMemoryRequester } = require('./translator');
const PROVIDERS = ['mymemory','libretranslate','deepl'];
function endpoint(value) {
 try {const url=new URL(value||'http://localhost:5000');
  if(url.username||url.password||url.search||url.hash)return null;
  if(url.protocol!=='https:' && !(url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname)))return null;
  return url.href.replace(/\/+$/,'').replace(/\/translate$/,'')+'/translate';
 }catch{return null;}
}
function normalizeProvider(input={}) {
 return {translationProvider:PROVIDERS.includes(input.translationProvider)?input.translationProvider:'mymemory',
  fallbackProvider:PROVIDERS.includes(input.fallbackProvider)&&input.fallbackProvider!==(PROVIDERS.includes(input.translationProvider)?input.translationProvider:'mymemory')?input.fallbackProvider:'none',
  libreEndpoint:endpoint(input.libreEndpoint)||'http://localhost:5000/translate'};
}
function createProviderRequester(axios, config={}, key='') {
 const {translationProvider,libreEndpoint}=normalizeProvider(config);
 if(translationProvider==='mymemory')return createMyMemoryRequester(axios);
 if(translationProvider==='libretranslate')return async(text,from,to)=>{
  const iso=code=>code==='zh-CN'?'zh':code;
  const {data}=await axios.post(libreEndpoint,{q:text,source:iso(from),target:iso(to),format:'text',...(key?{api_key:key}:{})},{timeout:12000,maxRedirects:0});
  return typeof data?.translatedText==='string'?data.translatedText:null;
 };
 return async(text,from,to)=>{
  if(!key)throw new Error('DeepL API key is required');
  const source=code=>code==='zh-CN'?'ZH':code.toUpperCase();
  const target=code=>({'en':'EN-US','pt':'PT-BR','zh-CN':'ZH-HANS','no':'NB'}[code]||source(code));
  const host=key.endsWith(':fx')?'https://api-free.deepl.com':'https://api.deepl.com';
  const {data}=await axios.post(host+'/v2/translate',{text:[text],source_lang:from==='no'?'NB':source(from),target_lang:target(to)},{timeout:12000,maxRedirects:0,headers:{Authorization:'DeepL-Auth-Key '+key}});
  return typeof data?.translations?.[0]?.text==='string'?data.translations[0].text:null;
 };
}
module.exports={normalizeProvider,createProviderRequester,endpoint,PROVIDERS};
