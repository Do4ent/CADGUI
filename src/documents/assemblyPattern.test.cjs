const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'),
  {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
).outputText, file);

const {linearPattern} = require('./assemblyPattern.ts');
const {resolveAssemblyHierarchy} = require('./assemblyHierarchy.ts');
const {fixedAssemblyMateFromPoses} = require('./assemblyMates.ts');

const near = (actual, expected) => actual.forEach((value, index) => {
  assert.ok(Math.abs(value - expected[index]) < 1e-8, `${actual} ≠ ${expected}`);
});
const seed = {id: 'seed', name: 'Bolt', sourceBodyId: 'bolt', position: [1, 2, 3], rotation: [20, 40, -60]};
const params = {sourceId: 'seed', axis: 'X', count: 3, step: -10, prefix: ' Bolt '};
const ids = ['copy2', 'copy3', 'unused'];
const result = linearPattern([seed], [], [], params, ids);
assert.deepEqual(result, [seed,
  {...seed, id: 'copy2', name: 'Bolt 2', position: [-9, 2, 3]},
  {...seed, id: 'copy3', name: 'Bolt 3', position: [-19, 2, 3]},
]);
assert.notStrictEqual(result[0].position, seed.position);
assert.deepEqual(linearPattern([seed], [], [], {...params, count: 2}, ids), result.slice(0, 2));
assert.equal(linearPattern([seed], [], [], {...params, count: 100},
  Array.from({length: 99}, (_, index) => `copy-${index}`)).length, 100);

const groups = [
  {id: 'outer', name: 'Outer', position: [100, 200, 300], rotation: [50, 10, 30]},
  {id: 'inner', name: 'Inner', parentId: 'outer', position: [11, 12, 13], rotation: [20, -35, 40]},
];
const parented = {...seed, parentId: 'inner'};
const leader = {...seed, id: 'leader', name: 'Leader', position: [10, 20, 30]};
const captured = [leader, parented];
const mate = fixedAssemblyMateFromPoses(resolveAssemblyHierarchy(captured, groups, []).world, 'leader', seed.id);
const mates = [mate];
const moved = [{...leader, position: [40, 50, 60], rotation: [0, -89.999, 150]}, parented];
const snapshot = structuredClone({moved, groups, mates, params, ids});
for (const constraints of [[], mates]) {
  for (const [index, axis] of ['X', 'Y', 'Z'].entries()) {
    const before = resolveAssemblyHierarchy(moved, groups, constraints).world.get(seed.id);
    const patterned = linearPattern(moved, groups, constraints, {...params, axis}, ids);
    const {world} = resolveAssemblyHierarchy(patterned, groups, constraints);
    for (const [copyIndex, copy] of patterned.slice(2).entries()) {
      assert.equal(copy.parentId, 'inner');
      assert.equal(copy.sourceBodyId, seed.sourceBodyId);
      const pose = world.get(copy.id);
      near(pose.position, before.position.map((value, coordinate) =>
        coordinate === index ? value + params.step * (copyIndex + 1) : value));
      const dot = pose.quaternion.reduce((sum, value, coordinate) => sum + value * before.quaternion[coordinate], 0);
      assert.ok(Math.abs(Math.abs(dot) - 1) < 1e-10);
    }
  }
}
assert.deepEqual({moved, groups, mates, params, ids}, snapshot);

for (const invalid of [{sourceId: 'missing'}, {axis: 'W'}, {count: 1}, {count: 101}, {count: 2.5},
  {step: 0}, {step: Infinity}, {step: NaN}, {prefix: '  '}, {prefix: 'a'.repeat(199)}, {prefix: 'A\tB'}]) {
  assert.throws(() => linearPattern([seed], [], [], {...params, ...invalid}, ids));
}
assert.throws(() => linearPattern([seed], [], [], {...params, step: Number.MIN_VALUE}, ids), /шаг/);
assert.throws(() => linearPattern([seed], [], [], {...params, prefix: 'a'.repeat(199)}, ids), /200/);
for (const invalidIds of [[], ['seed', 'copy3'], ['copy2', 'copy2'], [' ', 'copy3'], ['outer', 'copy3']]) {
  assert.throws(() => linearPattern([seed], groups, [], params, invalidIds));
}
assert.throws(() => linearPattern([{...seed, name: 'Bolt 3'}], [], [], params, ids), /Bolt 3/);
assert.throws(() => linearPattern([seed], [{...groups[0], name: 'Bolt 2'}], [], params, ids), /Bolt 2/);
assert.throws(() => linearPattern([seed, leader], [], [], {...params, count: 100}, ids), /100/);
assert.throws(() => linearPattern([{...seed, position: [-999_999, 0, 0]}], [], [], params, ids));
const translatedGroup = {id: 'shift', name: 'Shift', position: [-999_999, 0, 0], rotation: [0, 0, 0]};
assert.throws(() => linearPattern([{...seed, parentId: 'shift'}], [translatedGroup], [], params, ids), /1 000 000/);
console.log('PASS linear assembly pattern poses, stable IDs, hierarchy, mates and validation');
