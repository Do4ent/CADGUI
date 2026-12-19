const {strict: assert} = require('node:assert');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
}).outputText, file);
const {toPrimitives} = require('./adapter.ts');
const {cases} = require('./cases.ts');
const signed = cases.find(item => item.name === 'signed').sketch;
const angle = cases.find(item => item.name === 'angle-positive').sketch;
const tangent = cases.find(item => item.name === 'tangent').sketch;
const add = constraint => toPrimitives({...signed, constraints: [...signed.constraints, constraint]});
assert.throws(() => add({...signed.constraints[0], id: 'other'}), /Multiple fixed/);
assert.throws(() => add({...signed.constraints[1], id: 'a'}), /Duplicate/);
assert.throws(() => add({...signed.constraints[1], id: 'extra', a: 'missing'}), /Unknown/);
assert.throws(() => add({id: 'extra', kind: 'unknown', a: 'a', b: 'b'}), /Unsupported/);
assert.throws(() => toPrimitives({...signed, holes:['inner']}), /hole contours/);
assert.throws(() => toPrimitives({...signed, geometry:{kind:'circle', center:'a', rim:'b'}}), /Unsupported/);

function assertEqualLength(primitives, id, first, second) {
  const indexed = new Map(primitives.map(primitive => [primitive.id, primitive]));
  assert.equal(indexed.size, primitives.length);
  const constraint = indexed.get(id);
  assert.equal(constraint.type, 'equal_length');
  for (const [lineId, endpoints] of [[constraint.l1_id, first], [constraint.l2_id, second]]) {
    const line = indexed.get(lineId);
    assert.equal(line.type, 'line');
    assert.deepEqual([line.p1_id, line.p2_id], endpoints);
  }
}

const equal = {kind: 'equal-length', id: 'equal', a: 'a', b: 'b', c: 'a', d: 'd'};
assert.throws(() => add({...equal, d: 'missing'}), /Unknown/);
assert.throws(() => add({...equal, d: 'b'}), /Invalid PlaneGCS equal-length line references/);
assert.throws(() => add({...equal, c: 'b', d: 'a'}), /Invalid PlaneGCS equal-length line references/);
assert.throws(() => add({...equal, c: 'b', d: 'b'}), /Invalid PlaneGCS equal-length line references/);
assertEqualLength(toPrimitives({
  ...angle,
  points: [...angle.points, {id: 'equal:line-1', x: 1, y: 1}],
  constraints: [...angle.constraints, equal, {id: 'equal:line-2', kind: 'horizontal', a: 'a', b: 'd'}],
}), 'equal', ['a', 'b'], ['a', 'd']);

const fixed = toPrimitives(tangent);
assert.ok(fixed.some(primitive => primitive.type === 'perpendicular_pppp'));
assert.ok(!fixed.some(primitive => primitive.type === 'equal_length' || primitive.type === 'line'));
const movable = {
  ...tangent,
  points: tangent.points.map(point => point.id === 'point' ? {...point, x: 6} : point),
  constraints: tangent.constraints.filter(constraint => constraint.id !== 'anchor-point'),
};
assertEqualLength(toPrimitives(movable), 'arc-radius:arc', ['center', 'start'], ['center', 'point']);
assertEqualLength(toPrimitives({
  ...movable,
  constraints: [...movable.constraints, {id: 'arc-radius:arc', kind: 'vertical', a: 'point', b: 'other'}],
}), 'arc-radius:arc:1', ['center', 'start'], ['center', 'point']);
assert.throws(() => toPrimitives({
  ...tangent,
  constraints: tangent.constraints.map(constraint =>
    constraint.id === 'anchor-point' ? {...constraint, x: 6} : constraint),
}), /equal fixed radii/);
assert.throws(() => toPrimitives({
  ...movable,
  points: movable.points.map(point => point.id === 'point' ? {...point, x: 0} : point),
}), /valid radii/);

console.log('PASS PlaneGCS adapter validates inputs and maps equal lengths and movable arc radii');
