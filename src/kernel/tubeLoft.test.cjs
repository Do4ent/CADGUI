const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const exportsObject = {};
const source = fs.readFileSync(path.join(__dirname, 'tubeLoft.ts'), 'utf8');
const {outputText} = ts.transpileModule(source, {
  compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
});
vm.runInNewContext(outputText, {exports: exportsObject});
const {tubeLoft} = exportsObject;

function near(actual, expected) {
  const tolerance = 1e-6 * Math.max(1, Math.abs(expected));
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
}

test('OCCT reducer BREP preserves hollow volume and both section orientations', async () => {
  const {OcctKernel} = await import('occt-wasm');
  const kernel = await OcctKernel.init();
  try {
    for (const [diameter, endDiameter] of [[40, 20], [20, 40]]) {
      const wall = 2;
      const length = 60;
      const mark = kernel.checkpoint();
      try {
        const tool = tubeLoft(kernel, {kind: 'reducer', diameter, wall, endDiameter, length});
        assert.equal(kernel.shapeCount, 1);
        assert.ok(kernel.isValid(tool));
        const brep = kernel.toBREP(tool);
        kernel.release(tool);
        const reopened = kernel.fromBREP(brep);
        assert.ok(kernel.isValid(reopened));
        assert.equal(kernel.subShapeCount(reopened, 'solid'), 1);
        const volume = Math.PI * length * wall * ((diameter + endDiameter) / 2 - wall);
        near(kernel.getVolume(reopened), volume);

        const bounds = kernel.getBoundingBox(reopened, {precise: true, useTriangulation: false});
        near(bounds.zmin, 0);
        near(bounds.zmax, length);
        const solids = kernel.getSubShapes(reopened, 'solid');
        const midRadius = (diameter + endDiameter) / 4;
        assert.equal(kernel.containsPoint(solids[0], {x: 0, y: 0, z: length / 2}), false);
        assert.equal(kernel.containsPoint(solids[0], {x: midRadius - wall / 2, y: 0, z: length / 2}), true);

        const ends = kernel.getSubShapes(reopened, 'face')
          .filter(face => kernel.surfaceType(face) === 'plane')
          .map(face => ({
            area: kernel.getSurfaceArea(face),
            center: kernel.getSurfaceCenterOfMass(face),
            normal: kernel.surfaceNormal(face, 0, 0),
          }))
          .sort((a, b) => a.center.z - b.center.z);
        assert.equal(ends.length, 2);
        for (const [end, z, outerDiameter, sign] of [
          [ends[0], 0, diameter, -1],
          [ends[1], length, endDiameter, 1],
        ]) {
          near(end.center.x, 0);
          near(end.center.y, 0);
          near(end.center.z, z);
          near(end.normal.x, 0);
          near(end.normal.y, 0);
          near(end.normal.z, sign);
          near(end.area, Math.PI * wall * (outerDiameter - wall));
        }
      } finally {
        kernel.releaseSince(mark);
        assert.equal(kernel.shapeCount, 0);
      }
    }
  } finally {
    kernel[Symbol.dispose]();
  }
});
