'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createCityResolver,parseUtcOffset,validTimeZone}=require('../city-locations');
const {createUtilityCommands}=require('../chat-utility-commands');

test('resolves worldwide cities, caches requests and accepts IANA zones',async()=>{
  let calls=0;
  const axios={get:async()=>{calls++;return {data:{results:[{name:'Катманду',country:'Непал',timezone:'Asia/Kathmandu',latitude:27.7,longitude:85.3}]}};}};
  const resolver=createCityResolver({axios});
  const [a,b]=await Promise.all([resolver.resolve('Катманду'),resolver.resolve('катманду')]);
  assert.equal(a.timezone,'Asia/Kathmandu');assert.equal(b.timezone,a.timezone);
  await resolver.resolve('Катманду');assert.equal(calls,1);
  assert.equal((await resolver.resolve('Pacific/Auckland')).timezone,'Pacific/Auckland');
  assert.equal(calls,1);assert.equal(validTimeZone('Invalid/Zone'),false);
  assert.equal(parseUtcOffset('UTC+05:45'),345);assert.equal(parseUtcOffset('GMT-3'),-180);
  assert.equal(parseUtcOffset('UTC+14:30'),null);
});

test('time uses geocoding for unlisted cities and weather has a fallback',async()=>{
  const replies=[];
  const axios={get:async url=>{
    if(url.startsWith('https://wttr.in/'))throw Error('Unavailable');
    if(url.includes('geocoding-api'))return {data:{results:[{name:'Катманду',country:'Непал',timezone:'Asia/Kathmandu',latitude:27.7,longitude:85.3}]}};
    return {data:{current:{temperature_2m:18,apparent_temperature:17,relative_humidity_2m:60,wind_speed_10m:8,weather_code:2}}};
  }};
  const commands=createUtilityCommands({axios,say:s=>replies.push(s)});
  await commands.timeCommand('viewer','Kathmandu, Nepal');
  await commands.weatherCommand('viewer','Kathmandu, Nepal');
  await commands.timeCommand('viewer','UTC+05:45');
  assert.match(replies[0],/Катманду, Непал/);
  assert.match(replies[1],/температура 18°C/);
  assert.match(replies[2],/UTC\+05:45/);
});
