const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'),
  {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
).outputText, file);

const {assessPatternOverlap, linearPattern} = require('./assemblyPattern.ts');
const {MAX_ASSEMBLY_INSTANCES} = require('./assemblyInstances.ts');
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
const nearlyFullAssembly = [seed, ...Array.from({length: MAX_ASSEMBLY_INSTANCES - 2}, (_, index) => ({
  ...seed, id: `existing-${index}`, name: `Existing ${index}`,
}))];
assert.equal(linearPattern(nearlyFullAssembly, [], [], {...params, count: 2}, ids).length, MAX_ASSEMBLY_INSTANCES);
assert.throws(() => linearPattern(nearlyFullAssembly, [], [], params, ids), /до 1000 вхождений/);
assert.throws(() => linearPattern([{...seed, position: [-999_999, 0, 0]}], [], [], params, ids));
const translatedGroup = {id: 'shift', name: 'Shift', position: [-999_999, 0, 0], rotation: [0, 0, 0]};
assert.throws(() => linearPattern([{...seed, parentId: 'shift'}], [translatedGroup], [], params, ids), /1 000 000/);
console.log('PASS linear assembly pattern poses, stable IDs, hierarchy, mates and validation');


const straight = {...seed, position: [0, 0, 0], rotation: [0, 0, 0]};
const bounds = new Map([['bolt', [[0, 0, 0], [4, 2, 1]]]]);
const analyze = (instances, existingCount, groupList = [], mateList = [], boxes = bounds) =>
  assessPatternOverlap(instances, existingCount,
    resolveAssemblyHierarchy(instances, groupList, mateList).world, boxes);
const patternX = (instance, step, others = [], groupList = []) =>
  linearPattern([instance, ...others], groupList, [], {...params, step}, ids);

for (const step of [4, 5, 4 - 1e-8]) {
  assert.deepEqual(analyze(patternX(straight, step), 1), {overlappingPairs: 0, uncheckedPairs: 0});
}
for (const position of [[0, 2, 0], [0, 2, 1], [4, 2, 1]]) {
  assert.deepEqual(analyze([straight, {...straight, id: 'touching', position}], 1),
    {overlappingPairs: 0, uncheckedPairs: 0});
}
assert.deepEqual(analyze(patternX(straight, -1), 1),
  {overlappingPairs: 3, uncheckedPairs: 0, example: ['Bolt 2', 'Bolt']});

const existing = {...straight, id: 'other', name: 'Other'};
assert.deepEqual(analyze(patternX(straight, 5, [existing]), 2),
  {overlappingPairs: 0, uncheckedPairs: 0});
assert.deepEqual(analyze(patternX(straight, 3, [{...existing, sourceBodyId: 'unavailable'}]), 2),
  {overlappingPairs: 2, uncheckedPairs: 2, example: ['Bolt 2', 'Bolt']});
assert.deepEqual(analyze(patternX(straight, 3), 1, [], [], new Map()),
  {overlappingPairs: 0, uncheckedPairs: 3});

const rotatedGroup = {id: 'turn', name: 'Turn', position: [9, 15, 23], rotation: [0, 0, 90]};
const rotatedSeed = {...straight, parentId: rotatedGroup.id};
assert.deepEqual(analyze(patternX(rotatedSeed, 3, [], [rotatedGroup]), 1, [rotatedGroup]),
  {overlappingPairs: 0, uncheckedPairs: 0});
assert.equal(analyze(patternX(rotatedSeed, 1, [], [rotatedGroup]), 1, [rotatedGroup]).overlappingPairs, 2);

const diagonalSeed = {...straight, rotation: [0, 0, 45]};
assert.equal(analyze(patternX(diagonalSeed, 3), 1).overlappingPairs, 2);
const invalidBounds = new Map([['bolt', [[0, 0, 0], [Infinity, 2, 1]]]]);
assert.deepEqual(analyze(patternX(straight, 1), 1, [], [], invalidBounds),
  {overlappingPairs: 0, uncheckedPairs: 3});

// Move a mated obstacle into a copy's box despite its disjoint stored position.
const obstacle = {...existing, position: [5, 0, 0]};
const drivingMate = fixedAssemblyMateFromPoses(
  resolveAssemblyHierarchy([straight, obstacle], [], []).world, straight.id, obstacle.id);
const patternWithObstacle = patternX(straight, 5, [{...obstacle, position: [100, 0, 0]}]);
assert.deepEqual(analyze(patternWithObstacle, 2, [], [drivingMate]),
  {overlappingPairs: 1, uncheckedPairs: 0, example: ['Bolt 2', 'Other']});
console.log('PASS pattern bounding-box overlap, contact tolerance, solved placement and coverage');

const {checkPatternPairs} = require('./patternInterference.ts');
async function exactChecks() {
  const pattern = patternX(straight, -1);
  const {world} = resolveAssemblyHierarchy(pattern, [], []);
  const pairs = [];
  const summary = assessPatternOverlap(pattern, 1, world, bounds, (a,b) => pairs.push([a,b]));
  assert.equal(pairs.length, summary.overlappingPairs);
  assert.deepEqual(pairs.map(pair => pair.map(item => item.id)), [
    ['copy2','seed'], ['copy3','seed'], ['copy3','copy2'],
  ]);
  const bodies = new Map([['bolt',{brep:'snapshot'}]]);
  const states = [];
  let resets = 0;
  let calls = 0;
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const run = (measure, sources = bodies) => {
    states.length = 0;
    calls = resets = 0;
    return checkPatternPairs(pairs, world, sources, {
      interferenceVolume(a,b) { calls++; return measure(a,b); },
      reset() { resets++; },
    }, state => states.push(state));
  };
  run(async (a,b) => {
    const [copy, other] = pairs[calls - 1];
    assert.deepEqual(a,{brep:'snapshot', ...world.get(copy.id)});
    assert.deepEqual(b,{brep:'snapshot', ...world.get(other.id)});
    return [0, 7.5, 5][calls - 1];
  });
  await flush();
  assert.equal(resets,1);
  assert.deepEqual(states.at(-1), {
    status:'done',checked:3,total:3,hits:2,example:{names:['Bolt 3','Bolt'],volume:7.5},
  });
  assert.equal(states[0].checked,0);
  assert.equal(states[1].hits,0);

  // The worker can still reply after a user stop or a new document.
  for (const showPartial of [true,false]) {
    let finish;
    const stop = run(() => new Promise(resolve => {finish=resolve;}));
    stop(showPartial);
    stop(showPartial);
    finish(99);
    await flush();
    assert.equal(resets,1);
    assert.equal(calls,1);
    assert.equal(states.length,showPartial?2:1);
    assert.equal(states.at(-1).hits,0);
    if (showPartial) assert.equal(states.at(-1).status,'done');
  }
  const surface = {...straight,sourceBodyId:'sheet'};
  const mixed = new Map([...bodies, ['sheet',{brep:'surface',surface:'snapshot'}]]);
  states.length = 0;
  checkPatternPairs([[pattern[1], surface],pairs[0]], world, mixed, {
    interferenceVolume:async () => 4, reset() {},
  }, state => states.push(state));
  await flush();
  assert.equal(states.at(-1).status,'error');
  assert.equal(states.at(-1).checked,1);
  assert.equal(states.at(-1).hits,1);
  assert.match(states.at(-1).error,/Пропущено/);

  run(async () => calls === 1 ? 2 : NaN);
  await flush();
  assert.equal(states.at(-1).status,'error');
  assert.equal(states.at(-1).hits,1);
  assert.equal(states.at(-1).checked,1);
  assert.equal(calls,2);
  assert.equal(resets,1);
  for (const sources of [new Map(), new Map([['bolt',{brep:'face',surface:'snapshot'}]])]) {
    run(async () => 0, sources);
    await flush();
    assert.equal(calls,0);
    assert.equal(states.at(-1).status,'error');
    assert.equal(resets,1);
  }
  console.log('PASS pattern exact pairs, partial errors, missing bodies, stop and late replies');
}
exactChecks().catch(error => { console.error(error); process.exitCode = 1; });
