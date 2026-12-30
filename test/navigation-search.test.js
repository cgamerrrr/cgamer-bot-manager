'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {normalize,search}=require('../renderer/navigation-search');
test('search normalizes case, whitespace and Russian ё',()=>{
 assert.equal(normalize('  УЧЁТ   Чата '),'учет чата');
});
test('search matches words across fields and ranks exact labels first',()=>{
 const entries=[{label:'История',keywords:'учёт чата'},{label:'Учёт чата'},{label:'Учёт зрителей'}];
 assert.deepEqual(search(entries,'чата учет'),[entries[0],entries[1]]);
 assert.deepEqual(search(entries,'учет чата'),[entries[1],entries[0]]);
 assert.deepEqual(search(entries,'не найдено'),[]);
 assert.notEqual(search(entries,''),entries);
});
