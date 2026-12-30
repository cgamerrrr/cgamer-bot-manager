'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {compare}=require('../renderer/activity-period');
const now=new Date('2026-12-30T12:00:00Z');
test('period compares equal UTC calendar windows and uses peak participants',()=>{
 const result=compare({'2026-12-30':{messages:10,participants:4},'2026-12-24':{messages:5,participants:7},'2026-12-23':{messages:8,participants:3},'2026-12-17':{messages:2},'2026-12-16':{messages:99}},7,now);
 assert.equal(result.current.messages,15);assert.equal(result.current.participants,7);
 assert.equal(result.previous.messages,10);assert.equal(result.daysWithData,2);assert.equal(result.previousDays,2);
});
test('invalid dates and future data are ignored, all time has no comparison',()=>{
 const result=compare({'2026-02-30':{messages:99},'2026-12-31':{messages:99},'2026-12-01':{messages:3}},'all',now);
 assert.equal(result.current.messages,3);assert.equal(result.previous,null);assert.equal(result.daysWithData,1);
 assert.throws(()=>compare({},0,now),RangeError);
});
test('missing previous data is distinguished from zero activity',()=>{
 assert.equal(compare({'2026-12-30':{}},7,now).previous,null);
 assert.equal(compare({'2026-12-23':{}},7,now).previous.messages,0);
});
