const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'),
  {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
).outputText, file);

const {clearanceReport, interferenceReport} = require('./assemblyReport.ts');
const pair = [{id:'a', name:'Plate'}, {id:'b', name:'Plate'}];
const hits = [{pair, volume:12}];
const stopped = interferenceReport('Assembly', 10, 2, {status:'done', total:5, checked:1}, hits);
assert.equal(stopped.checked, 4); // Three excluded by bounds, one checked with OCCT.
assert.equal(stopped.partial, true);
assert.match(stopped.note, /остановлена/);
assert.match(stopped.note, /Пропущено пар: 2/);
assert.deepEqual(stopped.rows, [{ids:['a','b'], names:['Plate','Plate'], value:12, violation:true}]);
const clear = interferenceReport('Assembly', 10, 0, {status:'done', total:0, checked:0}, []);
assert.equal(clear.partial, false);
assert.equal(clear.checked, clear.total);
assert.deepEqual(clear.rows, []);
const progress = {status:'done', checked:1, total:1};
const options = {mode:'pair', limit:0};
const results = [{names:['A','B'], ids:['a','b'], distance:1.75, violation:false}];
const measurement = clearanceReport('Assembly', 1, options, progress, results);
assert.equal(measurement.partial, false);
assert.equal(measurement.limit, undefined);
assert.equal(measurement.rows[0].value, 1.75);
const excluded = clearanceReport('Assembly', 1, {mode:'all'}, progress, results);
assert.equal(excluded.partial, true);
assert.match(excluded.note, /Пропущено вхождений: 1/);
const failed = clearanceReport('Assembly', 0, {mode:'limit', limit:1.5},
  {status:'error', error:'worker timeout', total:3, checked:1}, []);
assert.equal(failed.partial, true);
assert.equal(failed.limit, 1.5);
assert.match(failed.note, /worker timeout/);
console.log('PASS assembly report snapshots include broad-phase counts, skipped pairs, partial errors and thresholds');
