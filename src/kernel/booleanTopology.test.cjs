const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');
const api = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(__dirname + '/booleanTopology.ts', 'utf8'), {
  compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
}).outputText, {exports: api});

// A missing record is not proof of deletion. OCCT edge records are best effort.
const kernel = {
  subShapeCount: shape => shape === 'result' ? 2 : 1,
  subShapesIndexed: () => [-1],
  ancestorsIndexed: () => ({offsets: [0, 0], values: new Int32Array()}),
};
const inspect = changes => api.booleanTopology(kernel, ['a', 'b'], {
  result: 'result', modifiedIndexed: [], deletedIndexed: [],
  edgeModifiedIndexed: [], edgeDeletedIndexed: [], ...changes,
}).entries;
assert.ok(inspect({}).every(row => row.status === 'unknown' && !row.targets.length));
const [face, other] = inspect({modifiedIndexed: [0, 0, 3, 4, 1, 4, 1, 4, 0, 1, 0, 1, 4, 0]});
assert.equal(face.status, 'split');
assert.deepEqual([...face.targets], [0, 1]);
assert.equal(other.status, 'merged');
assert.equal(inspect({edgeDeletedIndexed: [0, 0]})[2].status, 'deleted');
assert.equal(inspect({modifiedIndexed: [0, 0, 1, 6, 0]})[0].status, 'unknown');
for (const malformed of [
  {deletedIndexed: [1]}, {edgeDeletedIndexed: [2, 0]},
  {modifiedIndexed: [0, 0, 2, 4, 1]}, {edgeModifiedIndexed: [1, 0, 1, 6, 2]},
  {modifiedIndexed: [1, 0, 1, 4, 0], deletedIndexed: [1, 0]},
]) assert.throws(() => inspect(malformed), /некорректные связи/);
console.log('PASS indexed Boolean history ambiguity, missing records and malformed references');
