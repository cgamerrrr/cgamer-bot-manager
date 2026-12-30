'use strict';
window.CGamerFishingFallback=()=>{
 if(document.querySelector('.scene').classList.contains('canvas-scene'))return;
// Original, perspective-projected fishing scenery. Static scenery is cached.
(()=>{
 const canvas=document.getElementById('sceneArt'),ctx=canvas.getContext('2d');
 const W=1280,H=720,scene=canvas.closest('.scene'),cache=document.createElement('canvas');
 cache.width=W;cache.height=H;const bg=cache.getContext('2d');
 let cached='',lastFrame=0,frameId=0;
 const poly=(c,points,color)=>{c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.fillStyle=color;c.fill();};
 const ellipse=(c,x,y,rx,ry,color)=>{c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fillStyle=color;c.fill();};
 const gradient=(c,x,y,X,Y,stops)=>{const g=c.createLinearGradient(x,y,X,Y);stops.forEach(([p,v])=>g.addColorStop(p,v));return g;};
 function random(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
 function tree(c,x,y,h,r,shade){
  const w=h*(.21+r()*.08);
  c.fillStyle='#544c38';c.fillRect(x-h*.025,y-h*.22,h*.05,h*.24);
  for(let i=0;i<4;i++){
   const top=y-h+i*h*.16,base=top+h*.45,span=w*(.57+i*.16);
   poly(c,[[x,top],[x-span,base],[x+span,base-1]],shade);
   poly(c,[[x,top],[x,base],[x+span,base-1]],'rgba(9,35,38,.27)');
  }
 }
 function landscape(weather){
  const r=random(8142),night=weather==='night',rain=weather==='rain',cloud=weather==='cloudy';
  const sky=night?['#182243','#667599']:rain?['#344e68','#91a8ad']:cloud?['#6795b1','#bed1ca']:['#59a4cb','#d6e6d2'];
  bg.fillStyle=gradient(bg,0,0,0,315,[[0,sky[0]],[1,sky[1]]]);bg.fillRect(0,0,W,H);
  const sunX=1030,sunY=92;
  if(!rain&&!cloud){
   const glow=bg.createRadialGradient(sunX,sunY,5,sunX,sunY,90);
   glow.addColorStop(0,night?'#d3e2ff99':'#fff5bfbb');glow.addColorStop(1,'#ffffff00');
   bg.fillStyle=glow;bg.fillRect(sunX-90,sunY-90,180,180);
   ellipse(bg,sunX,sunY,29,29,night?'#e4edff':'#fff2be');
  }
  for(let i=0;i<22;i++){
   const x=r()*W,y=20+r()*145,w=30+r()*95;
   ellipse(bg,x,y,w,3+r()*8,'rgba(238,245,235,'+(night?.035:rain?.07:.15)+')');
  }
  const layers=[
   {base:250,amp:112,fill:night?'#465572':'#829fa4',light:'rgba(222,228,207,.20)'},
   {base:273,amp:88,fill:night?'#32485d':'#577e83',light:'rgba(178,210,188,.19)'},
   {base:292,amp:55,fill:night?'#273e4a':'#416e65',light:'rgba(158,188,137,.20)'}
  ];
  for(const layer of layers){
   const pts=[[-50,layer.base]];
   for(let x=-30;x<W+70;x+=55+r()*65)pts.push([x,layer.base-layer.amp*(.3+r()*.7)]);
   pts.push([W+80,layer.base+15],[-50,layer.base+15]);poly(bg,pts,layer.fill);
   for(let i=1;i<pts.length-2;i++){
    const [x,y]=pts[i],[nx,ny]=pts[i+1];
    poly(bg,[[x,y],[nx,ny],[x+(nx-x)*.36,layer.base+8]],layer.light);
   }
  }
  bg.fillStyle='#59755a';bg.fillRect(0,286,W,25);
  for(let x=-10;x<W+20;x+=7+r()*9){
   const y=290+r()*11,h=12+r()*26;
   tree(bg,x,y,h,r,night?'#344b4c':r()>.5?'#456f55':'#547b59');
  }
  for(let i=0;i<110;i++){
   const x=r()*W,y=301+r()*9,sz=2+r()*7;
   ellipse(bg,x,y,sz,sz*.35,r()>.5?'#7f846b':'#a09a78');
  }
  bg.fillStyle=gradient(bg,0,303,0,H,[[0,night?'#426477':'#71b6b0'],[.32,night?'#25485e':'#368e9b'],[1,night?'#172f49':'#18556e']]);
  bg.fillRect(0,307,W,H-307);
  // Perspective bands and facets become wider towards the viewer.
  const rows=[307,313,321,333,349,370,397,433,480,540,615,720];
  for(let j=0;j<rows.length-1;j++){
   const y=rows[j],ny=rows[j+1],step=32+j*12;
   for(let x=-step;x<W+step;x+=step){
    const xx=x+(r()-.5)*step*.3;
    poly(bg,[[xx,y],[xx+step,y],[xx+step*1.15,ny],[xx-step*.1,ny]],r()>.5?'rgba(197,239,214,'+(r()*.10)+')':'rgba(14,64,88,'+(r()*.13)+')');
   }
  }
  // Broken reflections of the far bank.
  for(let i=0;i<800;i++){
   const y=308+Math.pow(r(),1.9)*408,x=r()*W,depth=(y-300)/420;
   const len=2+r()*(10+depth*57);
   bg.strokeStyle=r()>.42?'rgba(207,239,218,'+(.08+r()*.19)+')':'rgba(20,81,91,'+(.08+r()*.20)+')';
   bg.lineWidth=.6+depth*1.1;bg.beginPath();bg.moveTo(x,y);bg.quadraticCurveTo(x+len*.5,y-1-depth*2,x+len,y);bg.stroke();
  }
  // Foreground reeds and stones frame the bank.
  for(const side of [0,1]){
   for(let i=0;i<32;i++){
    const x=side?W-r()*85:r()*100,y=H-4-r()*34,h=18+r()*65;
    bg.strokeStyle=r()>.5?'#537951':'#739365';bg.lineWidth=2+r()*2;
    bg.beginPath();bg.moveTo(x,y);bg.quadraticCurveTo(x+(r()-.5)*20,y-h*.7,x+(r()-.5)*25,y-h);bg.stroke();
   }
  }
  cached=weather;
 }
 function fish(c,x,y,size,dir,t,color='#e0af67'){
  c.save();c.translate(x,y);c.scale(size*dir,size);
  const wag=Math.sin(t*5)*4;
  poly(c,[[-17,0],[-31,-12+wag],[-28,0],[-31,12+wag],[-16,4]],'#4f8395');
  poly(c,[[-7,-7],[1,-16],[10,-7]],'#5d8d99');
  c.beginPath();c.moveTo(-20,0);c.bezierCurveTo(-7,-15,18,-12,25,0);c.bezierCurveTo(13,13,-8,12,-20,0);
  c.fillStyle=gradient(c,0,-10,0,10,[[0,'#4e8292'],[.42,color],[1,'#d7e7cc']]);c.fill();
  c.strokeStyle='rgba(51,89,91,.55)';c.lineWidth=1;c.beginPath();c.arc(11,0,5,1.8,4.4);c.stroke();
  ellipse(c,18,-3,2.3,2.3,'#e9f4d6');ellipse(c,18.6,-3,1.2,1.2,'#203541');
  poly(c,[[-1,3],[7,4],[0,10]],'#789ba0');c.restore();
 }
 function dock(c){
  const a=[82,626],b=[312,674],d=[451,467],e=[350,449];
  poly(c,[[98,632],[123,639],[122,700],[102,694]],'#59422f');
  poly(c,[[285,663],[307,668],[305,720],[286,714]],'#614730');
  poly(c,[[423,466],[439,470],[439,528],[425,526]],'#59422f');
  poly(c,[a,b,d,e],'#634631');
  const lerp=(p,q,t)=>[p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t];
  for(let i=0;i<20;i++){
   const t=i/20,u=(i+1)/20;
   const p=lerp(a,e,t),q=lerp(b,d,t),v=lerp(b,d,u),z=lerp(a,e,u);
   poly(c,[p,q,v,z],i%3===0?'#b18a5c':i%3===1?'#a67b50':'#bb9264');
   c.strokeStyle='#765638';c.lineWidth=1.4;c.beginPath();c.moveTo(...p);c.lineTo(...q);c.stroke();
   if(i%2===0){ellipse(c,p[0]+5,p[1]+2,1.7,1,'#634c39');ellipse(c,q[0]-5,q[1]-2,1.7,1,'#634c39');}
  }
 }
 function angler(c,t){
  c.save();c.translate(273,520);
  ellipse(c,2,10,41,9,'rgba(30,41,42,.28)');
  const limb=(pts,color)=>{c.strokeStyle=color;c.lineWidth=13;c.lineCap='round';c.lineJoin='round';c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.stroke();};
  limb([[-13,-42],[-18,-16],[-22,4]],'#344d60');limb([[5,-40],[13,-14],[17,5]],'#405b6a');
  limb([[-24,5],[-13,7]],'#594334');limb([[16,5],[29,7]],'#594334');
  c.fillStyle=gradient(c,-27,-95,15,-40,[[0,'#f1bf57'],[.55,'#c98735'],[1,'#9c622e']]);
  c.beginPath();c.moveTo(-22,-95);c.quadraticCurveTo(-2,-105,13,-89);c.lineTo(17,-43);c.quadraticCurveTo(-4,-31,-28,-43);c.closePath();c.fill();
  limb([[-17,-87],[-27,-64],[-9,-51]],'#ba8037');
  limb([[7,-88],[23,-68],[45,-67]],'#e2a647');
  ellipse(c,46,-67,8,6,'#e8b38b');
  ellipse(c,-3,-109,17,19,'#e4ae86');
  poly(c,[[-18,-115],[-17,-99],[-9,-94],[-11,-111]],'#775039');
  ellipse(c,8,-110,2,2,'#35404a');
  c.fillStyle='#456e64';c.beginPath();c.ellipse(-5,-123,21,12,0,Math.PI,Math.PI*2);c.fill();
  poly(c,[[-27,-124],[15,-128],[26,-121],[-20,-118]],'#709788');
  // Rod starts at the hand and the line reaches the float.
  const lift=Math.sin(t*1.8)*2;
  c.strokeStyle='#715032';c.lineWidth=5;c.lineCap='round';c.beginPath();c.moveTo(35,-66);c.quadraticCurveTo(105,-135,151,-177+lift);c.stroke();
  c.strokeStyle='#d6ba83';c.lineWidth=2;c.beginPath();c.moveTo(43,-73);c.quadraticCurveTo(105,-136,151,-177+lift);c.stroke();
  ellipse(c,47,-60,7,5,'#76684c');
  c.restore();
  return [424,343+liftValue(t)];
 }
 function liftValue(t){return Math.sin(t*1.8)*2;}
 function frame(ms){
  if(document.documentElement.classList.contains('scene-suspended')){frameId=0;return;}
  frameId=requestAnimationFrame(frame);if(ms-lastFrame<50)return;lastFrame=ms;
  const dpr=1,w=Math.round(canvas.clientWidth*dpr),h=Math.round(canvas.clientHeight*dpr);
  if(!w||!h)return;if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  ctx.setTransform(w/W,0,0,h/H,0,0);ctx.clearRect(0,0,W,H);
  const weather=scene.dataset.weather||'sunny',obs=document.documentElement.classList.contains('obs-mode'),t=ms/1000;
  if(!obs){if(cached!==weather)landscape(weather);ctx.drawImage(cache,0,0);}
  // Swimming silhouettes and their moving surface ripples.
  for(let i=0;i<7;i++){
   const x=((t*(8+i*1.5)+i*193)%1500)-100,y=365+(i%4)*68+Math.sin(t*.8+i)*7;
   ctx.globalAlpha=obs?.28:.38;fish(ctx,x,y,.33+(y-350)/650,1,t+i,'#a2c3ac');ctx.globalAlpha=1;
  }
  if(!obs)dock(ctx);
  else {ctx.save();ctx.translate(-65,60);dock(ctx);ctx.restore();}
  const tip=angler(ctx,t),biting=scene.classList.contains('biting');
  const bx=642+Math.sin(t*.7)*5,by=487+Math.sin(t*2.4)*(biting?9:2);
  ctx.strokeStyle='rgba(228,239,221,.85)';ctx.lineWidth=1.15;ctx.beginPath();ctx.moveTo(...tip);ctx.quadraticCurveTo(548,399,bx,by);ctx.stroke();
  for(let i=0;i<3;i++){
   const phase=(t*.48+i/3)%1;ctx.strokeStyle='rgba(198,238,221,'+((1-phase)*(biting?.8:.36))+')';ctx.lineWidth=1.7;
   ctx.beginPath();ctx.ellipse(bx,by+5,9+phase*(biting?68:32),3+phase*10,0,0,Math.PI*2);ctx.stroke();
  }
  ellipse(ctx,bx,by+4,7,2.5,'rgba(16,49,64,.5)');
  ellipse(ctx,bx,by-3,5,9,'#f1eee1');ellipse(ctx,bx,by-7,5,5,'#e55746');
  if(biting){const p=(t*1.6)%1;ctx.globalAlpha=Math.sin(p*Math.PI);fish(ctx,bx+24,by-12-Math.sin(p*Math.PI)*43,.9,1,t,'#e3bd64');ctx.globalAlpha=1;}
  if(weather==='rain'){
   ctx.strokeStyle='rgba(208,232,245,.35)';ctx.lineWidth=1.2;ctx.beginPath();
   for(let i=0;i<110;i++){const x=(i*139+t*95)%W,y=(i*83+t*490)%H;ctx.moveTo(x,y);ctx.lineTo(x-5,y+13);}ctx.stroke();
  }
 }
 window.addEventListener('cgamer-scene-resume',()=>{if(!frameId){lastFrame=0;frameId=requestAnimationFrame(frame);}});
 scene.classList.add('canvas-scene');frameId=requestAnimationFrame(frame);
})();

};
if(!document.querySelector('.scene').classList.contains('webgl-scene'))window.CGamerFishingFallback();
