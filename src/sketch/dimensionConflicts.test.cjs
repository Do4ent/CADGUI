const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => module._compile(
  ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
  }).outputText,
  filename,
);
const {dimensionConflicts} = require('./dimensionConflicts');
const angle = {id:'one', kind:'angle', a:'a', b:'b', c:'c', d:'d', value:60};
const pair = patch => dimensionConflicts([angle, {...angle, id:'two', ...patch}]);
assert.deepEqual(pair({value:90}), ['one','two']);
assert.deepEqual(pair({a:'c', b:'d', c:'a', d:'b', value:-60}), []);
assert.deepEqual(pair({a:'c', b:'d', c:'a', d:'b'}), ['one','two']);
assert.deepEqual(pair({a:'b', b:'a', value:-120}), []);
assert.deepEqual(pair({c:'d', d:'c', value:-120}), []);
assert.deepEqual(pair({a:'b', b:'a', c:'d', d:'c'}), []);
assert.deepEqual(pair({d:'other',value:90}), []);
assert.deepEqual(dimensionConflicts([{...angle,value:180},{...angle,id:'two',value:-180}]), []);
const length = {id:'len', kind:'distance', a:'a', b:'b', value:4};
const back = {...length, id:'back', a:'b', b:'a'};
assert.deepEqual(dimensionConflicts([length,angle,{...back,value:5}]), ['len','back']);
assert.deepEqual(dimensionConflicts([length,{...back,value:4+1e-8}]), []);
assert.deepEqual(dimensionConflicts([length,back,{...length,id:'third',value:6}]), ['len','back','third']);
console.log('PASS direct dimension conflicts respect line orientation, angle wrap and solver tolerance');
