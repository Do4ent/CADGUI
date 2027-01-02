const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const THREE = require('three');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'),
  {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
).outputText, file);

const {frameAssembly, visibleModelBounds} = require('./cameraFit.ts');
const scene = new THREE.Scene();
const model = new THREE.Group();
model.userData.modelGeometry = true;
model.position.set(440, 310, -310);
model.rotation.z = Math.PI / 2;
model.add(new THREE.Mesh(new THREE.BoxGeometry(180, 120, 6)));
const hidden = new THREE.Group();
hidden.visible = false;
hidden.add(model.clone());
hidden.position.x = -10000;
scene.add(hidden, new THREE.Mesh(new THREE.BoxGeometry(5000, 5000, 5000)));
assert.ok(visibleModelBounds(scene).isEmpty(), 'hidden models and non-model helpers do not affect fitting');
scene.add(model);
const box = visibleModelBounds(scene);
assert.ok(box.getCenter(new THREE.Vector3()).distanceTo(model.position) < 1e-8);
assert.ok(box.getSize(new THREE.Vector3()).distanceTo(new THREE.Vector3(120, 180, 6)) < 1e-8);

for (const camera of [
  new THREE.OrthographicCamera(-440, 440, 157, -157),
  new THREE.OrthographicCamera(-100, 100, 420, -420),
  new THREE.PerspectiveCamera(45, 0.6),
]) {
  for (const eye of [[9, 7, 10], [0, 0, 12], [-12, 0, 0]]) {
    camera.position.set(...eye);
    camera.lookAt(0, 0, 0);
    const orientation = camera.quaternion.clone();
    for (const testBox of [box, box.clone().translate(new THREE.Vector3(-1e5, 5e5, 1e5))]) {
      const center = frameAssembly(camera, testBox);
      assert.ok(camera.quaternion.equals(orientation));
      const projected = center.clone().project(camera);
      assert.ok(Math.hypot(projected.x, projected.y) < 1e-7);
      const radius = testBox.getSize(new THREE.Vector3()).length() / 2;
      const distance = center.distanceTo(camera.position);
      assert.ok(camera.near < distance - radius && camera.far > distance + radius);
      const {min, max} = testBox;
      let extent = 0;
      for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
        const point = new THREE.Vector3(x, y, z).project(camera);
        assert.ok(Math.abs(point.z) < 1);
        extent = Math.max(extent, Math.abs(point.x), Math.abs(point.y));
      }
      assert.ok(extent > 0.4 && extent <= 2 / 3 + 1e-7, String(extent));
    }
  }
}
console.log('PASS translated assembly bounds, hidden branches, camera orientation, aspect and orbit depth');
