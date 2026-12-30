import * as THREE from 'three';

function startScene(){
 const sceneElement=document.querySelector('.scene'), canvas=document.createElement('canvas');
 canvas.id='sceneWebGL';canvas.setAttribute('aria-hidden','true');sceneElement.prepend(canvas);
 let renderer;
 try{renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:false,powerPreference:'low-power'});}
 catch{canvas.remove();return;}
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(43,1,.1,240);
 camera.position.set(4,5.3,11);camera.lookAt(-2,.7,-9);
 renderer.setPixelRatio(Math.min(devicePixelRatio||1,1));
 renderer.outputColorSpace=THREE.SRGBColorSpace;
 renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
 renderer.setClearColor(0x000000,0);
 const random=(()=>{let n=77123;return ()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};})();
 const mat=(color,extra={})=>new THREE.MeshStandardMaterial({color,roughness:.82,flatShading:true,...extra});
 const mesh=(geometry,material,parent=scene)=>{const obj=new THREE.Mesh(geometry,material);parent.add(obj);return obj;};
 const box=(x,y,z,m,p=scene)=>mesh(new THREE.BoxGeometry(x,y,z),m,p);
 const sphere=(x,y,z,m,p=scene)=>{const o=mesh(new THREE.SphereGeometry(1,12,9),m,p);o.scale.set(x,y,z);return o;};
 const cylinder=(top,bottom,height,m,p=scene,sides=9)=>mesh(new THREE.CylinderGeometry(top,bottom,height,sides),m,p);
 const tube=(points,radius,m,p=scene)=>mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(v=>new THREE.Vector3(...v))),24,radius,6,false),m,p);
 const skyCanvas=document.createElement('canvas');skyCanvas.width=1024;skyCanvas.height=512;
 const skyCtx=skyCanvas.getContext('2d');
 const skyTexture=new THREE.CanvasTexture(skyCanvas);skyTexture.colorSpace=THREE.SRGBColorSpace;
 function sky(weather){
  const night=weather==='night',rain=weather==='rain',cloud=weather==='cloudy';
  const g=skyCtx.createLinearGradient(0,0,0,512);
  g.addColorStop(0,night?'#16213e':rain?'#334b62':cloud?'#7196ac':'#72b8df');
  g.addColorStop(.66,night?'#7084a1':rain?'#8ba5ac':'#d1e7e4');
  g.addColorStop(1,night?'#526a81':'#8cbfc3');skyCtx.fillStyle=g;skyCtx.fillRect(0,0,1024,512);
  if(!rain&&!cloud){
   const glow=skyCtx.createRadialGradient(785,95,5,785,95,68);
   glow.addColorStop(0,night?'#e0eaff':'#fff5c9');glow.addColorStop(1,'#ffffff00');
   skyCtx.fillStyle=glow;skyCtx.fillRect(710,20,150,150);
   skyCtx.fillStyle=night?'#e2edff':'#fff4c6';skyCtx.beginPath();skyCtx.arc(785,95,17,0,Math.PI*2);skyCtx.fill();
  }
  const cr=(()=>{let n=391;return ()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};})();
  for(let i=0;i<28;i++){
   const x=cr()*1024,y=24+cr()*155,w=28+cr()*83;
   skyCtx.save();skyCtx.translate(x,y);skyCtx.scale(1,.19);
   const cg=skyCtx.createRadialGradient(0,0,0,0,0,w);
   cg.addColorStop(0,'rgba(243,247,240,'+(night?.035:rain?.10:.25)+')');cg.addColorStop(1,'rgba(243,247,240,0)');
   skyCtx.fillStyle=cg;skyCtx.fillRect(-w,-w,w*2,w*2);skyCtx.restore();
  }
  skyTexture.needsUpdate=true;
 }
 scene.add(new THREE.HemisphereLight(0xe5f5ff,0x638b83,2.0));
 const sun=new THREE.DirectionalLight(0xffe1a8,2.4);sun.position.set(14,25,-16);scene.add(sun);
 const fill=new THREE.DirectionalLight(0x9ad8ff,.55);fill.position.set(-15,12,12);scene.add(fill);
 const landscape=new THREE.Group();scene.add(landscape);
 const terrainGeo=new THREE.PlaneGeometry(190,90,76,36);terrainGeo.rotateX(-Math.PI/2);
 const pos=terrainGeo.attributes.position,colors=[];
 for(let i=0;i<pos.count;i++){
  const x=pos.getX(i),z=pos.getZ(i)-79,depth=Math.max(0,(-z-34)/75);
  const ridge=(Math.sin(x*.084+z*.032)*.34+Math.sin(x*.17-z*.07)*.18+Math.cos(x*.039+z*.12)*.38);
  const h=Math.max(-1,depth*(9+ridge*13)+(random()-.5)*Math.min(1.2,depth*4));
  pos.setXYZ(i,x,h-1.2,z);
  const c=new THREE.Color(h<1.3?0x9c9b76:h<4?0x66865d:h<10?0x567864:0x779094);
  c.multiplyScalar(.88+random()*.19);colors.push(c.r,c.g,c.b);
 }
 terrainGeo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));terrainGeo.computeVertexNormals();
 mesh(terrainGeo,mat(0xffffff,{vertexColors:true}),landscape);
 const bank=mesh(new THREE.PlaneGeometry(190,15),mat(0x69865b),landscape);
 bank.rotation.x=-Math.PI/2;bank.position.set(0,-.03,-39);
 const treeCount=360,treeGeo=new THREE.ConeGeometry(1,1,7),treeMat=mat(0xffffff);
 const trees=new THREE.InstancedMesh(treeGeo,treeMat,treeCount*2),trunks=new THREE.InstancedMesh(new THREE.CylinderGeometry(.08,.12,1,5),mat(0x66513a),treeCount);
 const dummy=new THREE.Object3D();
 for(let i=0;i<treeCount;i++){
  const x=(random()-.5)*150,z=-34-random()*16,h=1.2+random()*3.7;
  for(let k=0;k<2;k++){
   dummy.position.set(x,h*(.47+k*.27),z);dummy.scale.set(h*(.22-k*.035),h*.73,h*(.22-k*.035));
   dummy.rotation.y=random()*6;dummy.updateMatrix();trees.setMatrixAt(i*2+k,dummy.matrix);
   trees.setColorAt(i*2+k,new THREE.Color([0x416f51,0x537e56,0x64865b,0x365f4e][Math.floor(random()*4)]));
  }
  dummy.position.set(x,.3,z);dummy.scale.set(1,h*.22,1);dummy.rotation.y=0;dummy.updateMatrix();trunks.setMatrixAt(i,dummy.matrix);
 }
 landscape.add(trees,trunks);
 const rockGeo=new THREE.DodecahedronGeometry(1,0),rocks=new THREE.InstancedMesh(rockGeo,mat(0x898c76),110);
 for(let i=0;i<110;i++){
  dummy.position.set((random()-.5)*150,-.1,-32-random()*5);dummy.scale.set(.2+random()*1.2,.15+random()*.6,.3+random());dummy.rotation.set(random()*.4,random()*6,0);dummy.updateMatrix();rocks.setMatrixAt(i,dummy.matrix);
 }landscape.add(rocks);
 const floor=mesh(new THREE.PlaneGeometry(180,150),mat(0x548a77));
 floor.rotation.x=-Math.PI/2;floor.position.set(0,-2.8,-20);landscape.add(floor);
 const waterTime={value:0};
 const waterMaterial=new THREE.ShaderMaterial({
  uniforms:{uTime:waterTime},transparent:true,depthWrite:false,side:THREE.DoubleSide,
  vertexShader:`
   uniform float uTime;
   varying vec3 vWorld;
   void main(){
    vec3 p=position;
    p.y+=.025*sin(p.x*1.7+p.z*.8+uTime*1.1)+.015*sin(p.z*2.8-p.x*.6+uTime*.8);
    vec4 world=modelMatrix*vec4(p,1.0);
    vWorld=world.xyz;
    gl_Position=projectionMatrix*viewMatrix*world;
   }`,
  fragmentShader:`
   uniform float uTime;
   varying vec3 vWorld;
   void main(){
    vec2 p=vWorld.xz;
    float a=p.x*1.7+p.y*.8+uTime*1.1;
    float b=p.y*2.8-p.x*.6+uTime*.8;
    float c=p.y*7.4+p.x*2.1-uTime*1.4;
    float d=p.x*5.3-p.y*4.6+uTime*.9;
    float dx=.075*cos(a)-.035*cos(b)+.025*cos(c)+.032*cos(d);
    float dz=.035*cos(a)+.105*cos(b)+.045*cos(c)-.028*cos(d);
    vec3 n=normalize(vec3(-dx,1.0,-dz));
    vec3 view=normalize(cameraPosition-vWorld);
    float fresnel=.06+.72*pow(1.0-max(dot(n,view),0.0),3.0);
    float shallows=1.0-smoothstep(4.0,34.0,abs(p.y+32.0));
    float caustic=pow(max(0.0,1.0-abs(sin(a*.9+sin(b*.3))+sin(b*1.2))*.55),9.0);
    vec3 body=mix(vec3(.012,.135,.20),vec3(.055,.31,.245),shallows);
    body+=vec3(.014,.035,.026)*caustic;
    vec3 reflected=mix(vec3(.20,.40,.47),vec3(.48,.69,.77),max(n.z,0.0));
    vec3 halfDir=normalize(view+normalize(vec3(.5,.65,-.7)));
    float spec=pow(max(dot(n,halfDir),0.0),110.0);
    float edge=pow(max(0.0,sin(c)*.5+sin(d)*.5),12.0);
    vec3 color=mix(body,reflected,fresnel)+vec3(1.0,.83,.52)*spec*.85+edge*.035;
    gl_FragColor=vec4(color,.78);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
 });
 const waterGeo=new THREE.PlaneGeometry(180,140,150,120);waterGeo.rotateX(-Math.PI/2);
 const water=mesh(waterGeo,waterMaterial);water.position.set(0,0,-20);water.renderOrder=2;
 // Small reflective crests break up the surface at every viewing distance.
 const crestMaterial=new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.36,depthWrite:false,side:THREE.DoubleSide});
 const crests=new THREE.InstancedMesh(new THREE.CircleGeometry(1,8),crestMaterial,850);
 for(let i=0;i<850;i++){
  const x=(random()-.5)*72,z=13-random()*46;
  dummy.position.set(x,.038+random()*.018,z);
  dummy.rotation.set(-Math.PI/2,0,(random()-.5)*.12);
  dummy.scale.set(.06+random()*.65,.008+random()*.035,1);dummy.updateMatrix();
  crests.setMatrixAt(i,dummy.matrix);
  crests.setColorAt(i,new THREE.Color(random()>.35?0xa6ddd2:0x438c9b));
 }
 crests.renderOrder=3;landscape.add(crests);
 const grain=document.createElement('canvas');grain.width=256;grain.height=64;
 const grainCtx=grain.getContext('2d');grainCtx.fillStyle='#e5d0ac';grainCtx.fillRect(0,0,256,64);
 for(let i=0;i<150;i++){
  const y=random()*64,x=random()*256;
  grainCtx.strokeStyle='rgba(92,54,27,'+(.04+random()*.14)+')';grainCtx.lineWidth=.4+random()*.7;
  grainCtx.beginPath();grainCtx.moveTo(x,y);grainCtx.quadraticCurveTo(x+25,y+random()*3,x+40+random()*70,y);grainCtx.stroke();
 }
 const woodTexture=new THREE.CanvasTexture(grain);woodTexture.colorSpace=THREE.SRGBColorSpace;
 const wood=[0xc59560,0xd0a572,0xd9ad79,0xb98b58].map(color=>mat(color,{map:woodTexture})),darkWood=mat(0x705138);
 const dock=new THREE.Group();scene.add(dock);dock.position.set(-5,.22,2);dock.rotation.y=-.16;
 const dockShadow=mesh(new THREE.PlaneGeometry(2.9,9.7),new THREE.MeshBasicMaterial({color:0x163f50,transparent:true,opacity:.23,depthWrite:false}),dock);
 dockShadow.rotation.x=-Math.PI/2;dockShadow.position.set(.1,-.18,2);
 for(let i=0;i<26;i++){
  const board=box(2.5,.12,.34,wood[i%4],dock);board.position.set(0,.05,-2.4+i*.36);
  if(i%2===0)for(const x of [-1.04,1.04]){const nail=cylinder(.028,.028,.014,darkWood,dock,6);nail.position.set(x,.121,-2.4+i*.36);}
 }
 for(const x of [-1.05,1.05])for(const z of [-2.15,1.8,5.9]){
  const post=cylinder(.13,.18,2.4,darkWood,dock,7);post.position.set(x,-1.1,z);
 }
 for(const x of [-1.05,1.05]){const beam=box(.17,.25,9.5,darkWood,dock);beam.position.set(x,-.18,2);}
 const fisher=new THREE.Group();dock.add(fisher);fisher.position.set(-.15,.14,-1.25);
 const coat=mat(0xd89d3f),pants=mat(0x334b61),boots=mat(0x604534),skin=mat(0xe6b18b),hat=mat(0x4f8174);
 function limb(a,b,r,m,parent=fisher){return tube([a,b],r,m,parent);}
 for(const z of [-.2,.2]){
  limb([0,.85,z],[.05,.14,z],.13,pants);
  const boot=box(.4,.18,.23,boots,fisher);boot.position.set(.12,.09,z);
 }
 const body=cylinder(.25,.34,.68,coat,fisher);body.position.y=1.12;
 const head=sphere(.23,.25,.22,skin,fisher);head.position.set(.025,1.68,0);
 const hair=sphere(.14,.20,.22,boots,fisher);hair.position.set(-.12,1.68,0);
 const brim=cylinder(.35,.35,.045,hat,fisher);brim.position.set(.02,1.85,0);
 const crown=cylinder(.19,.24,.20,hat,fisher);crown.position.set(-.02,1.96,0);
 const hatBand=cylinder(.245,.245,.055,darkWood,fisher);hatBand.position.set(-.02,1.9,0);
 const pack=box(.18,.39,.39,darkWood,fisher);pack.position.set(-.29,1.15,0);
 const hood=sphere(.20,.12,.24,coat,fisher);hood.position.set(-.13,1.47,0);
 for(const z of [-.13,.13]){const eye=sphere(.025,.035,.025,boots,fisher);eye.position.set(.205,1.70,z);}
 limb([0,1.36,-.21],[.34,1.11,-.1],.10,coat);
 limb([.34,1.11,-.1],[.57,1.23,0],.085,coat);
 limb([0,1.36,.21],[.28,1.10,.2],.10,coat);
 limb([.28,1.10,.2],[.58,1.23,.04],.085,coat);
 const hand=sphere(.11,.10,.11,skin,fisher);hand.position.set(.59,1.24,0);
 const rodGroup=new THREE.Group();fisher.add(rodGroup);rodGroup.position.set(.59,1.24,0);
 const rodMat=mat(0x795332);
 tube([[0,0,0],[.8,.7,-.6],[1.65,1.22,-1.35],[2.15,1.48,-1.9]],.035,rodMat,rodGroup);
 const reel=sphere(.10,.10,.08,mat(0x747f82),rodGroup);reel.position.set(.11,-.08,0);
 const lineMaterial=new THREE.LineBasicMaterial({color:0xe5efdf,transparent:true,opacity:.88});
 let lineGeo=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()]);
 const line=new THREE.Line(lineGeo,lineMaterial);scene.add(line);
 const float=new THREE.Group();scene.add(float);
 const ftop=sphere(.085,.095,.085,mat(0xf05c43),float);ftop.position.y=.07;
 sphere(.08,.12,.08,mat(0xf1eee0),float);
 const rings=[];
 for(let i=0;i<3;i++){
  const ring=mesh(new THREE.RingGeometry(.96,1,48),new THREE.MeshBasicMaterial({color:0xbfe4d7,transparent:true,opacity:.3,side:THREE.DoubleSide,depthWrite:false}));
  ring.rotation.x=-Math.PI/2;ring.renderOrder=3;rings.push(ring);
 }
 const fishList=[];
 function makeFish(color,size){
  const group=new THREE.Group();scene.add(group);
  const fishMat=mat(color),body=sphere(.48*size,.19*size,.13*size,fishMat,group);
  const tail=mesh(new THREE.ConeGeometry(.22*size,.32*size,3),fishMat,group);
  tail.rotation.z=Math.PI/2;tail.position.x=-.55*size;
  const fin=mesh(new THREE.ConeGeometry(.12*size,.22*size,3),fishMat,group);fin.position.set(-.05*size,.17*size,0);
  const eye=sphere(.035*size,.035*size,.035*size,boots,group);eye.position.set(.34*size,.035*size,.10*size);
  return group;
 }
 for(let i=0;i<12;i++)fishList.push(makeFish([0x9fc9a7,0xd8ae68,0x80b9bc,0xabb795][i%4],.55+random()*.65));
 const jumpFish=makeFish(0xe5bd63,1.05);
 const rainCount=420,rainPositions=new Float32Array(rainCount*6);
 const rainGeometry=new THREE.BufferGeometry();
 rainGeometry.setAttribute('position',new THREE.BufferAttribute(rainPositions,3));
 const rainLines=new THREE.LineSegments(rainGeometry,new THREE.LineBasicMaterial({color:0xd5efff,transparent:true,opacity:.32,depthWrite:false}));
 rainLines.frustumCulled=false;scene.add(rainLines);
 const drops=Array.from({length:rainCount},()=>[random()*34-18,random()*14,random()*32-22]);
 const floatPos=new THREE.Vector3(),tip=new THREE.Vector3(),temp=new THREE.Vector3();
 let last=0,lastRendered=0,renderScale=1,slowFrames=0,fastFrames=0,weatherNow='',obsNow=false,frameId=0,phase='',phaseStart=0;
 function resize(){
  const w=sceneElement.clientWidth,h=sceneElement.clientHeight;if(!w||!h)return;
  camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);
 }
 addEventListener('resize',resize);resize();
 function frame(ms){
  if(document.documentElement.classList.contains('scene-suspended')){frameId=0;return;}
  frameId=requestAnimationFrame(frame);
  const elapsed=ms-last,interval=1000/24;if(elapsed<interval)return;
  last=ms-(elapsed%interval);
  if(lastRendered){
   const gap=ms-lastRendered;
   if(gap>85){slowFrames++;fastFrames=0;}
   else if(gap<65){fastFrames++;slowFrames=Math.max(0,slowFrames-1);}
   else {slowFrames=Math.max(0,slowFrames-1);fastFrames=0;}
   if(slowFrames>=35&&renderScale>0.6){renderScale=renderScale>0.75?0.75:0.6;renderer.setPixelRatio(renderScale);slowFrames=0;}
   if(fastFrames>=240&&renderScale<1){renderScale=renderScale<0.75?0.75:1;renderer.setPixelRatio(renderScale);fastFrames=0;}
  }
  lastRendered=ms;
  const t=ms/1000,weather=sceneElement.dataset.weather||'sunny',obs=document.documentElement.classList.contains('obs-mode');
  if(weather!==weatherNow||obs!==obsNow){
   weatherNow=weather;obsNow=obs;sky(weather);
   scene.background=obs?null:skyTexture;landscape.visible=!obs;water.visible=!obs;
   fishList.forEach(f=>{f.visible=!obs;});
   sun.intensity=weather==='night'?.65:weather==='rain'?1.0:2.4;
   scene.fog=obs?null:new THREE.FogExp2(weather==='night'?0x536681:weather==='rain'?0x819ca8:0xaacac8,.012);
  }
  waterTime.value=t;
  const biting=sceneElement.classList.contains('biting');
  const nextPhase=sceneElement.dataset.phase||'idle';
  if(nextPhase!==phase){phase=nextPhase;phaseStart=t;}
  const phaseTime=t-phaseStart,castProgress=phase==='casting'?Math.min(1,phaseTime/1.2):1;
  rodGroup.rotation.z=Math.sin(t*1.6)*.012+(biting?Math.sin(t*9)*.055:0)+Math.sin(castProgress*Math.PI)*.23;
  rodGroup.updateWorldMatrix(true,false);
  tip.set(2.15,1.48,-1.9);rodGroup.localToWorld(tip);
  floatPos.set(-.5+Math.sin(t*.7)*.08,biting?.06+Math.sin(t*8)*.08:.05,-3.9);
  if(castProgress<1){
   floatPos.lerp(tip,1-castProgress);floatPos.y+=Math.sin(castProgress*Math.PI)*1.8;
  }
  float.position.copy(floatPos);
  const attr=lineGeo.attributes.position;
  attr.setXYZ(0,tip.x,tip.y,tip.z);temp.copy(tip).lerp(floatPos,.5);temp.y-=.28;
  attr.setXYZ(1,temp.x,temp.y,temp.z);attr.setXYZ(2,floatPos.x,floatPos.y+.1,floatPos.z);attr.needsUpdate=true;lineGeo.computeBoundingSphere();
  rings.forEach((ring,i)=>{const phase=(t*.45+i/3)%1,scale=.12+phase*(biting?1.25:.68);ring.position.set(floatPos.x,.035+i*.002,floatPos.z);ring.scale.setScalar(scale);ring.material.opacity=(1-phase)*(biting?.65:.32);});
  if(!obs)fishList.forEach((f,i)=>{const a=t*(.12+(i%3)*.025)+i*1.9;f.position.set(Math.sin(a)*(5+i*.6),-.35-(i%3)*.22,-5+Math.cos(a)*(5+i*.5));f.rotation.y=-Math.atan2(-Math.sin(a)*(5+i*.5),Math.cos(a)*(5+i*.6));f.rotation.z=Math.sin(t*3+i)*.06;f.visible=true;});
  const caught=sceneElement.classList.contains('caught');
  jumpFish.visible=biting||caught;
  if(biting||caught){
   const p=(t*(caught?.7:1.4))%1;
   jumpFish.position.set(floatPos.x+.35,Math.sin(p*Math.PI)*(caught?1.8:1.2)-.25,floatPos.z);
   jumpFish.rotation.z=Math.cos(p*Math.PI)*.7;jumpFish.scale.setScalar(caught?1.5:1);
  }
  rainLines.visible=weather==='rain';
  if(rainLines.visible){
   const visibleDrops=obs?180:rainCount;
   rainGeometry.setDrawRange(0,visibleDrops*2);
   for(let i=0;i<visibleDrops;i++){
    const [x,y,z]=drops[i],height=((y-t*7)%14+14)%14,offset=i*6,slant=x-height*.035;
    rainPositions[offset]=slant;rainPositions[offset+1]=height;rainPositions[offset+2]=z;
    rainPositions[offset+3]=slant-.015;rainPositions[offset+4]=height-.35;rainPositions[offset+5]=z;
   }
   rainGeometry.attributes.position.needsUpdate=true;
  }
  renderer.render(scene,camera);
 }
 window.addEventListener('cgamer-scene-resume',()=>{if(!frameId){last=0;lastRendered=0;frameId=requestAnimationFrame(frame);}});
 sceneElement.classList.add('canvas-scene','webgl-scene');frameId=requestAnimationFrame(frame);
 canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();cancelAnimationFrame(frameId);canvas.remove();sceneElement.classList.remove('webgl-scene','canvas-scene');window.CGamerFishingFallback?.();});
}
try{startScene();}catch(error){console.warn('3D fishing scene unavailable',error);}
