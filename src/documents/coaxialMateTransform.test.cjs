const assert = require('node:assert/strict');
const fs = require('node:fs');
const {test} = require('node:test');
const {Euler, Quaternion, Vector3} = require('three');
const ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'),
  {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
).outputText, file);

const {coaxialMateTransform} = require('./coaxialMateTransform.ts');
const {MAX_AXIAL_OFFSET, MAX_HINGE_PIVOT_COORDINATE, MAX_MATE_ANGLE, resolveAssemblyPoses, validateAssemblyMates} = require('./assemblyMates.ts');

const identity = {position: [0, 0, 0], quaternion: [0, 0, 0, 1]};
const leaderFace = {faceIndex: 1, origin: [4, -2, 5], direction: [0, 0, 1], radius: 5};
const followerFace = {faceIndex: 2, origin: [3, 8, 2], direction: [0, 0, 1], radius: 2};
const rotation = ({quaternion}) => new Quaternion(...quaternion);
const vector = values => new Vector3(...values);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} ≠ ${b}`);

test('moves a parallel centerline radially and preserves an offset midpoint station', () => {
  const result = coaxialMateTransform(identity, {...identity, position: [10, 11, 12]}, leaderFace, followerFace);
  assert.deepEqual(result.translation, [1, -10, 12]);
  assert.deepEqual(result.quaternion, identity.quaternion);
});

test('accepts opposite axis directions without turning an aligned follower', () => {
  const reversed = {...followerFace, direction: [0, 0, -1]};
  const result = coaxialMateTransform(identity, {...identity, position: [10, 11, 12]}, leaderFace, reversed);
  assert.deepEqual(result.translation, [1, -10, 12]);
  assert.deepEqual(result.quaternion, identity.quaternion);
});

test('uses the shortest rotation and projects the original midpoint in world space', () => {
  const leader = {position: [6, 5, -12], quaternion: new Quaternion().setFromEuler(new Euler(0.6, -1.3, 0.4)).toArray()};
  const oblique = {...followerFace, direction: vector([3, -1, 2]).normalize().toArray()};
  const axis = vector(leaderFace.direction).applyQuaternion(rotation(leader));
  const base = vector(leaderFace.origin).applyQuaternion(rotation(leader)).add(vector(leader.position));

  for (let i = 0; i < 128; i++) {
    const initial = new Quaternion().setFromEuler(new Euler(i * 0.12, i * -0.035, i * 0.052));
    const follower = {position: [-14, 8, 29], quaternion: initial.toArray()};
    const result = coaxialMateTransform(leader, follower, leaderFace, oblique);
    const solved = rotation(leader).multiply(rotation(result));
    const initialAxis = vector(oblique.direction).applyQuaternion(initial);
    const targetAxis = initialAxis.dot(axis) < 0 ? axis.clone().negate() : axis;
    near(vector(oblique.direction).applyQuaternion(solved).distanceTo(targetAxis), 0);
    near(solved.angleTo(initial), initialAxis.angleTo(targetAxis));

    const before = vector(oblique.origin).applyQuaternion(initial).add(vector(follower.position));
    const after = vector(oblique.origin).applyQuaternion(rotation(result)).add(vector(result.translation))
      .applyQuaternion(rotation(leader)).add(vector(leader.position));
    const expected = base.clone().addScaledVector(axis, before.sub(base).dot(axis));
    near(after.distanceTo(expected), 0);
  }
});

test('rejects unusable cylinder geometry and malformed occurrence poses', () => {
  for (const invalid of [{direction: [0, 0, 0]}, {origin: [3, NaN, 2]}, {radius: 0}]) {
    assert.throws(() => coaxialMateTransform(identity, identity, leaderFace, {...followerFace, ...invalid}),
      /цилиндрической грани/);
  }
  assert.throws(() => coaxialMateTransform({...identity, quaternion: [0, 0, 0, 0]}, identity, leaderFace, followerFace),
    /положение вхождения/);
});

const placements = [
  {id: 'leader', position: [1, 2, 3], rotation: [0, 90, 0]},
  {id: 'follower', position: [30, 40, 50], rotation: [15, 25, 35]},
];
const lockedMate = {
  leaderId: 'leader', followerId: 'follower', coaxial: true,
  translation: [1, -10, 12], quaternion: [0, 0, 0, 1],
};

test('applies signed travel along the rotated leader axis from the unchanged coaxial zero pose', () => {
  const locked = resolveAssemblyPoses(placements, [lockedMate]).get('follower');
  const coaxialAxis = [0, 0, -1];
  near(vector(locked.position).distanceTo(vector([13, -8, 2])), 0);
  for (const axialOffset of [7, -13, 0, 7, MAX_AXIAL_OFFSET, -MAX_AXIAL_OFFSET]) {
    const mate = {...lockedMate, coaxialAxis, axialOffset};
    const solved = resolveAssemblyPoses(placements, [mate]).get('follower');
    near(vector(solved.position).distanceTo(vector([13 - axialOffset, -8, 2])), 0);
    assert.deepEqual(solved.quaternion, locked.quaternion);
    assert.deepEqual(mate.translation, [1, -10, 12]);
    assert.deepEqual(mate.coaxialAxis, [0, 0, -1]);
  }
});

test('round-trips legacy and driven coaxial mates with a detached axis array', () => {
  const drivenMate = {...lockedMate, coaxialAxis: [0, 0, -1], axialOffset: -9};
  const records = [lockedMate, drivenMate];
  assert.deepEqual(validateAssemblyMates(JSON.parse(JSON.stringify(records))), records);
  const validated = validateAssemblyMates(records);
  assert.notStrictEqual(validated[1].coaxialAxis, drivenMate.coaxialAxis);
  drivenMate.coaxialAxis[2] = 1;
  assert.deepEqual(validated[1].coaxialAxis, [0, 0, -1]);
});

test('accepts inclusive travel limits and keeps the driven pose and stored limits detached', () => {
  const driven = {
    ...lockedMate, coaxialAxis: [0, 0, -1], axialOffset: 7, coaxialPivot: [4, -2, 5], coaxialAngle: -20,
  };
  const solved = resolveAssemblyPoses(placements, [driven]).get('follower');
  for (const axialLimits of [[-MAX_AXIAL_OFFSET, MAX_AXIAL_OFFSET], [-5, 7], [7, 11], [7, 7]]) {
    const mate = {...driven, axialLimits};
    assert.deepEqual(resolveAssemblyPoses(placements, [mate]).get('follower'), solved);
    assert.deepEqual(validateAssemblyMates(JSON.parse(JSON.stringify([mate]))), [mate]);
    const [validated] = validateAssemblyMates([mate]);
    assert.notStrictEqual(validated.axialLimits, axialLimits);
    const expected = [...axialLimits];
    axialLimits[0] = 999;
    assert.deepEqual(validated.axialLimits, expected);
  }
});

test('rejects invalid limits and limits without a coaxial axial drive', () => {
  const driven = {...lockedMate, coaxialAxis: [0, 0, 1], axialOffset: 3};
  const {coaxial, ...fixedOnly} = lockedMate;
  const invalidRecords = [
    {...fixedOnly, axialLimits: [0, 3]},
    {...lockedMate, axialLimits: [0, 3]},
    {...lockedMate, coaxialAxis: [0, 0, 1], axialLimits: [0, 3]},
    {...lockedMate, axialOffset: 3, axialLimits: [0, 3]},
    ...[
      undefined, null, {0: 0, 1: 3}, [], [0], [0, 3, 4], [, 3], [0, ,],
      ['0', 3], [0, '3'], [NaN, 3], [0, Infinity], [-Infinity, 3],
      [-MAX_AXIAL_OFFSET - 1, 3], [0, MAX_AXIAL_OFFSET + 1],
      [5, 0], [4, 8], [-2, 2],
    ].map(axialLimits => ({...driven, axialLimits})),
  ];
  for (const mate of invalidRecords) {
    assert.throws(() => validateAssemblyMates([mate]), /Некорректное сопряжение/);
    assert.throws(() => resolveAssemblyPoses(placements, [mate]), /Некорректное сопряжение соосности/);
  }
});

test('rejects malformed or mixed coaxial drive records in storage and the runtime solver', () => {
  const driven = {...lockedMate, coaxialAxis: [0, 0, 1], axialOffset: 3};
  const {coaxial, ...fixedOnly} = lockedMate;
  const invalidRecords = [
    {...lockedMate, axialOffset: 3},
    {...lockedMate, coaxialAxis: [0, 0, 1]},
    {...fixedOnly, coaxialAxis: [0, 0, 1], axialOffset: 3},
    {...driven, coaxial: false},
    {...driven, angle: 0},
    {...driven, direction: [0, 0, 1]},
    {...driven, hingeAxis: 'X'},
    ...[undefined, null, NaN, Infinity, '3', MAX_AXIAL_OFFSET + 1, -MAX_AXIAL_OFFSET - 1]
      .map(axialOffset => ({...driven, axialOffset})),
    ...[undefined, null, [0, 0, 0], [0, 0, 2], [0, 0, '1'], [0, 0, NaN], [0, 0, 1, 0], [, 0, 1]]
      .map(coaxialAxis => ({...driven, coaxialAxis})),
  ];
  for (const mate of invalidRecords) {
    assert.throws(() => validateAssemblyMates([mate]), /Некорректное сопряжение/);
    assert.throws(() => resolveAssemblyPoses(placements, [mate]), /Некорректное сопряжение соосности/);
  }
});

test('orbits the original cylinder line and applies signed travel in the rotated leader frame', () => {
  const coaxialPivot = [...leaderFace.origin];
  const coaxialAxis = [0, 0, -1];
  const zeroRotation = new Quaternion().setFromAxisAngle(vector([1, 0, 0]), Math.PI / 2);
  const localMidpoint = vector(followerFace.origin).applyQuaternion(zeroRotation.clone().invert());
  const cases = [
    {coaxialAngle: 90, axialOffset: 7, position: [6, 3, 7], direction: [0, 0, 1]},
    {coaxialAngle: -90, axialOffset: 7, position: [6, -3, -9], direction: [0, 0, -1]},
    {coaxialAngle: 0, axialOffset: 0, position: [13, -8, 2], direction: [0, -1, 0]},
    {coaxialAngle: 180, axialOffset: -2, position: [15, 8, -4], direction: [0, 1, 0]},
    {coaxialAngle: -180, axialOffset: -2, position: [15, 8, -4], direction: [0, 1, 0]},
  ];
  for (const {coaxialAngle, axialOffset, position, direction} of cases) {
    const mate = {...lockedMate, coaxialAxis, axialOffset, coaxialPivot, coaxialAngle, quaternion: zeroRotation.toArray()};
    const solved = resolveAssemblyPoses(placements, [mate]).get('follower');
    near(vector(solved.position).distanceTo(vector(position)), 0);
    near(vector([0, 0, 1]).applyQuaternion(rotation(solved)).distanceTo(vector(direction)), 0);
    const midpoint = localMidpoint.clone().applyQuaternion(rotation(solved)).add(vector(solved.position));
    near(midpoint.distanceTo(vector([15 - axialOffset, 0, -1])), 0);
    assert.deepEqual(mate.translation, [1, -10, 12]);
    assert.deepEqual(mate.coaxialPivot, leaderFace.origin);
    assert.deepEqual(mate.quaternion, zeroRotation.toArray());
  }
});

test('round-trips both drives and detaches the stored cylinder pivot', () => {
  const spin = {...lockedMate, coaxialAxis: [0, 0, 1], axialOffset: -9, coaxialPivot: [4, -2, 5], coaxialAngle: -20};
  assert.deepEqual(validateAssemblyMates(JSON.parse(JSON.stringify([spin]))), [spin]);
  const [validated] = validateAssemblyMates([spin]);
  assert.notStrictEqual(validated.coaxialPivot, spin.coaxialPivot);
  spin.coaxialPivot[0] = 0;
  assert.deepEqual(validated.coaxialPivot, [4, -2, 5]);
});

test('rejects malformed or mixed coaxial spin records in storage and the runtime solver', () => {
  const driven = {...lockedMate, coaxialAxis: [0, 0, 1], axialOffset: 3};
  const spin = {...driven, coaxialPivot: [0, 0, 1], coaxialAngle: -15};
  const {coaxial, ...fixedOnly} = lockedMate;
  const invalidRecords = [
    {...driven, coaxialAngle: 0},
    {...driven, coaxialPivot: [0, 0, 1]},
    {...lockedMate, coaxialPivot: [0, 0, 1], coaxialAngle: 0},
    {...fixedOnly, coaxialPivot: [0, 0, 1], coaxialAngle: 0},
    {...spin, hingeAngle: 0, hingeAxis: 'Z'},
    ...[undefined, null, NaN, Infinity, '0', MAX_MATE_ANGLE + 1, -MAX_MATE_ANGLE - 1]
      .map(coaxialAngle => ({...spin, coaxialAngle})),
    ...[undefined, null, [0, 1], [0, 0, Infinity], [0, 0, '1'], [0, 0, 1, 0], [, 0, 1],
      [MAX_HINGE_PIVOT_COORDINATE + 1, 0, 0]]
      .map(coaxialPivot => ({...spin, coaxialPivot})),
  ];
  for (const mate of invalidRecords) {
    assert.throws(() => validateAssemblyMates([mate]), /Некорректное сопряжение/);
    assert.throws(() => resolveAssemblyPoses(placements, [mate]), /Некорректное сопряжение соосности/);
  }
});

test('accepts inclusive angular limits and preserves the coaxial pose and detached limits', () => {
  const spin = {
    ...lockedMate, coaxialAxis: [0, 0, -1], axialOffset: 3, axialLimits: [-3, 3],
    coaxialPivot: [4, -2, 5],
  };
  for (const [coaxialAngle, min, max] of [
    [-180, -180, 180], [180, -180, 180], [-15, -15, 30], [-15, -30, -15], [0, 0, 0],
  ]) {
    const driven = {...spin, coaxialAngle};
    const angularLimits = [min, max];
    const mate = {...driven, angularLimits};
    assert.deepEqual(resolveAssemblyPoses(placements, [mate]), resolveAssemblyPoses(placements, [driven]));
    assert.deepEqual(validateAssemblyMates(JSON.parse(JSON.stringify([mate]))), [mate]);
    const [validated] = validateAssemblyMates([mate]);
    angularLimits[0] = max + 1;
    assert.deepEqual(validated.angularLimits, [min, max]);
  }
});

test('rejects invalid angular limits and limits without a coaxial spin drive', () => {
  const driven = {...lockedMate, coaxialAxis: [0, 0, 1], axialOffset: 3};
  const coaxialPivot = [4, -2, 5];
  const coaxialAngle = -15;
  const angularLimits = [-15, 0];
  const spin = {...driven, coaxialPivot, coaxialAngle};
  const {coaxial, ...fixedOnly} = lockedMate;
  const invalidRecords = [
    {...fixedOnly, angularLimits},
    {...lockedMate, angularLimits},
    {...driven, angularLimits},
    {...driven, coaxialPivot, angularLimits},
    {...driven, coaxialAngle, angularLimits},
    ...[
      undefined, null, {0: -15, 1: 0}, [], [-15], [-15, 0, 25], [, 0], [-15, ,],
      ['-15', 0], [-15, '0'], [NaN, 0], [-15, Infinity], [-Infinity, 0],
      [-MAX_MATE_ANGLE - 1, 0], [-15, MAX_MATE_ANGLE + 1],
      [0, -30], [-10, 0], [-30, -20],
    ].map(angularLimits => ({...spin, angularLimits})),
  ];
  for (const mate of invalidRecords) {
    assert.throws(() => validateAssemblyMates([mate]), /Некорректное сопряжение/);
    assert.throws(() => resolveAssemblyPoses(placements, [mate]), /Некорректное сопряжение соосности/);
  }
});
