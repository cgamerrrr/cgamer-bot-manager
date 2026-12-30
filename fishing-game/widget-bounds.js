'use strict';
const DEFAULT_SIZE={width:640,height:360};
function clampBounds(input,areas){
 const list=(Array.isArray(areas)?areas:[]).filter(a=>a&&a.width>0&&a.height>0);
 if(!list.length)return {x:0,y:0,...DEFAULT_SIZE};
 const b=input||{};
 const number=(v,f)=>Number.isFinite(v)?Math.round(v):f;
 const x=number(b.x,list[0].x),y=number(b.y,list[0].y);
 const width=number(b.width,640),height=number(b.height,360);
 const overlap=a=>Math.max(0,Math.min(x+width,a.x+a.width)-Math.max(x,a.x))*Math.max(0,Math.min(y+height,a.y+a.height)-Math.max(y,a.y));
 const area=[...list].sort((a,c)=>overlap(c)-overlap(a)||Math.hypot(x-a.x,y-a.y)-Math.hypot(x-c.x,y-c.y))[0];
 const w=Math.min(area.width,Math.max(320,width)),h=Math.min(area.height,Math.max(200,height));
 return {x:Math.max(area.x,Math.min(x,area.x+area.width-w)),y:Math.max(area.y,Math.min(y,area.y+area.height-h)),width:w,height:h};
}
function defaultBounds(area){
 return clampBounds({x:area.x+area.width-664,y:area.y+area.height-384,...DEFAULT_SIZE},[area]);
}
module.exports={clampBounds,defaultBounds};
