const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

function loadKernelModule(filename, dependencies = {}) {
  const source = readFileSync(join(__dirname, filename), 'utf8');
  const {outputText} = ts.transpileModule(source, {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
  });
  const exports = {};
  vm.runInNewContext(outputText, {exports, require: specifier => dependencies[specifier]});
  return exports;
}

const {tubeSweep, planarTubeSweep, planarTubeMetrics} = loadKernelModule('tubeSweep.ts', {
  './tubeParameters': loadKernelModule('tubeParameters.ts'),
});

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) <= 1e-8 * Math.max(1, Math.abs(expected)),
    `Expected ${expected}, received ${actual}`);
}

function nearVector(actual, expected) {
  near(actual.x, expected[0]);
  near(actual.y, expected[1]);
  near(actual.z, expected[2]);
}

test('OCCT sweeps a hollow tube with tangent analytic sections and square end cuts', async t => {
  const {OcctKernel} = await import('occt-wasm');
  const k = await OcctKernel.init();
  t.after(() => k[Symbol.dispose]());

  for (const degrees of [1, 37, 90, 180]) {
    const mark = k.checkpoint();
    try {
      const p = {kind: 'bend', diameter: 20, wall: 2, radius: 32, angle: degrees, inlet: 47, outlet: 23};
      const angle = degrees * Math.PI / 180;
      const sectionArea = Math.PI * p.wall * (p.diameter - p.wall);
      const original = tubeSweep(k, p);
      assert.equal(k.getShapeType(original), 'solid', `Solid at ${degrees}°`);
      const brep = k.toBREP(original);
      assert.match(brep, /CASCADE Topology V\d+/);
      const shape = k.fromBREP(brep);
      assert.ok(k.isValid(shape), `Valid BREP at ${degrees}°`);
      assert.equal(k.getShapeType(shape), 'solid');
      near(k.getVolume(shape), sectionArea * (p.inlet + p.radius * angle + p.outlet));

      const faces = k.getSubShapes(shape, 'face');
      const surfaces = faces.map(face => k.surfaceData(face));
      assert.deepEqual(surfaces.map(surface => surface.kind).sort(),
        ['cylinder', 'cylinder', 'cylinder', 'cylinder', 'plane', 'plane', 'torus', 'torus']);
      const bends = surfaces.filter(surface => surface.kind === 'torus')
        .sort((a, b) => a.minorRadius - b.minorRadius);
      for (const bend of bends) {
        nearVector(bend.location, [p.inlet, p.radius, 0]);
        near(bend.majorRadius, p.radius);
      }
      near(bends[0].minorRadius, p.diameter / 2 - p.wall);
      near(bends[1].minorRadius, p.diameter / 2);

      const caps = faces.filter(face => k.surfaceType(face) === 'plane')
        .map(face => ({face, center: k.getSurfaceCenterOfMass(face)}))
        .sort((a, b) => Math.hypot(a.center.x, a.center.y) - Math.hypot(b.center.x, b.center.y));
      nearVector(caps[0].center, [0, 0, 0]);
      nearVector(caps[1].center, [
        p.inlet + p.radius * Math.sin(angle) + p.outlet * Math.cos(angle),
        p.radius * (1 - Math.cos(angle)) + p.outlet * Math.sin(angle),
        0,
      ]);
      for (const {face, center} of caps) {
        assert.equal(k.subShapeCount(face, 'wire'), 2);
        near(k.getSurfaceArea(face), sectionArea);
        const {u, v} = k.uvFromPoint(face, center);
        const normal = face === caps[0].face ? [-1, 0, 0] : [Math.cos(angle), Math.sin(angle), 0];
        nearVector(k.surfaceNormal(face, u, v), normal);
      }
    } finally {
      k.releaseSince(mark);
    }
  }
});

test('planar tube follows successive signed bends and preserves the exact hollow volume', async t => {
  const {OcctKernel} = await import('occt-wasm');
  const k = await OcctKernel.init();
  t.after(() => k[Symbol.dispose]());

  for (const sign of [-1, 1]) {
    const mark = k.checkpoint();
    try {
      const route = {
        diameter: 20, wall: 2, inlet: 47,
        bends: [{radius: 32, angle: sign * 90, straight: 55}, {radius: 40, angle: -sign * 45, straight: 37}],
      };
      const length = 47 + 32 * Math.PI / 2 + 55 + 40 * Math.PI / 4 + 37;
      const area = 36 * Math.PI;
      const metrics = planarTubeMetrics(route);
      near(metrics.cutLength, length);
      near(metrics.volume, area * length);
      const shape = k.fromBREP(k.toBREP(planarTubeSweep(k, route)));
      assert.ok(k.isValid(shape));
      assert.equal(k.getShapeType(shape), 'solid');
      near(k.getVolume(shape), area * length);

      const faces = k.getSubShapes(shape, 'face');
      const bends = faces.map(face => k.surfaceData(face)).filter(surface => surface.kind === 'torus');
      assert.equal(bends.length, 4);
      for (const bend of bends) {
        if (Math.abs(bend.majorRadius - 32) < 1e-8) {
          nearVector(bend.location, [47, sign * 32, 0]);
        } else {
          near(bend.majorRadius, 40);
          nearVector(bend.location, [119, sign * 87, 0]);
        }
      }

      const caps = faces.filter(face => k.surfaceType(face) === 'plane')
        .map(face => ({face, center: k.getSurfaceCenterOfMass(face)}))
        .sort((a, b) => a.center.x - b.center.x);
      assert.equal(caps.length, 2);
      nearVector(caps[0].center, [0, 0, 0]);
      nearVector(caps[1].center, [119 - 3 * Math.SQRT1_2, sign * (87 + 77 * Math.SQRT1_2), 0]);
      for (const {face, center} of caps) {
        assert.equal(k.subShapeCount(face, 'wire'), 2);
        near(k.getSurfaceArea(face), area);
        const {u, v} = k.uvFromPoint(face, center);
        nearVector(k.surfaceNormal(face, u, v),
          face === caps[0].face ? [-1, 0, 0] : [Math.SQRT1_2, sign * Math.SQRT1_2, 0]);
      }
    } finally {
      k.releaseSince(mark);
    }
  }

  const single = {kind: 'bend', diameter: 20, wall: 2, inlet: 47, radius: 32, angle: 90, outlet: 23};
  const route = {diameter: 20, wall: 2, inlet: 47, bends: [{radius: 32, angle: 90, straight: 23}]};
  // OCCT validation updates the topology flags serialized in BREP.
  // Compare both solids after the same validation used by the backend.
  const legacy = tubeSweep(k, single);
  assert.ok(k.isValid(legacy));
  near(k.getVolume(legacy), planarTubeMetrics(route).volume);
  assert.equal(k.toBREP(planarTubeSweep(k, route)), k.toBREP(legacy));
});

test('planar tube rejects invalid dimensions and signed bend data before constructing a spine', () => {
  const base = {diameter: 20, wall: 2, inlet: 47};
  const bend = {radius: 32, angle: -90, straight: 23};
  for (const [invalid, message] of [
    [{...base, bends: []}, /хотя бы один гиб/],
    [{...base, bends: [{...bend, angle: 0}]}, /Угол гиба/],
    [{...base, bends: [{...bend, angle: -181}]}, /Угол гиба/],
    [{...base, bends: [{...bend, angle: Infinity}]}, /угол гиба/],
    [{...base, bends: [{...bend, radius: 10}]}, /Радиус гиба/],
    [{...base, bends: [{...bend, straight: -1}]}, /Размеры трубы/],
    [{...base, wall: 10, bends: [bend]}, /Внутренний диаметр/],
  ]) {
    assert.throws(() => planarTubeSweep({}, invalid), message);
  }
});
