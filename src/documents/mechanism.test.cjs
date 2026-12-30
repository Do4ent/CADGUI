const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'),
  {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
).outputText, file);

const {resolveAssemblyHierarchy} = require('./assemblyHierarchy.ts');
const {MAX_AXIAL_OFFSET, MAX_MATE_ANGLE} = require('./assemblyMates.ts');
const {driveLimits, driveValue, previewDrive} = require('./mechanism.ts');

const placement = id => ({id, position:[0, 0, 0], rotation:[0, 0, 0]});
const instances = [
  {...placement('base'), parentId:'frame', position:[8, -15, 20], rotation:[38, -57, 91]},
  ...['driver', 'child', 'extra'].map(placement),
];
const groups = [{...placement('frame'), name:'Frame', position:[100, 200, -300], rotation:[21, 33, -10]}];
const fixed = (leaderId, followerId, translation = [0, 0, 0]) =>
  ({leaderId, followerId, translation, quaternion:[0, 0, 0, 1]});
const driver = fixed('base', 'driver');
const child = fixed('driver', 'child', [5, 6, 9]);
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} ≠ ${expected}`);
const world = mates => resolveAssemblyHierarchy(instances, groups, mates).world;
const validatePreview = (before, result) => {
  near(result.positionError, 0);
  near(result.angleError, 0);
  const oldWorld = world(before);
  const newWorld = world(result.mates);
  newWorld.get('child').position.forEach((value, index) => near(value, oldWorld.get('child').position[index]));
  const oldRotation = oldWorld.get('child').quaternion;
  const newRotation = newWorld.get('child').quaternion;
  near(Math.abs(newRotation.reduce((sum, value, index) => sum + value * oldRotation[index], 0)), 1);
};

{
  const mates = [
    {...driver, hingeAxis:'Z', hingeAngle:10, angularLimits:[0, 90]},
    {...child, hingeAxis:[0, 0, 1e-320], hingeAngle:-5, angularLimits:[-85, 0]},
    fixed('driver', 'extra'),
  ];
  const saved = structuredClone(mates);
  Object.freeze(mates);
  mates.forEach(Object.freeze);
  assert.deepEqual(driveLimits(mates[0], 'rotate'), [0, 90]);
  assert.equal(driveValue(mates[0], 'slide'), undefined);
  const result = previewDrive(instances, groups, mates, 'driver', 'rotate', 120, true);
  assert.equal(result.value, 90);
  assert.equal(driveValue(result.mates[1], 'rotate'), -85);
  assert.equal(result.mates[2], mates[2]);
  validatePreview(mates, result);
  assert.deepEqual(mates, saved); // The caller can discard the preview without rolling back edits.
  const unclosed = previewDrive(instances, groups, mates, 'driver', 'rotate', 45, false);
  assert.equal(unclosed.value, 45);
  assert.equal(unclosed.mates[1], mates[1]);
  assert.equal(unclosed.positionError, 0);
  assert.equal(unclosed.angleError, 0);
  assert.notDeepEqual(world(unclosed.mates).get('child'), world(mates).get('child'));
  const tightened = [mates[0], {...mates[1], angularLimits:[-80, 0]}];
  assert.throws(() => previewDrive(instances, groups, tightened, 'driver', 'rotate', 90, true), /пределы хода/);
}

{
  const mates = [
    {...driver, sliderAxis:[0, 7, 0], sliderOffset:4},
    {...child, sliderAxis:[0, -2, 0], sliderOffset:2, axialLimits:[-10, 25]},
  ];
  assert.deepEqual(driveLimits(mates[0], 'slide'), [-MAX_AXIAL_OFFSET, MAX_AXIAL_OFFSET]);
  const result = previewDrive(instances, groups, mates, 'driver', 'slide', 18, true);
  near(driveValue(result.mates[1], 'slide'), 16);
  validatePreview(mates, result);
  const crossed = [mates[0], {...mates[1], sliderAxis:'X'}];
  assert.throws(() => previewDrive(instances, groups, crossed, 'driver', 'slide', 18, true), /положение.*мм/);
}

{
  const straight = ['base', 'driver', 'child'].map(placement);
  const mates = [
    {...driver, sliderAxis:'X', sliderOffset:0},
    {...fixed('driver', 'child', [900_000, 0, 0]), sliderAxis:'X', sliderOffset:0},
  ];
  assert.throws(() => previewDrive(straight, [], mates, 'driver', 'slide', 500_000, false), /Размещение/);
  const closed = previewDrive(straight, [], mates, 'driver', 'slide', 500_000, true);
  assert.equal(closed.positionError, 0);
  assert.equal(closed.mates[1].sliderOffset, -500_000);
  const clamped = previewDrive(straight, [], mates.slice(0, 1), 'driver', 'slide', -2_000_000, false);
  assert.equal(clamped.value, -MAX_AXIAL_OFFSET);
}

{
  const coaxial = {...driver, coaxial:true, coaxialAxis:[0, 0, 1], coaxialPivot:[0, 0, 0],
    coaxialAngle:165, axialOffset:6};
  const coaxialChild = {...child, coaxial:true, coaxialAxis:[0, 0, 1], coaxialPivot:[0, 0, 0],
    coaxialAngle:175, axialOffset:-4, angularLimits:[150, 180], axialLimits:[-20, 0]};
  assert.deepEqual(driveLimits(coaxial, 'rotate'), [-MAX_MATE_ANGLE, MAX_MATE_ANGLE]);
  assert.equal(driveValue({...driver, coaxial:true}, 'slide'), undefined);
  const mates = [coaxial, coaxialChild];
  const spin = previewDrive(instances, groups, mates, 'driver', 'rotate', -173, true);
  near(driveValue(spin.mates[1], 'rotate'), 153);
  assert.equal(driveValue(spin.mates[0], 'slide'), 6);
  assert.equal(driveValue(spin.mates[1], 'slide'), -4);
  validatePreview(mates, spin);
  const slide = previewDrive(instances, groups, mates, 'driver', 'slide', 12, true);
  near(driveValue(slide.mates[1], 'slide'), -10);
  assert.equal(driveValue(slide.mates[0], 'rotate'), 165);
  assert.equal(driveValue(slide.mates[1], 'rotate'), 175);
  validatePreview(mates, slide);
}

{
  const hinge = {...driver, hingeAxis:'Z', hingeAngle:0};
  const parallel = {...child, hingeAxis:'Z', hingeAngle:0, hingePivot:[2, 0, 0]};
  assert.throws(() => previewDrive(instances, groups, [hinge, parallel], 'driver', 'rotate', 45, true), /положение.*мм/);
  const crossed = {...parallel, hingeAxis:'X'};
  assert.throws(() => previewDrive(instances, groups, [hinge, crossed], 'driver', 'rotate', 45, true), /ориентацию.*°/);
  assert.throws(() => previewDrive(instances, groups, [hinge, child], 'driver', 'rotate', 45, true), /непосредственно/);
  const another = {...parallel, followerId:'extra'};
  assert.throws(() => previewDrive(instances, groups, [hinge, parallel, another], 'driver', 'rotate', 45, true), /неоднозначно/);
  assert.throws(() => previewDrive(instances, groups, [hinge], 'driver', 'slide', 10, false), /нет привода/);
  assert.throws(() => previewDrive(instances, groups, [hinge], 'driver', 'rotate', NaN, false), /конечное значение/);
}

console.log('PASS: bounded mechanism drive and closure previews');
