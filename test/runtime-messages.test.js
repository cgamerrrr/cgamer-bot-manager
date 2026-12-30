'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {classify,summary}=require('../renderer/runtime-messages');
test('Node deprecation warnings and trace hints are distinguished from errors',()=>{
 const warning='(node:30044) [DEP0040] DeprecationWarning: The `punycode` module is deprecated. Please use a userland alternative instead.';
 assert.equal(classify(warning),'warn');
 assert.match(summary(warning),/punycode/);
 assert.equal(classify('(Use `CGamer Bot Manager --trace-deprecation ...` to show where the warning was created)'),'trace');
 assert.equal(classify('Error: connection failed'),'error');
});
