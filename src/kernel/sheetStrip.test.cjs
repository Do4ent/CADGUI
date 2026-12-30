const assert = require('node:assert/strict');
const fs = require('node:fs');
const {test} = require('node:test');
const ts = require('typescript');

require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'),
  {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
).outputText, file);

const {MAX_STRIP_BENDS, stripMetrics, stripSolid, validateStrip} = require('./sheetStrip');
const {checkStripClearance} = require('./stripClearance');
const singleReferences = require('../../tests/sheet-metal/reference.json');
const zReference = require('../../tests/sheet-metal/z90-reference.json');

const base = {width: 50, thickness: 2, inlet: 60, kFactor: 0.4, flat: false};
const z = {...base, bends: [{radius: 4, angle: 90, straight: 30}, {radius: 4, angle: -90, straight: 40}]};
const mixed = {...base, bends: [
  {radius: 7, angle: 45, straight: 20},
  {radius: 5, angle: -90, straight: 35},
  {radius: 9, angle: 75, straight: 18},
]};

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-6, `Expected ${expected}, received ${actual}`);
}

test('strip validation deep-copies rows and enforces the exact parameter schema', () => {
  const validated = validateStrip(mixed);
  assert.deepEqual(validated, mixed);
  assert.notEqual(validated, mixed);
  assert.notEqual(validated.bends, mixed.bends);
  assert.notEqual(validated.bends[0], mixed.bends[0]);

  const bend = z.bends[0];
  const invalid = [
    null, {...mixed, extra: true}, {...mixed, flat: 0}, {...mixed, width: '50'},
    {...mixed, kFactor: 1.01}, {...mixed, thickness: NaN}, {...mixed, bends: []},
    {...mixed, bends: Array(MAX_STRIP_BENDS + 1).fill(bend)}, {...mixed, bends: Array(1)},
    ...[{radius: 0}, {angle: -181}, {angle: -0.5}, {angle: 0}, {angle: '90'}, {straight: 0}, {extra: 1}]
      .map(patch => ({...mixed, bends: [{...bend, ...patch}]})),
  ];
  for (const p of invalid) assert.throws(() => validateStrip(p));
  assert.equal(validateStrip({...mixed, bends: Array(MAX_STRIP_BENDS).fill(bend)}).bends.length, MAX_STRIP_BENDS);
});

test('cross-section clearance rejects a strip folding back through the inlet in either state', () => {
  const collision = {...z, bends: [{radius: 4, angle: 180, straight: 40}, {radius: 4, angle: 180, straight: 40}]};
  for (const flat of [false, true]) {
    assert.throws(() => checkStripClearance(validateStrip({...collision, flat})), /Самопересечение/);
    const touching = {...collision, flat, bends: [collision.bends[0], {...collision.bends[1], radius: 3}]};
    assert.throws(() => checkStripClearance(validateStrip(touching)), /Самопересечение/);
    const clear = {...collision, flat, bends: [collision.bends[0], {...collision.bends[1], angle: -180}]};
    assert.doesNotThrow(() => checkStripClearance(validateStrip(clear)));
  }
});

test('ordered OCCT strips match FreeCAD measurements and mixed signed bend geometry', async t => {
  const {OcctKernel} = await import('occt-wasm');
  const k = await OcctKernel.init();
  t.after(() => k[Symbol.dispose]());

  function build(p) {
    checkStripClearance(p);
    const shape = k.fromBREP(k.toBREP(stripSolid(k, p)));
    assert.equal(k.getShapeType(shape), 'solid');
    assert.ok(k.isValid(shape));
    near(k.getVolume(shape), stripMetrics(p).volume);
    return shape;
  }

  for (const reference of singleReferences) {
    const {angle, kFactor, flatLength, bendCenter, volume} = reference;
    for (const sign of [-1, 1]) {
      const p = {...base, kFactor, bends: [{radius: 4, angle: sign * angle, straight: 40}]};
      const {flatLength: length, bendCenters} = stripMetrics(p);
      near(length, flatLength);
      near(bendCenters[0], bendCenter);
      const solid = build(p);
      near(k.getVolume(solid), volume);
      const surfaces = k.getSubShapes(solid, 'face').map(face => k.surfaceData(face));
      const cylinders = surfaces.filter(surface => surface.kind === 'cylinder');
      assert.equal(cylinders.length, 2);
      for (const cylinder of cylinders) {
        near(cylinder.location.x, p.inlet);
        near(cylinder.location.y, sign > 0 ? 6 : -4);
        near(Math.abs(cylinder.axis.z), 1);
      }
    }
  }

  const zMetrics = stripMetrics(z);
  near(zMetrics.flatLength, zReference.flatLength);
  zMetrics.bendCenters.forEach((center, i) => near(center, zReference.bendCenters[i]));
  near(k.getVolume(build(z)), zReference.volume);

  const mixedMetrics = stripMetrics(mixed);
  const a = 7.8 * Math.PI / 4;
  const b = 5.8 * Math.PI / 2;
  const c = 9.8 * Math.PI * 5 / 12;
  const centers = [60 + a / 2, 80 + a + b / 2, 115 + a + b + c / 2];
  mixedMetrics.bendCenters.forEach((center, i) => near(center, centers[i]));
  near(mixedMetrics.flatLength, 133 + a + b + c);
  const formed = build(mixed);
  const cylinders = k.getSubShapes(formed, 'face').map(face => k.surfaceData(face))
    .filter(surface => surface.kind === 'cylinder');
  assert.equal(cylinders.length, 6);
  const radii = cylinders.map(surface => surface.radius).sort((a, b) => a - b);
  radii.forEach((radius, i) => near(radius, [5, 7, 7, 9, 9, 11][i]));
  near(k.getVolume(formed), 100 * (133 + Math.PI * (8 / 4 + 6 / 2 + 10 * 5 / 12)));
  near(k.getVolume(build({...mixed, kFactor: 1})), k.getVolume(formed));

  const flat = {...mixed, flat: true};
  const blank = build(flat);
  const {xmin, xmax, ymin, ymax, zmin, zmax} = k.getBoundingBox(blank);
  near(xmax - xmin, mixedMetrics.flatLength);
  near(ymax - ymin, mixed.thickness);
  near(zmax - zmin, mixed.width);
  assert.equal(k.getSubShapes(blank, 'face').length, 6);
  near(stripMetrics(flat).volume, mixedMetrics.flatLength * mixed.width * mixed.thickness);
});
