const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

for (const extension of ['.ts', '.tsx']) {
  require.extensions[extension] = (module, filename) => module._compile(ts.transpileModule(
    fs.readFileSync(filename, 'utf8'),
    {compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    }},
  ).outputText, filename);
}
require.extensions['.css'] = () => {};

const {fixedMateCandidates} = require('./AssemblyFixedMateDialog.tsx');
const occurrence = (id, sourceBodyId = 'body') => ({id, sourceBodyId});
const mate = (leader, follower) => ({leaderId: leader.id, followerId: follower.id});
const sources = new Set(['body']);

const root = occurrence('root');
const middle = occurrence('middle', 'suppressed');
const follower = occurrence('follower');
const other = occurrence('other');
const third = occurrence('third');
const chain = [mate(root, middle), mate(middle, follower)];

const candidates = fixedMateCandidates([follower, other, middle, root, third], sources, chain);
assert.equal(candidates.size, 4);
assert.deepEqual([...candidates.keys()], [follower, other, root, third]);
assert.deepEqual(candidates.get(follower), [other, third]);
assert.deepEqual(candidates.get(other), [root, third]);
assert.equal(candidates.get(middle), undefined);
assert.equal(candidates.get({...root}), undefined);

assert.equal(fixedMateCandidates([follower, middle, root], sources, chain).size, 0);
const unavailableRoot = occurrence('root', 'suppressed');
const oneRoot = fixedMateCandidates([follower, middle, unavailableRoot, other], sources, chain);
assert.deepEqual([...oneRoot.keys()], [follower]);
assert.deepEqual(oneRoot.get(follower), [other]);

// Counting ID reads makes eager pair materialization observable without a timing threshold.
let reads = 0;
const large = Array.from({length: 1000}, (_, index) => ({
  get id() { reads++; return String(index); },
  sourceBodyId: 'body',
}));
const largeCandidates = fixedMateCandidates(large, sources, []);
assert.equal(largeCandidates.size, large.length);
assert.ok(reads < large.length * 10, `Eager candidate preparation read ${reads} IDs`);
assert.deepEqual(largeCandidates.get(large[0]), large.slice(1));

console.log('PASS: lazy assembly mate candidates');
