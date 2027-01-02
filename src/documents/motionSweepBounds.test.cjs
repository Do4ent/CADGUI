const assert = require('node:assert/strict');
const fs = require('node:fs');
const {test} = require('node:test');
const ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'),
  {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
).outputText, file);

const {resolveAssemblyHierarchy} = require('./assemblyHierarchy.ts');
const {mayCollideBetween} = require('./motionSweepBounds.ts');

const placement = (id, position = [0, 0, 0], rotation = [0, 0, 0]) =>
  ({id, name: id, position, rotation});
const instance = (...args) => ({...placement(...args), sourceBodyId: args[0]});
const base = instance('base');
const follower = instance('follower');
const child = instance('child');
const moving = [follower, child];
const driver = {leaderId: base.id, followerId: follower.id, translation: [0, 0, 0], quaternion: [0, 0, 0, 1]};
const box = [[-0.1, -0.1, -0.1], [0.1, 0.1, 0.1]];
const knownBounds = new Map([...moving, {sourceBodyId: 'target'}].map(({sourceBodyId}) => [sourceBodyId, box]));

function poseMaps(target, groups, leader, from, to = from) {
  const relative = {leaderId: follower.id, followerId: child.id, translation: [4, 0, 0], quaternion: [0, 0, 0, 1]};
  const world = mate => resolveAssemblyHierarchy([leader, ...moving, target], groups, [mate, relative]).world;
  return [world(from), world(to)];
}

test('translated descendants sweep through a target missed by both endpoints in a rotated group', () => {
  const group = placement('group', [20, 10, 4], [0, 0, 90]);
  const leader = {...base, parentId: group.id};
  const slider = {...driver, sliderAxis: 'X', sliderOffset: 0};
  const target = instance('target', [19.25, 16, 4]);
  const [start, end] = poseMaps(target, [group], leader, slider, {...slider, sliderOffset: 8});
  const bounds = new Map(knownBounds);
  bounds.set(target.id, [[0, 0, -0.1], [0.8, 0.1, 0.1]]);
  assert.equal(mayCollideBetween(moving, [target], bounds, start, start, slider, 'slide', 0), false);
  assert.equal(mayCollideBetween(moving, [target], bounds, end, end, slider, 'slide', 0), false);
  assert.equal(mayCollideBetween(moving, [target], bounds, start, end, slider, 'slide', 8), true);
  assert.equal(mayCollideBetween(moving, [target], bounds, end, start, slider, 'slide', -8), true);

  const turned = {...target, rotation: [0, 0, 90]};
  const [turnedStart, turnedEnd] = poseMaps(turned, [group], leader, slider, {...slider, sliderOffset: 8});
  assert.equal(mayCollideBetween(moving, [turned], bounds, turnedStart, turnedEnd, slider, 'slide', 8), false);
});

test('signed hinge arcs include descendant extrema and reject a target on the unswept side', () => {
  const hinge = {...driver, hingeAxis: [0, 0, Number.MIN_VALUE], hingePivot: [2, 0, 0], hingeAngle: 0};
  const opposite = {...hinge, hingeAngle: 180};
  const target = instance('target', [2, 2, 0]);
  const [start, end] = poseMaps(target, [], base, hinge, opposite);
  assert.equal(mayCollideBetween([child], [target], knownBounds, start, start, hinge, 'rotate', 0), false);
  assert.equal(mayCollideBetween([child], [target], knownBounds, end, end, hinge, 'rotate', 0), false);
  assert.equal(mayCollideBetween([child], [target], knownBounds, start, end, hinge, 'rotate', 180), true);
  assert.equal(mayCollideBetween([child], [target], knownBounds, end, start, hinge, 'rotate', -180), true);
  assert.equal(mayCollideBetween([child], [target], knownBounds, start, end, hinge, 'rotate', -180), false);
});

test('a coaxial full turn finds intermediate overlap around its transformed, offset axis', () => {
  const group = placement('group', [20, 10, 4], [90, 0, 0]);
  const leader = {...base, parentId: group.id};
  const coaxial = {...driver, coaxial: true, coaxialAxis: [0, 0, 1], coaxialPivot: [2, 0, 0], axialOffset: 3, coaxialAngle: -180};
  const opposite = {...coaxial, coaxialAngle: 180};
  const target = instance('target', [22, 7, 6]);
  const [start, end] = poseMaps(target, [group], leader, coaxial, opposite);
  assert.equal(mayCollideBetween([child], [target], knownBounds, start, end, coaxial, 'rotate', 0), false);
  assert.equal(mayCollideBetween([child], [target], knownBounds, start, end, coaxial, 'rotate', 360), true);
  assert.equal(mayCollideBetween([child], [target], knownBounds, end, start, coaxial, 'rotate', -360), true);

  const distant = {...target, position: [22, 9, 6]};
  const [farStart, farEnd] = poseMaps(distant, [group], leader, coaxial, opposite);
  assert.equal(mayCollideBetween([child], [distant], knownBounds, farStart, farEnd, coaxial, 'rotate', 360), false);
});

test('unavailable bounds or poses leave the interval eligible for exact checks', () => {
  const slider = {...driver, sliderAxis: 'X', sliderOffset: 0};
  const target = instance('target', [100, 100, 100]);
  const [world] = poseMaps(target, [], base, slider);
  assert.equal(mayCollideBetween(moving, [target], new Map(), world, world, slider, 'slide', 0), true);
  const missing = new Map(world);
  missing.delete(child.id);
  assert.equal(mayCollideBetween(moving, [target], knownBounds, world, missing, slider, 'slide', 0), true);
  assert.equal(mayCollideBetween(moving, [target], knownBounds, world, world, slider, 'slide', 0), false);
});
