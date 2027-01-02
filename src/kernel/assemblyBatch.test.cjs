const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const THREE = require('three');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'),
  {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
).outputText, file);

const {groupOccurrences, placeCopies, colorCopies} = require('./assemblyBatch.ts');
const {visibleModelBounds} = require('./cameraFit.ts');
const copies = Array.from({length: 1000}, (_, i) => ({
  id: String(i), sourceBodyId: 'bolt', position: [10 * i, 0, 0], rotation: [0, 0, 90],
}));
const groups = groupOccurrences([...copies, {...copies[0], id: 'nut', sourceBodyId: 'nut'}]);
assert.equal(groups.size, 2);
assert.deepEqual(groups.get('bolt'), copies);

const geometry = new THREE.BoxGeometry(2, 4, 6);
const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial(), copies.length);
mesh.userData.modelGeometry = true;
const hidden = new Set(['0', '2', '999']);
placeCopies(mesh, copies, hidden);
colorCopies(mesh, copies, '#123456', hidden, '3');
assert.equal(mesh.count, 997);
const matrix = new THREE.Matrix4();
mesh.getMatrixAt(1, matrix);
assert.ok(new THREE.Vector3(1, 0, 0).applyMatrix4(matrix).distanceTo(new THREE.Vector3(30, 1, 0)) < 1e-6);
const color = new THREE.Color();
mesh.getColorAt(0, color);
assert.equal(color.getHexString(), '123456');
mesh.getColorAt(1, color);
assert.equal(color.getHexString(), 'ffbf47');
const box = visibleModelBounds(mesh);
assert.equal(box.min.x, 8);
assert.equal(box.max.x, 9982);
placeCopies(mesh, copies, new Set(copies.map(item => item.id)));
assert.equal(mesh.count, 0);
assert.ok(visibleModelBounds(mesh).isEmpty());
placeCopies(mesh, copies);
assert.equal(mesh.count, 1000);
assert.equal(visibleModelBounds(mesh).max.x, 9992);
assert.ok(mesh.boundingSphere.containsPoint(new THREE.Vector3(9990, 0, 0)));
mesh.dispose();
geometry.dispose();
mesh.material.dispose();
console.log('PASS 1,000 shared copies, compact slots, selection color, hidden bounds and restore');
