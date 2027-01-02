const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const {BoxGeometry} = require('three');

require.extensions['.tsx'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX},
}).outputText, filename);

const {clearanceWitness} = require('./ClearanceDimension.tsx');

function box(x, y, z) {
  const geometry = new BoxGeometry(x, y, z);
  return {positions: geometry.attributes.position.array, indices: Uint32Array.from(geometry.index.array)};
}

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-8, `expected ${expected}, received ${actual}`);
}

const source = box(4, 2, 2);
const originalIndices = source.indices.slice();
const first = {mesh: source, instance: {position: [100, 25, -30], rotation: [0, 0, 90]}};
const second = {mesh: source, instance: {position: [107, 25, -30], rotation: [0, 0, 0]}};
const witness = clearanceWitness(first, second, 3.75);
assert.equal(witness.points.length, 2);
near(witness.points[0].x, 101);
near(witness.points[1].x, 105);
near(witness.points[0].distanceTo(witness.points[1]), 4);
near(witness.anchor.x, 103);
assert.deepEqual(source.indices, originalIndices);

const touching = {...second, instance: {...second.instance, position: [103, 25, -30]}};
assert.equal(clearanceWitness(first, touching, 0).points.length, 1);

const contained = {...second, mesh: box(1, 1, 1), instance: {...second.instance, position: first.instance.position}};
assert.equal(clearanceWitness(first, contained, 0).points.length, 1);

console.log('PASS clearance witness uses placed inspection geometry and suppresses false spans at zero exact clearance');
