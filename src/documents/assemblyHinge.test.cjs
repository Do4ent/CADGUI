const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'),
  {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
).outputText, file);

const {Vector3, Quaternion} = require('three');
const {detachAssemblyInstance, resolveAssemblyHierarchy} = require('./assemblyHierarchy.ts');
const {
  fixedAssemblyMateFromPoses, hingeAssemblyMateFromPoses, resolveAssemblyPoses, validateAssemblyMates,
} = require('./assemblyMates.ts');

const placement = (id, position, rotation = [0, 0, 0]) => ({id, position, rotation});
const near = (actual, expected) => {
  assert.equal(actual.length, expected.length);
  actual.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < 1e-8, `${actual} ≠ ${expected}`));
};
const forward = pose => new Vector3(1, 0, 0).applyQuaternion(new Quaternion(...pose.quaternion)).toArray();
const samePose = (actual, expected) => {
  near(actual.position, expected.position);
  const alignment = new Quaternion(...actual.quaternion).dot(new Quaternion(...expected.quaternion));
  near([Math.abs(alignment)], [1]);
};

const source = [placement('leader', [10, 20, 30], [0, 0, 90]), placement('follower', [7, 22, 34], [0, 90, 0])];
const free = resolveAssemblyPoses(source, []);
const cases = [
  ['X', 90, [14, 22, 33], [-1, 0, 0]],
  ['Y', 90, [7, 24, 28], [0, -1, 0]],
  ['Z', -90, [12, 23, 34], [0, 0, -1]],
  ['X', -180, [13, 22, 26], [0, 0, 1]],
  ['Y', 180, [7, 18, 26], [0, 0, 1]],
];
for (const [axis, angle, position, direction] of cases) {
  const mate = hingeAssemblyMateFromPoses(free, 'leader', 'follower', angle, axis);
  const snapshot = structuredClone(mate);
  const solved = resolveAssemblyPoses(source, [mate]).get('follower');
  near(solved.position, position);
  near(forward(solved), direction);
  samePose(resolveAssemblyPoses(source, [mate]).get('follower'), solved);
  samePose(resolveAssemblyPoses(source, [{...mate, hingeAngle: 0}]).get('follower'), free.get('follower'));
  assert.deepEqual(mate, snapshot);
}

const defaultMate = hingeAssemblyMateFromPoses(free, 'leader', 'follower', 90);
assert.equal(defaultMate.hingeAxis, 'Z');
const [validated] = validateAssemblyMates([defaultMate]);
assert.deepEqual(validated, defaultMate);
assert.notEqual(validated.translation, defaultMate.translation);
assert.notEqual(validated.quaternion, defaultMate.quaternion);
for (const malformed of [
  {...defaultMate, hingeAxis: undefined},
  {...defaultMate, hingeAxis: 'x'},
  {...defaultMate, hingeAngle: NaN},
  {...defaultMate, hingeAngle: 180.01},
  {...defaultMate, hingeAngle: -Infinity},
  {...defaultMate, hingeAngle: '90'},
  {...defaultMate, angle: 90},
]) {
  assert.throws(() => validateAssemblyMates([malformed]), /сопряжени/);
  assert.throws(() => resolveAssemblyPoses(source, [malformed]), /шарнирное/);
}
const {hingeAngle, hingeAxis, ...fixed} = defaultMate;
for (const malformed of [{...fixed, hingeAngle}, {...fixed, hingeAxis}]) {
  assert.throws(() => validateAssemblyMates([malformed]), /сопряжени/);
  assert.throws(() => resolveAssemblyPoses(source, [malformed]), /шарнирное/);
}
assert.throws(() => hingeAssemblyMateFromPoses(free, 'leader', 'follower', -181), /шарнирное/);

const groups = [
  {...placement('leader-frame', [10, 20, 30], [0, 0, 90]), name: 'Leader frame'},
  {...placement('follower-frame', [30, 0, 0], [0, 0, -90]), name: 'Follower frame'},
];
const instances = [
  {...placement('leader', [0, 0, 0]), parentId: 'leader-frame'},
  {...placement('follower', [0, 10, 30]), parentId: 'follower-frame'},
  placement('descendant', [41, 0, 30]),
];
const original = resolveAssemblyHierarchy(instances, groups, []).world;
const hinge = hingeAssemblyMateFromPoses(original, 'leader', 'follower', 90);
const descendant = fixedAssemblyMateFromPoses(original, 'follower', 'descendant');
const driven = resolveAssemblyHierarchy(instances, groups, [descendant, hinge]).world;
near(driven.get('follower').position, [30, 50, 30]);
near(driven.get('descendant').position, [30, 51, 30]);

const materialized = detachAssemblyInstance(instances[1], driven);
const detached = resolveAssemblyHierarchy([instances[0], materialized, instances[2]], groups, [descendant]).world;
samePose(detached.get('follower'), driven.get('follower'));
samePose(detached.get('descendant'), driven.get('descendant'));
console.log('PASS driven hinges, local axes, signed rotation, validation, hierarchy and detach');
