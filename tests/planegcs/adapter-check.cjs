const {strict: assert} = require('node:assert');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
}).outputText, file);
const {toPrimitives} = require('./adapter.ts');
const {cases} = require('./cases.ts');
const signed = cases.find(item => item.name === 'signed').sketch;
const tangent = cases.find(item => item.name === 'tangent').sketch;
const add = constraint => toPrimitives({...signed, constraints: [...signed.constraints, constraint]});
assert.throws(() => add({...signed.constraints[0], id: 'other'}), /Multiple fixed/);
assert.throws(() => add({...signed.constraints[1], id: 'a'}), /Duplicate/);
assert.throws(() => add({...signed.constraints[1], id: 'extra', a: 'missing'}), /Unknown/);
assert.throws(() => add({kind:'equal-length', id:'equal', a:'a', b:'b', c:'a', d:'b'}), /Unsupported/);
assert.throws(() => toPrimitives({...signed, holes:['inner']}), /hole contours/);
assert.throws(() => toPrimitives({...signed, geometry:{kind:'circle', center:'a', rim:'b'}}), /Unsupported/);
assert.throws(() => toPrimitives({...tangent, constraints:tangent.constraints.slice(1)}), /fixed radii/);
console.log('PASS PlaneGCS adapter rejects unsupported or ambiguous mappings');
