'use strict';

// Small, dependency-free UX helpers shared by every page.
(()=>{
 const STORAGE_KEY='cgamer:last-page:v1';
 const pages=['overview','bot','platforms','multichat','commands','automation','translations','events','logs','settings'];
 const editable=target=>!!target?.closest?.('input,textarea,select,[contenteditable="true"],[role="textbox"]');
 const validPage=name=>pages.includes(name)&&document.getElementById('page-'+name);
 const readPage=()=>{try{return localStorage.getItem(STORAGE_KEY)||'';}catch{return '';}};
 const savePage=name=>{if(!validPage(name))return;try{localStorage.setItem(STORAGE_KEY,name);}catch{}};
 const restore=readPage();
 if(validPage(restore)&&typeof window.showPage==='function')window.showPage(restore);
 document.addEventListener('click',event=>{
  const nav=event.target.closest?.('.nav[data-page]');
  const goto=event.target.closest?.('[data-goto]');
  const name=nav?.dataset.page||goto?.dataset.goto;
  if(name)savePage(name);
 },true);
 document.addEventListener('keydown',event=>{
  if(!(event.ctrlKey&&event.altKey)||event.metaKey||event.shiftKey||editable(event.target))return;
  const index=event.key==='0'?9:Number(event.key)-1;
  if(!Number.isInteger(index)||index<0||index>=pages.length)return;
  const name=pages[index];
  if(!validPage(name)||typeof window.showPage!=='function')return;
  event.preventDefault();
  window.showPage(name);
  savePage(name);
 });
})();
