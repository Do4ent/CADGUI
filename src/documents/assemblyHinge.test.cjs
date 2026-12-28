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
  drivenLocalPose, fixedAssemblyMateFromPoses, hingeAssemblyMateFromPoses, resolveAssemblyPoses, validHingeAxis,
  reverseMateAxis, validateAssemblyMates,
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

// Reversing the axis allows clockwise motion with a positive-only drive.
for (const axis of ['X', 'Y', 'Z', Object.freeze([0, 3, -4])]) {
  const pivot = [2, -3, 7];
  const initial = hingeAssemblyMateFromPoses(free, 'leader', 'follower', 75, axis, pivot, [0, 75]);
  const reversed = hingeAssemblyMateFromPoses(free, 'leader', 'follower', 75, reverseMateAxis(axis), pivot, [0, 75]);
  const stored = JSON.parse(JSON.stringify(reversed));
  assert.deepEqual(stored, {...initial, hingeAxis: reverseMateAxis(axis)});
  const pose = mate => resolveAssemblyPoses(source, [mate]).get('follower');
  const opposite = hingeAssemblyMateFromPoses(free, 'leader', 'follower', -75, axis, pivot);
  samePose(pose(stored), pose(opposite));
  samePose(pose({...stored, hingeAngle: 0}), free.get('follower'));
  samePose(pose({...stored, hingeAxis: reverseMateAxis(stored.hingeAxis)}), pose(initial));
  assert.throws(() => hingeAssemblyMateFromPoses(free, 'leader', 'follower', -75, stored.hingeAxis, pivot, [0, 75]));
}
console.log('PASS reversed hinge preserves positive drive, stops, pivot and zero pose');

const defaultMate = hingeAssemblyMateFromPoses(free, 'leader', 'follower', 90);
assert.equal(defaultMate.hingeAxis, 'Z');
assert.equal(Object.hasOwn(defaultMate, 'hingePivot'), false);
assert.equal(Object.hasOwn(defaultMate, 'angularLimits'), false);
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

const pivot = [1, 2, 3];
const pivotedMate = hingeAssemblyMateFromPoses(free, 'leader', 'follower', 90, 'Z', pivot);
const pivotedSnapshot = structuredClone(pivotedMate);
const [validatedPivotedMate] = validateAssemblyMates([pivotedMate]);
assert.deepEqual(validatedPivotedMate, pivotedSnapshot);
assert.notEqual(validatedPivotedMate.hingePivot, pivotedMate.hingePivot);
pivot[0] = 99;
const pivoted = resolveAssemblyPoses(source, [pivotedMate]).get('follower');
near(pivoted.position, [7, 20, 34]);
near(pivoted.quaternion, resolveAssemblyPoses(source, [defaultMate]).get('follower').quaternion);
const pivotedX = resolveAssemblyPoses(source, [{...pivotedMate, hingeAxis: 'X'}]).get('follower');
near(pivotedX.position, [9, 22, 34]);
const pivotedY = resolveAssemblyPoses(source, [{...pivotedMate, hingeAxis: 'Y', hingeAngle: -90}]).get('follower');
near(pivotedY.position, [7, 20, 34]);
assert.deepEqual(drivenLocalPose({...pivotedMate, hingeAngle: 0}).offset.toArray(), pivotedMate.translation);
const distantPivot = {...pivotedMate, hingeAngle: 0, hingePivot: [1e6, -1e6, 1e6], translation: [1e-12, -1e-12, 1e-12]};
assert.deepEqual(drivenLocalPose(distantPivot).offset.toArray(), distantPivot.translation);
samePose(resolveAssemblyPoses(source, [{...pivotedMate, hingeAngle: 0}]).get('follower'), free.get('follower'));
assert.deepEqual(pivotedMate, pivotedSnapshot);
samePose(resolveAssemblyPoses(source, [{...defaultMate, hingePivot: [0, 0, 0]}]).get('follower'),
  resolveAssemblyPoses(source, [defaultMate]).get('follower'));
assert.deepEqual(validateAssemblyMates([{...defaultMate, hingePivot: [1e6, -1e6, 0]}])[0].hingePivot, [1e6, -1e6, 0]);

const customAxis = [2, 2, 0];
const customMate = hingeAssemblyMateFromPoses(free, 'leader', 'follower', 90, customAxis, [1, 2, 3]);
const customSnapshot = structuredClone(customMate);
const [validatedCustomMate] = validateAssemblyMates([customMate]);
assert.deepEqual(validatedCustomMate, customSnapshot);
assert.notEqual(validatedCustomMate.hingeAxis, customMate.hingeAxis);
customAxis[0] = 99;
const customPose = resolveAssemblyPoses(source, [customMate]).get('follower');
const diagonal = Math.SQRT1_2;
near(customPose.position, [7 + diagonal, 22 + diagonal, 33]);
near(forward(customPose), [-diagonal, -diagonal, 0]);
for (const axis of [[1e6, 1e6, 0], [Number.MIN_VALUE, Number.MIN_VALUE, 0]]) {
  assert.ok(validHingeAxis(axis));
  samePose(resolveAssemblyPoses(source, [{...customMate, hingeAxis: axis}]).get('follower'), customPose);
}
const reversed = resolveAssemblyPoses(source, [{...customMate, hingeAxis: [-2, -2, 0], hingeAngle: -90}]);
samePose(reversed.get('follower'), customPose);
samePose(resolveAssemblyPoses(source, [{...customMate, hingeAngle: 0}]).get('follower'), free.get('follower'));
assert.deepEqual(customMate, customSnapshot);
samePose(resolveAssemblyPoses(source, [{...defaultMate, hingeAxis: [Number.MIN_VALUE, 0, 0]}]).get('follower'),
  resolveAssemblyPoses(source, [{...defaultMate, hingeAxis: 'X'}]).get('follower'));
for (const axis of [
  null, {}, 'Custom', new Float64Array([1, 0, 0]), [1, 0], [1, 0, 0, 0], [, 1, 0], ['1', 0, 0],
  [0, -0, 0], [NaN, 1, 0], [1, Infinity, 0], [0, 0, -1e6 - 1],
]) {
  const malformed = {...defaultMate, hingeAxis: axis};
  assert.equal(validHingeAxis(axis), false);
  assert.throws(() => validateAssemblyMates([malformed]), /шарнирное/);
  assert.throws(() => resolveAssemblyPoses(source, [malformed]), /шарнирное/);
  assert.throws(() => hingeAssemblyMateFromPoses(free, 'leader', 'follower', 0, axis), /шарнирное/);
}
for (const malformedPivot of [
  undefined, null, {}, [0, 0], [0, 0, 0, 0], [, 0, 0], ['0', 0, 0], [NaN, 0, 0], [0, Infinity, 0], [0, 0, -1e6 - 1],
]) {
  const malformed = {...defaultMate, hingePivot: malformedPivot};
  assert.throws(() => validateAssemblyMates([malformed]), /шарнирное/);
  assert.throws(() => resolveAssemblyPoses(source, [malformed]), /шарнирное/);
  if (malformedPivot !== undefined) {
    assert.throws(() => hingeAssemblyMateFromPoses(free, 'leader', 'follower', 0, 'Z', malformedPivot), /шарнирное/);
  }
}
for (const nonHinge of [fixed, {...fixed, angle: 0}, {
  leaderId: fixed.leaderId, followerId: fixed.followerId, quaternion: fixed.quaternion,
  direction: [1, 0, 0], distance: 10,
}]) {
  const malformed = {...nonHinge, hingePivot: [0, 0, 0]};
  assert.throws(() => validateAssemblyMates([malformed]), /сопряжени/);
  assert.throws(() => resolveAssemblyPoses(source, [malformed]), /шарнирное/);
}

const limits = [0, 110];
const limitedHinge = hingeAssemblyMateFromPoses(free, 'leader', 'follower', 90, 'Z', undefined, limits);
const [validatedLimitedHinge] = validateAssemblyMates([limitedHinge]);
assert.deepEqual(validatedLimitedHinge, limitedHinge);
assert.notEqual(validatedLimitedHinge.angularLimits, limitedHinge.angularLimits);
limits[0] = 90;
assert.deepEqual(limitedHinge.angularLimits, [0, 110]);
for (const angle of [0, 90, 110]) {
  const limited = {...limitedHinge, hingeAngle: angle};
  assert.deepEqual(validateAssemblyMates([limited])[0].angularLimits, [0, 110]);
  samePose(resolveAssemblyPoses(source, [limited]).get('follower'),
    resolveAssemblyPoses(source, [{...defaultMate, hingeAngle: angle}]).get('follower'));
}
const lockedHinge = hingeAssemblyMateFromPoses(free, 'leader', 'follower', 90, 'Z', undefined, [90, 90]);
assert.deepEqual(validateAssemblyMates([lockedHinge])[0].angularLimits, [90, 90]);
samePose(resolveAssemblyPoses(source, [lockedHinge]).get('follower'),
  resolveAssemblyPoses(source, [limitedHinge]).get('follower'));
for (const angle of [-0.01, 110.01]) {
  const malformed = {...limitedHinge, hingeAngle: angle};
  assert.throws(() => validateAssemblyMates([malformed]), /шарнирное/);
  assert.throws(() => resolveAssemblyPoses(source, [malformed]), /шарнирное/);
  assert.throws(() => hingeAssemblyMateFromPoses(free, 'leader', 'follower', angle, 'Z', undefined, [0, 110]), /шарнирное/);
}
for (const malformedLimits of [
  undefined, null, {}, new Float64Array([0, 110]), [0], [0, 110, 120], [, 110], ['0', 110],
  [NaN, 110], [0, Infinity], [110, 0], [-181, 110], [0, 181],
]) {
  const malformed = {...limitedHinge, angularLimits: malformedLimits};
  assert.throws(() => validateAssemblyMates([malformed]), /шарнирное/);
  assert.throws(() => resolveAssemblyPoses(source, [malformed]), /шарнирное/);
  if (malformedLimits !== undefined) {
    assert.throws(() => hingeAssemblyMateFromPoses(free, 'leader', 'follower', 90, 'Z', undefined, malformedLimits), /шарнирное/);
  }
}
const coaxial = {...fixed, coaxial: true, coaxialAxis: [0, 0, 1], axialOffset: 0};
const spinningCoaxial = {...coaxial, coaxialPivot: [0, 0, 0], coaxialAngle: 90, angularLimits: [0, 110]};
assert.deepEqual(validateAssemblyMates([spinningCoaxial])[0].angularLimits, [0, 110]);
samePose(resolveAssemblyPoses(source, [spinningCoaxial]).get('follower'),
  resolveAssemblyPoses(source, [limitedHinge]).get('follower'));
for (const malformed of [
  {...fixed, angularLimits: [0, 110]},
  {...fixed, angle: 0, angularLimits: [0, 110]},
  {...fixed, leaderFace: {}, followerFace: {}, angularLimits: [0, 110]},
  {...fixed, direction: [1, 0, 0], distance: 15, angularLimits: [0, 110]},
  {...coaxial, angularLimits: [0, 110]},
  {...limitedHinge, axialLimits: [0, 10]},
  {...limitedHinge, angle: 90},
  {...spinningCoaxial, hingeAngle, hingeAxis},
]) {
  assert.throws(() => validateAssemblyMates([malformed]), /сопряжени/);
  assert.throws(() => resolveAssemblyPoses(source, [malformed]), /сопряжени/);
}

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
const originDriven = resolveAssemblyHierarchy(instances, groups, [descendant, hinge]).world;
near(originDriven.get('follower').position, [30, 50, 30]);
near(originDriven.get('descendant').position, [30, 51, 30]);
const driven = resolveAssemblyHierarchy(instances, groups, [descendant, {...hinge, hingePivot: [2, 3, 0]}]).world;
near(driven.get('follower').position, [29, 55, 30]);
near(driven.get('descendant').position, [29, 56, 30]);

const customDriven = resolveAssemblyHierarchy(instances, groups, [descendant, {
  ...hinge, hingeAxis: [2, -3, 4], hingePivot: [2, 3, 0],
}]).world;
for (const solved of [originDriven, driven, customDriven]) {
  const materialized = detachAssemblyInstance(instances[1], solved);
  const detached = resolveAssemblyHierarchy([instances[0], materialized, instances[2]], groups, [descendant]).world;
  samePose(detached.get('follower'), solved.get('follower'));
  samePose(detached.get('descendant'), solved.get('descendant'));
}
console.log('PASS driven hinges, principal and custom local axes, pivots, signed rotation, angular limits, validation, hierarchy and detach');
