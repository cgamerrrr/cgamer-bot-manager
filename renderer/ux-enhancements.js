'use strict';

// Workspace navigation preferences.
(()=>{
 const STORAGE_KEY='cgamer:last-page:v1';
 const RECENT_KEY='cgamer:recent-pages:v1';
 // Keep the existing shortcuts stable.
 const shortcuts=['overview','bot','platforms','multichat','commands','automation','translations','events','logs'];
 const pageNames=()=>Array.from(document.querySelectorAll('.nav[data-page]'),button=>button.dataset.page)
  .filter(name=>name&&document.getElementById('page-'+name));
 const editable=target=>!!target?.closest?.('input,textarea,select,[contenteditable="true"],[role="textbox"]');
 const validPage=name=>pageNames().includes(name);
 const read=key=>{try{return localStorage.getItem(key)||'';}catch{return '';}};
 const write=(key,value)=>{try{localStorage.setItem(key,value);}catch{}};
 const recent=()=>{try{const value=JSON.parse(read(RECENT_KEY)||'[]');return Array.isArray(value)?value.filter(validPage):[];}catch{return [];}};
 window.cgamerRecentPages=recent;
 const savePage=name=>{
  if(!validPage(name))return;
  write(STORAGE_KEY,name);
  write(RECENT_KEY,JSON.stringify([name,...recent().filter(page=>page!==name)].slice(0,5)));
 };
 if(typeof window.showPage==='function'){
  const originalShowPage=window.showPage;
  window.showPage=function(name){originalShowPage(name);savePage(name);};
 }
 document.querySelectorAll('.nav[data-page]').forEach(button=>{
  const index=shortcuts.indexOf(button.dataset.page);
  if(index<0)return;
  const shortcut='Ctrl+Alt+'+(index+1);
  button.setAttribute('aria-keyshortcuts',shortcut);
  if(!button.title)button.title=button.textContent.trim()+' · '+shortcut;
 });
 const help=document.querySelector('.quick-actions-help');
 if(help){const hint=document.createElement('span');hint.textContent='Ctrl+Alt+1…9 разделы';help.append(hint);}
 const restore=read(STORAGE_KEY);
 if(validPage(restore)&&typeof window.showPage==='function')window.showPage(restore);
 document.addEventListener('keydown',event=>{
  if(!(event.ctrlKey&&event.altKey)||event.metaKey||event.shiftKey||editable(event.target))return;
  const name=shortcuts[Number(event.key)-1];
  if(!name||!validPage(name)||typeof window.showPage!=='function')return;
  event.preventDefault();window.showPage(name);
 });
})();
