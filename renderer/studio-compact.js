'use strict';
const status=document.getElementById('compactStatus');
async function refresh(){
 try{
  const r=await window.cgamer.studioPro({action:'snapshot'});if(!r.ok)throw Error(r.message);
  status.textContent=r.studio.session?'Сеанс идёт':'Сеанс не начат';
  const checks=document.getElementById('compactChecks'),events=document.getElementById('compactEvents');
  checks.replaceChildren();events.replaceChildren();
  for(const c of r.checks){const p=document.createElement('p');p.textContent=(c.ok?'✓ ':'○ ')+c.name;checks.append(p);}
  for(const e of r.studio.timeline.slice(-5).reverse()){const p=document.createElement('p');p.textContent=e.type+' · '+e.user+' '+e.detail;events.append(p);}
 }catch(e){status.textContent=e.message||'Нет связи с менеджером.';}
}
for(const b of document.querySelectorAll('[data-action]'))b.onclick=async()=>{
 const r=await window.cgamer.studioPro({action:'scenario',scenario:b.dataset.action});
 if(!r.ok){status.textContent=r.message;return;}await refresh();
};
void refresh();setInterval(()=>void refresh(),15000);
