const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const exportsObject = {};
const source = fs.readFileSync(path.join(__dirname, 'surface.ts'), 'utf8');
const {outputText} = ts.transpileModule(source, {
  compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
});
vm.runInNewContext(outputText, {exports: exportsObject});
const {validateSurface, surfaceArea, surfaceShape} = exportsObject;

const loft = {kind: 'loft', radius: 8, endRadius: 20, length: 40, keep: 60, extension: 0};
const sweep = {kind: 'sweep', radius: 8, pathRadius: 30, angle: 120, keep: 60, extension: 0};

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) <= 1e-6 * Math.max(1, Math.abs(expected)), `${actual} != ${expected}`);
}

test('surface validation enforces variant fields, units and safe limits', () => {
  for (const p of [loft, sweep]) {
    const validated = validateSurface(p);
    assert.deepEqual({...validated}, p);
    assert.notEqual(validated, p);
  }
  for (const invalid of [
    null, [], {}, {...loft, radius: '8'}, {...loft, radius: Infinity}, {...loft, radius: 10001},
    {...loft, endRadius: NaN}, {...loft, length: 0}, {...loft, keep: 0.99}, {...loft, keep: 101},
    {...loft, extension: -1}, {...loft, extension: 10001}, {...loft, angle: 90},
    {...sweep, pathRadius: sweep.radius}, {...sweep, angle: 0}, {...sweep, angle: 181},
    {...sweep, [Symbol('extra')]: 0}, {...sweep, kind: 'pipe'},
  ]) assert.throws(() => validateSurface(invalid));
  assert.doesNotThrow(() => validateSurface({...sweep, angle: 180, keep: 1, extension: 10000}));
});

test('trim keeps the first part of the OCCT loft or swept arc', async () => {
  const {OcctKernel} = await import('occt-wasm');
  const kernel = await OcctKernel.init();
  try {
    for (const p of [loft, {...loft, radius: 20, endRadius: 8}, sweep]) {
      const checkpoint = kernel.checkpoint();
      try {
        const shape = surfaceShape(kernel, p);
        assert.equal(kernel.shapeCount, 1);
        assert.ok(kernel.isValid(shape));
        assert.equal(kernel.getShapeType(shape), 'shell');
        assert.equal(kernel.subShapeCount(shape, 'face'), 1);
        near(kernel.getSurfaceArea(shape), surfaceArea(p));
        if (p.kind === 'loft') {
          const bounds = kernel.getBoundingBox(shape, {precise: true, useTriangulation: false});
          near(bounds.zmin, 0);
          near(bounds.zmax, 24);
          near(bounds.xmax, p.radius === 8 ? 15.2 : 20);
        } else {
          const face = kernel.getSubShapes(shape, 'face')[0];
          assert.equal(kernel.surfaceType(face), 'torus');
          const bounds = kernel.uvBounds(face);
          near(bounds.uMax - bounds.uMin, 72 * Math.PI / 180);
        }
      } finally {
        kernel.releaseSince(checkpoint);
      }
    }
  } finally {
    kernel[Symbol.dispose]();
  }
});

function checkExtension(kernel, shape, p) {
  assert.ok(kernel.isValid(shape));
  assert.equal(kernel.subShapeCount(shape, 'shell'), 1);
  assert.equal(kernel.subShapeCount(shape, 'solid'), 0);
  const faces = kernel.getSubShapes(shape, 'face');
  assert.equal(faces.length, 2);
  near(kernel.getSurfaceArea(shape), surfaceArea(p));
  const edges = kernel.getSubShapes(shape, 'edge');
  const {offsets, values} = kernel.ancestorsIndexed(shape, 'edge', 'face');
  const shared = edges.filter((_, i) => {
    const owners = Array.from(values.slice(offsets[i], offsets[i + 1]));
    return owners.includes(0) && owners.includes(1);
  });
  const retainedRadius = p.kind === 'loft' ? p.radius + (p.endRadius - p.radius) * p.keep / 100 : p.radius;
  near(shared.reduce((total, edge) => total + kernel.getLength(edge), 0), 2 * Math.PI * retainedRadius);

  // The upper point of the join circle gives a deterministic normal on both faces.
  const angle = p.kind === 'sweep' ? p.angle * p.keep / 100 * Math.PI / 180 : 0;
  const point = p.kind === 'loft'
    ? {x: 0, y: retainedRadius, z: p.length * p.keep / 100}
    : {x: p.pathRadius * Math.sin(angle), y: p.pathRadius * (1 - Math.cos(angle)), z: p.radius};
  const [a, b] = faces.map(face => {
    const {u, v} = kernel.uvFromPoint(face, point);
    const projected = kernel.pointOnSurface(face, u, v);
    near(Math.hypot(projected.x - point.x, projected.y - point.y, projected.z - point.z), 0);
    return kernel.surfaceNormal(face, u, v);
  });
  const slope = p.kind === 'loft' ? (p.endRadius - p.radius) / p.length : 0;
  near(Math.abs(a.x * b.x + a.y * b.y + a.z * b.z), 1 / Math.hypot(1, slope));
}

test('STEP keeps a complete sewn join with the intended tangent planes', async () => {
  const {OcctKernel} = await import('occt-wasm');
  const kernel = await OcctKernel.init();
  try {
    for (const parameters of [loft, {...loft, endRadius: loft.radius}, sweep]) {
      const checkpoint = kernel.checkpoint();
      try {
        const p = {...parameters, extension: 20};
        const shape = surfaceShape(kernel, p);
        assert.equal(kernel.shapeCount, 1);
        checkExtension(kernel, shape, p);
        checkExtension(kernel, kernel.importStep(kernel.exportStep(shape)), p);
      } finally {
        kernel.releaseSince(checkpoint);
      }
      assert.equal(kernel.shapeCount, 0);
    }
  } finally {
    kernel[Symbol.dispose]();
  }
});
