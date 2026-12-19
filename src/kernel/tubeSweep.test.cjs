const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = readFileSync(join(__dirname, 'tubeSweep.ts'), 'utf8');
const {outputText} = ts.transpileModule(source, {
  compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
});
const moduleExports = {};
vm.runInNewContext(outputText, {exports: moduleExports});
const {tubeSweep} = moduleExports;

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
