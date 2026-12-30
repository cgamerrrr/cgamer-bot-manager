'use strict';
(function(root){
 const DAY=86400000;
 const metrics=['messages','commands','translations','participants','follows','subscriptions','bits','raids'];
 function dayNumber(day){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return NaN;
  const n=Date.parse(day+'T00:00:00Z');
  return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===day?Math.floor(n/DAY):NaN;
 }
 function summarize(entries){
  const result=Object.fromEntries(metrics.map(key=>[key,0]));
  for(const [,row] of entries)for(const key of metrics){
   const value=Number(row?.[key]);
   if(!Number.isFinite(value)||value<0)continue;
   result[key]=key==='participants'?Math.max(result[key],value):result[key]+value;
  }
  return result;
 }
 function compare(rows,period=7,now=new Date()){
  const today=Math.floor(now.getTime()/DAY);
  const entries=Object.entries(rows||{}).map(([day,value])=>({day,value,n:dayNumber(day)}))
   .filter(row=>Number.isFinite(row.n)&&row.n<=today&&row.value&&typeof row.value==='object');
  const days=period==='all'?null:Number(period);
  if(days!==null&&(!Number.isInteger(days)||days<1||days>365))throw new RangeError('Invalid period');
  const current=entries.filter(row=>days===null||row.n>today-days);
  const previous=days===null?[]:entries.filter(row=>row.n<=today-days&&row.n>today-days*2);
  const reduce=list=>summarize(list.map(row=>[row.day,row.value]));
  return {current:reduce(current),previous:previous.length?reduce(previous):null,daysWithData:current.length,previousDays:previous.length};
 }
 const api={metrics,compare};
 if(typeof module==='object'&&module.exports)module.exports=api;else root.cgamerActivityPeriod=api;
})(typeof window==='undefined'?globalThis:window);
