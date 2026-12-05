const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const THREE = require('three');

const source = fs.readFileSync(require.resolve('./viewportBoxHitTest.ts'), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const selection = { exports: {} };
new Function('require', 'exports', compiled)(require, selection.exports);
const { hitTestViewportBox } = selection.exports;
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-5, 5, 5, -5, .1, 100);
camera.position.z = 10;

function add(id, x, visible = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2));
  mesh.position.x = x;
  mesh.userData.viewportSelectionId = id;
  mesh.visible = visible;
  scene.add(mesh);
  return mesh;
}
add('center', 0);
add('right', 2);
add('hidden', 0, false);
add('behind-camera', 0).position.z = 15;

const drag = (startX, endX, section = 'off', offset = 0) => hitTestViewportBox(
  scene, camera, 100, 100, { start: { x: startX, y: 30 }, end: { x: endX, y: 70 } }, section, offset,
);
assert.deepEqual(drag(35, 65), ['center']);
assert.deepEqual(drag(65, 35), ['center', 'right']);
assert.deepEqual(drag(85, 35, 'YZ', .5), ['center']);
assert.deepEqual(drag(0, 20), []);
console.log('PASS: projected window, crossing, hidden and sectioned component bounds');
