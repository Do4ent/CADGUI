const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = readFileSync(join(__dirname, 'sheetSolid.ts'), 'utf8');
const {outputText} = ts.transpileModule(source, {
  compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
});
const moduleExports = {};
vm.runInNewContext(outputText, {exports: moduleExports});
const {sheetSolid} = moduleExports;

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) <= 1e-12 + 1e-8 * Math.abs(expected),
    `Expected ${expected}, received ${actual}`);
}

test('OCCT extrudes the exact single-bend sheet profile through its width', async t => {
  const {OcctKernel} = await import('occt-wasm');
  const k = await OcctKernel.init();
  t.after(() => k[Symbol.dispose]());

  const standard = {width: 34, thickness: 2, radius: 5, inlet: 47, outlet: 23, kFactor: 0.3};
  const cases = [
    ...[1, 37, 90, 180].map(angle => ({...standard, angle})),
    {...standard, angle: 1, radius: 0.01},
    {width: 0.01, thickness: 0.01, radius: 0.01, angle: 1, inlet: 0.01, outlet: 0.01, kFactor: 0},
  ];
  for (const p of cases) {
    const mark = k.checkpoint();
    try {
      const angle = p.angle * Math.PI / 180;
      const outerRadius = p.radius + p.thickness;
      const sectionArea = p.thickness * (p.inlet + p.outlet)
        + (outerRadius ** 2 - p.radius ** 2) * angle / 2;
      const sectionPerimeter = 2 * (p.inlet + p.outlet + p.thickness) + (p.radius + outerRadius) * angle;
      const result = sheetSolid(k, p);
      assert.equal(k.getShapeType(result), 'solid', `Solid at ${p.angle}°`);
      const shape = k.fromBREP(k.toBREP(result));
      assert.ok(k.isValid(shape), `Valid BREP at ${p.angle}°`);
      near(k.getVolume(shape), sectionArea * p.width);
      near(k.getSurfaceArea(shape), 2 * sectionArea + sectionPerimeter * p.width);

      const faces = k.getSubShapes(shape, 'face');
      const surfaces = faces.map(face => k.surfaceData(face));
      assert.equal(surfaces.length, 10);
      const bends = surfaces.filter(surface => surface.kind === 'cylinder')
        .sort((a, b) => a.radius - b.radius);
      assert.equal(bends.length, 2);
      near(bends[0].radius, p.radius);
      near(bends[1].radius, outerRadius);
      for (const bend of bends) {
        near(bend.location.x, p.inlet);
        near(bend.location.y, outerRadius);
        near(Math.abs(bend.axis.z), 1);
      }

      const sections = faces.filter(face => k.surfaceType(face) === 'plane')
        .map(face => ({face, center: k.getSurfaceCenterOfMass(face)}))
        .filter(({center}) => Math.abs(center.z) < 1e-8 || Math.abs(center.z - p.width) < 1e-8)
        .sort((a, b) => a.center.z - b.center.z);
      assert.equal(sections.length, 2);
      near(sections[0].center.z, 0);
      near(sections[1].center.z, p.width);
      for (const {face} of sections) near(k.getSurfaceArea(face), sectionArea);

      const differentK = sheetSolid(k, {...p, kFactor: 1});
      near(k.getVolume(differentK), k.getVolume(shape));
      near(k.getSurfaceArea(differentK), k.getSurfaceArea(shape));
    } finally {
      k.releaseSince(mark);
    }
  }
});
