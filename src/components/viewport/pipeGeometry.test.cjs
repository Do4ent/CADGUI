const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const THREE = require('three');

const source = fs.readFileSync(__dirname + '/pipeGeometry.ts', 'utf8');
const moduleExports = {};
new Function('exports', 'require', ts.transpileModule(source, {
  compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
}).outputText)(moduleExports, require);

const {createPipeGeometry} = moduleExports;
const geometry = createPipeGeometry(3, 2, 8);
geometry.computeBoundingBox();
assert.deepEqual(geometry.boundingBox.min.toArray(), [-3, -4, -3]);
assert.deepEqual(geometry.boundingBox.max.toArray(), [3, 4, 3]);

const material = new THREE.MeshBasicMaterial();
const mesh = new THREE.Mesh(geometry, material);
const hits = (origin, direction) => new THREE.Raycaster(new THREE.Vector3(...origin), new THREE.Vector3(...direction)).intersectObject(mesh);
const firstHit = (origin, direction, expectedPoint, expectedNormal) => {
  const hit = hits(origin, direction)[0];
  assert.ok(hit, 'expected an intersection with front-face culling');
  const near = (a, b) => a.forEach((value, i) => assert.ok(Math.abs(value - b[i]) < 0.1));
  near(hit.point.toArray(), expectedPoint);
  near(hit.face.normal.toArray(), expectedNormal);
};

assert.deepEqual(hits([0, 10, 0], [0, -1, 0]), [], 'the bore remains open end to end');
assert.deepEqual(hits([1.7, -10, 0], [0, 1, 0]), [], 'the off-center bore remains open');
firstHit([2.5, 10, 0.1], [0, -1, 0], [2.5, 4, 0.1], [0, 1, 0]);
firstHit([2.5, -10, 0.1], [0, 1, 0], [2.5, -4, 0.1], [0, -1, 0]);
firstHit([0, 0, 0.1], [1, 0, 0], [2, 0, 0.1], [-1, 0, -0.1]);
firstHit([10, 0, 0.1], [-1, 0, 0], [3, 0, 0.1], [1, 0, 0.1]);

geometry.dispose();
material.dispose();
console.log('PASS pipe dimensions, open bore, inner and outer walls, and front-facing annular caps');
