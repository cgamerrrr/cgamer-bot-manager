'use strict';
const EVENTS=new Set(['twitch.follow','twitch.subscription','twitch.resubscription','twitch.subscription.gift','twitch.subscription.gift-bomb','twitch.cheer','twitch.raid','fishing.catch','donation','clip.created','fault']);
const CLIP_EVENTS=['twitch.subscription','twitch.cheer','twitch.raid','fishing.catch'];
const KEYS=['CommandOrControl+Shift+F8','CommandOrControl+Shift+F9','CommandOrControl+Shift+F10','CommandOrControl+Shift+F11'];
const THEMES=['neon','minimal','space','fishing'];
const text=(v,n=100)=>String(v||'').replace(/[<>\x00-\x1f]/g,' ').trim().slice(0,n);
const clamp=(v,min,max,f)=>Number.isFinite(Number(v))?Math.max(min,Math.min(max,Math.round(Number(v)))):f;
function normalizeStudioConfig(v={}){
 const schedules=(Array.isArray(v.schedules)?v.schedules:[]).slice(0,40).map(r=>({
  id:text(r.id,40),title:text(r.title,80),at:text(r.at,30),reminded:r.reminded===true
 })).filter(r=>r.id&&r.title&&Number.isFinite(Date.parse(r.at)));
 const hotkeys={};for(const action of ['start','break','end','mark'])if(KEYS.includes(v.hotkeys?.[action])&&!Object.values(hotkeys).includes(v.hotkeys[action]))hotkeys[action]=v.hotkeys[action];
 const alertTemplates={};for(const type of EVENTS){const t=text(v.alertTemplates?.[type],120);if(t)alertTemplates[type]=t;}
 return {theme:THEMES.includes(v.theme)?v.theme:'fishing',animation:['fade','slide','none'].includes(v.animation)?v.animation:'slide',alertTemplates,alertSeconds:clamp(v.alertSeconds,2,30,6),
  alerts:v.alerts!==false,compact:v.compact===true,autoReport:v.autoReport!==false,
  autoClips:v.autoClips===true,clipEvents:(Array.isArray(v.clipEvents)?v.clipEvents:[]).filter(x=>CLIP_EVENTS.includes(x)),
  hotkeys,schedules,obsPort:clamp(v.obsPort,1,65535,4455)};
}
function faultAdvice(message){
 const s=String(message||'').toLowerCase();
 if(/oauth|токен|авторизац|401|403/.test(s))return 'Проверь токен Twitch и разрешения аккаунта в разделе Twitch.';
 if(/сеть|network|timeout|тайм.?аут|переподключ|соединен|соединён/.test(s))return 'Проверь интернет и состояние подключения Twitch.';
 if(/obs|websocket/.test(s))return 'Проверь сервер WebSocket OBS, порт и пароль.';
 if(/запис|файл|диск|хранилищ/.test(s))return 'Проверь свободное место и права записи в папке менеджера.';
 return 'Открой журнал менеджера и проверь последнее сообщение об ошибке.';
}
function createStudioPro({load=()=>null,save=()=>{},now=Date.now,notify=()=>{},onChange=()=>{}}={}){
 const raw=load()||{};
 const state={config:normalizeStudioConfig(raw.config),session:raw.session||null,reports:Array.isArray(raw.reports)?raw.reports.slice(0,30):[],timeline:Array.isArray(raw.timeline)?raw.timeline.slice(-1000):[]};
 let timer=null;
 function persist(){if(timer){clearTimeout(timer);timer=null;}save(state);}
 function later(){if(!timer){timer=setTimeout(()=>{timer=null;try{save(state);}catch{}},5000);timer.unref?.();}}
 function changed(){persist();onChange();}
 function event(type,payload={}){
  if(!EVENTS.has(type))return;
  const entry={type,time:now(),user:text(payload.username,25),detail:text(payload.detail||payload.title||payload.message,120),count:clamp(payload.bits||payload.viewers||payload.count,0,1000000,1)};
  state.timeline.push(entry);state.timeline=state.timeline.slice(-1000);
  if(state.session){const s=state.session;s.events.push(entry);s.events=s.events.slice(-2000);}
  later();onChange();return entry;
 }
 function activity(){
  if(!state.session)return;
  const s=state.session;s.chatMessages=(s.chatMessages||0)+1;s.chatBuckets=s.chatBuckets||{};
  const hour=Math.floor((now()-s.start)/3600000);s.chatBuckets[hour]=(s.chatBuckets[hour]||0)+1;later();
 }
 function start(source='manual'){if(state.session)return state.session;state.session={source:source==='obs'?'obs':'manual',start:now(),events:[],marks:[],chatMessages:0,chatBuckets:{}};changed();return state.session;}
 function mark(label='Интересный момент'){
  if(!state.session)start();state.session.marks.push({time:now(),label:text(label,80)});state.session.marks=state.session.marks.slice(-200);changed();
 }
 function end(){
  if(!state.session)return null;
  const s=state.session,counts={'chat.message':s.chatMessages||0},buckets={...(s.chatBuckets||{})};
  for(const e of s.events){counts[e.type]=(counts[e.type]||0)+1;const hour=Math.floor((e.time-s.start)/3600000);buckets[hour]=(buckets[hour]||0)+1;}
  const report={start:s.start,end:now(),counts,buckets,marks:s.marks,events:s.events.slice(-200)};
  state.reports.unshift(report);state.reports=state.reports.slice(0,30);state.session=null;changed();return report;
 }
 function tick(){
  const due=state.config.schedules.filter(r=>!r.reminded&&Date.parse(r.at)<=now());
  for(const r of due){r.reminded=true;notify('Скоро эфир: '+r.title);}
  if(due.length)changed();
 }
 return {event,activity,start,end,mark,tick,currentSession:()=>state.session,isCurrentSession:session=>!!session&&state.session===session,flush:persist,
  config:()=>JSON.parse(JSON.stringify(state.config)),
  configure(v){state.config=normalizeStudioConfig(v);changed();return this.config();},
  snapshot(){return JSON.parse(JSON.stringify(state));}};
}
function reportHtml(report){
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const rows=Object.entries(report.counts||{}).map(([k,v])=>'<li>'+esc(k)+' <b>'+esc(v)+'</b></li>').join('');
 const values=Object.entries(report.buckets||{}).sort((a,b)=>Number(a[0])-Number(b[0]));
 const max=Math.max(1,...values.map(x=>Number(x[1])||0));
 const bars=values.map(([hour,n])=>'<div class="bar" style="height:'+Math.max(4,Math.round(Number(n)/max*120))+'px" title="'+esc(hour)+' ч. · '+esc(n)+'"></div>').join('');
 return '<!doctype html><html lang="ru"><meta charset="utf-8"><title>Отчёт эфира</title><style>body{max-width:800px;margin:auto;padding:24px;background:#111b2a;color:#edf4ff;font:16px system-ui}.chart{display:flex;gap:8px;align-items:end;height:140px}.bar{background:#71d9cb;flex:1;border-radius:5px 5px 0 0}li{padding:8px}p{color:#b7c7db}</style><h1>Итоги эфира</h1><p>'+esc(new Date(report.start).toLocaleString('ru-RU'))+' — '+esc(new Date(report.end).toLocaleString('ru-RU'))+'</p><h2>События по часам</h2><div class="chart">'+bars+'</div><ul>'+rows+'</ul><h2>Отметки</h2><ul>'+(report.marks||[]).map(m=>'<li>'+esc(new Date(m.time).toLocaleString('ru-RU'))+' · '+esc(m.label)+'</li>').join('')+'</ul></html>';
}
module.exports={normalizeStudioConfig,createStudioPro,reportHtml,faultAdvice,CLIP_EVENTS,KEYS,THEMES};
