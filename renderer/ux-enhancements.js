'use strict';

// Small, dependency-free UX helpers shared by every page.
(()=>{
 const STORAGE_KEY='cgamer:last-page:v1';
 // Keep this list aligned with every data-page and page-* section in index.html.
 const pages=['overview','bot','analytics','platforms','fishing','multichat','commands','automation','translations','events','logs','settings','admin'];
 // Preserve the original shortcuts so existing muscle memory does not change.
 const shortcuts={'1':'overview','2':'bot','3':'platforms','4':'multichat','5':'commands','6':'automation','7':'translations','8':'events','9':'logs','0':'settings'};
 const editable=target=>!!target?.closest?.('input,textarea,select,[contenteditable="true"],[role="textbox"]');
 const validPage=name=>pages.includes(name)&&document.getElementById('page-'+name);
 const readPage=()=>{try{return localStorage.getItem(STORAGE_KEY)||'';}catch{return '';}};
 const savePage=name=>{if(!validPage(name))return;try{localStorage.setItem(STORAGE_KEY,name);}catch{}};
 if(typeof window.showPage==='function'){
  const originalShowPage=window.showPage;
  window.showPage=function(name){originalShowPage(name);savePage(name);};
 }
 document.querySelectorAll('.nav[data-page]').forEach(button=>{
  const key=Object.keys(shortcuts).find(candidate=>shortcuts[candidate]===button.dataset.page);
  if(!key)return;
  const shortcut=key==='0'?'Ctrl+Alt+0':`Ctrl+Alt+${key}`;
  button.setAttribute('aria-keyshortcuts',shortcut);
  if(!button.title)button.title=button.textContent.trim()+' · '+shortcut;
 });
 const help=document.querySelector('.quick-actions-help');
 if(help){const hint=document.createElement('span');hint.textContent='Ctrl+Alt+1…0 разделы';help.append(hint);}
 const restore=readPage();
 if(validPage(restore)&&typeof window.showPage==='function')window.showPage(restore);
 document.addEventListener('keydown',event=>{
  if(!(event.ctrlKey&&event.altKey)||event.metaKey||event.shiftKey||editable(event.target))return;
  const name=shortcuts[event.key];
  if(!name||!validPage(name)||typeof window.showPage!=='function')return;
  event.preventDefault();
  window.showPage(name);
 });
})();
