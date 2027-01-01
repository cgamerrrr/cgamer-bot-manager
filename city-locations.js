'use strict';

function normalizeCity(value){
  return String(value||'').trim().replace(/\s+/g,' ').slice(0,100);
}

function validTimeZone(value){
  if(typeof value!=='string'||!value||value.length>80)return false;
  try{new Intl.DateTimeFormat('ru-RU',{timeZone:value});return true;}catch{return false;}
}

function parseUtcOffset(value){
  const match=/^(?:UTC|GMT)\s*([+-])(\d{1,2})(?::?(\d{2}))?$/i.exec(value);
  if(!match)return null;
  const hours=Number(match[2]),minutes=Number(match[3]||0);
  if(hours>14||minutes>59||(hours===14&&minutes!==0))return null;
  return (match[1]==='-'?-1:1)*(hours*60+minutes);
}

function createCityResolver({axios,knownZones={},now=Date.now,ttl=3600000,maxEntries=256}={}){
  const cache=new Map(),pending=new Map();
  async function resolve(value,{coordinates=false}={}){
    const city=normalizeCity(value),key=city.toLocaleLowerCase('ru-RU').replace(/ё/g,'е');
    if(!city)return null;
    const offset=parseUtcOffset(city);
    if(!coordinates&&offset!==null)return {name:city,offsetMinutes:offset,timezone:'UTC'};
    if(!coordinates&&validTimeZone(city))return {name:city,timezone:city};
    if(!coordinates&&Object.hasOwn(knownZones,key)&&validTimeZone(knownZones[key]))return {name:city,timezone:knownZones[key]};
    const hit=cache.get(key);
    if(hit&&now()-hit.time<ttl){cache.delete(key);cache.set(key,hit);return hit.value;}
    if(pending.has(key))return pending.get(key);
    const request=(async()=>{
      const response=await axios.get('https://geocoding-api.open-meteo.com/v1/search',{
        params:{name:city,count:5,language:'ru',format:'json'},timeout:8000
      });
      const results=Array.isArray(response.data?.results)?response.data.results:[];
      const places=results.filter(r=>r&&validTimeZone(r.timezone)).map(r=>({
        name:normalizeCity(r.name),country:normalizeCity(r.country),region:normalizeCity(r.admin1),
        timezone:r.timezone,latitude:r.latitude,longitude:r.longitude
      }));
      const result=places.length?{...places[0],alternatives:places.slice(1)}:null;
      if(result){
        cache.set(key,{time:now(),value:result});
        while(cache.size>maxEntries)cache.delete(cache.keys().next().value);
      }
      return result;
    })();
    pending.set(key,request);
    try{return await request;}finally{pending.delete(key);}
  }
  return {resolve};
}
module.exports={normalizeCity,validTimeZone,parseUtcOffset,createCityResolver};
