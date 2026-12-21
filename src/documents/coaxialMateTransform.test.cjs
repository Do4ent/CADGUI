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
