const assert = require('node:assert/strict');
const fs = require('node:fs');
const {test} = require('node:test');
const ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'),
  {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
).outputText, file);

const {
  drivenLocalPose, fixedAssemblyMateFromPoses, resolveAssemblyPoses,
  reverseSliderAxis, sliderAssemblyMateFromPoses, validateAssemblyMates,
} = require('./assemblyMates.ts');

const placements = [
  {id: 'leader', position: [10, 20, 30], rotation: [0, 0, 90]},
  {id: 'follower', position: [7, 22, 34], rotation: [30, -20, 15]},
  {id: 'child', position: [8, 23, 36], rotation: [-17, 36, 43]},
];
const original = resolveAssemblyPoses(placements, []);
const slider = (offset, axis, limits) => sliderAssemblyMateFromPoses(
  original, 'leader', 'follower', offset, axis, limits,
);
const near = (actual, expected) => {
  assert.equal(actual.length, expected.length);
  actual.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < 1e-8, `${actual} ≠ ${expected}`));
};

test('slider travel uses the leader frame and propagates through attached occurrences', () => {
  const child = fixedAssemblyMateFromPoses(original, 'follower', 'child');
  const cases = [
    [undefined, -4, [7, 18, 34]],
    ['Y', 5, [2, 22, 34]],
    ['Z', 0, [7, 22, 34]],
    [[3, 4, 0], -5, [11, 19, 34]],
    [[0, -Number.MIN_VALUE, 0], 2, [9, 22, 34]],
  ];
  assert.equal(slider(0).sliderAxis, 'X');
  for (const [axis, offset, expected] of cases) {
    const mate = slider(offset, axis);
    const snapshot = structuredClone(mate);
    const solved = resolveAssemblyPoses(placements, [child, mate]);
    near(solved.get('follower').position, expected);
    near(solved.get('follower').quaternion, original.get('follower').quaternion);
    near(solved.get('child').position, expected.map((coordinate, index) =>
      coordinate + placements[2].position[index] - placements[1].position[index]));
    const zero = drivenLocalPose({...mate, sliderOffset: 0});
    assert.deepEqual(zero.offset.toArray(), mate.translation);
    assert.deepEqual(zero.relative.toArray(), mate.quaternion);
    assert.deepEqual(mate, snapshot);
  }
});

test('slider capture and native validation copy axis, limits and pose data', () => {
  const axis = [0, -3, 4];
  const limits = [-2, -2];
  const mate = slider(-2, axis, limits);
  const snapshot = structuredClone(mate);
  axis[0] = 10;
  limits[0] = -3;
  assert.deepEqual(mate, snapshot);
  const [validated] = validateAssemblyMates([mate]);
  assert.deepEqual(validated, snapshot);
  for (const key of ['sliderAxis', 'axialLimits', 'translation', 'quaternion']) {
    assert.notEqual(validated[key], mate[key]);
  }
  assert.doesNotThrow(() => resolveAssemblyPoses(placements, [validated]));
  assert.doesNotThrow(() => slider(1e6, 'X', [-1e6, 1e6]));
  assert.throws(() => slider(0, 'X', [1, 2]), /поступательное/);
});

test('runtime and native validation reject malformed and mixed slider fields', () => {
  const mate = slider(-2, 'Z', [-2, 4]);
  const {sliderAxis, sliderOffset, axialLimits, ...fixed} = mate;
  const {translation, ...distanceFields} = fixed;
  for (const malformed of [
    {...fixed, sliderAxis},
    {...fixed, sliderOffset},
    {...fixed, axialLimits},
    {...mate, sliderAxis: [0, 0, 0]},
    {...mate, sliderAxis: [0, , 1]},
    {...mate, sliderAxis: [1e6 + 1, 0, 0]},
    {...mate, sliderOffset: Infinity},
    {...mate, sliderOffset: 1e6 + 1},
    {...mate, sliderOffset: '-2'},
    {...mate, axialLimits: undefined},
    {...mate, axialLimits: [4, -2]},
    {...mate, axialLimits: [0, 4]},
    {...mate, axialLimits: [, 4]},
    {...mate, angle: 0},
    {...mate, hingePivot: [0, 0, 0]},
    {...mate, leaderFace: {}},
    {...mate, coaxial: true},
    {...mate, coaxialAxis: [0, 0, 1], axialOffset: 0},
    {...mate, angularLimits: [0, 0]},
    {...distanceFields, direction: [0, 0, 1], distance: 2, sliderAxis, sliderOffset},
  ]) {
    assert.throws(() => validateAssemblyMates([malformed]), /сопряжени/);
    assert.throws(() => resolveAssemblyPoses(placements, [malformed]), /сопряжени/);
  }
});

test('reversing a slider copies its axis and preserves travel, limits and relative rotation', () => {
  for (const [source, expected] of [
    ['X', [-1, 0, 0]], ['Y', [0, -1, 0]], ['Z', [0, 0, -1]],
    [Object.freeze([3, -4, 0]), [-3, 4, 0]],
    [Object.freeze([0, Number.MIN_VALUE, 0]), [0, -Number.MIN_VALUE, 0]],
  ]) {
    const forward = slider(-2, source, [-2, 5]);
    const axis = reverseSliderAxis(source);
    assert.deepEqual(axis, expected);
    assert.deepEqual(reverseSliderAxis(source), expected);
    const reversed = JSON.parse(JSON.stringify(slider(-2, axis, [-2, 5])));
    assert.deepEqual(reversed, {...forward, sliderAxis: expected});
    const position = mate => resolveAssemblyPoses(placements, [mate]).get('follower').position;
    near(position(reversed), position({...forward, sliderOffset: 2}));
    near(position({...reversed, sliderOffset: 0}), placements[1].position);
    near(position({...reversed, sliderAxis: reverseSliderAxis(axis)}), position(forward));
  }
  for (const axis of ['A', [0, 0, 0], [1, NaN, 0], [0, 0, Infinity], [1e6 + 1, 0, 0]]) {
    assert.throws(() => reverseSliderAxis(axis), /направление ползуна/);
  }
});
