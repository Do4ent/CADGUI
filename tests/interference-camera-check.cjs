const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const {OrthographicCamera, PerspectiveCamera, Vector3} = require('three');

require.extensions['.ts'] = require.extensions['.tsx'] = (module, filename) => {
  const {outputText} = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX},
  });
  module._compile(outputText, filename);
};
const {frameInterference} = require('../src/kernel/InterferencePreview.tsx');

const worldBounds = [[-152, 72, 301], [-121, 72.3, 312]];
for (const camera of [
  new OrthographicCamera(-150, 150, 300, -300, 10, 100),
  new PerspectiveCamera(55, .5, 10, 100),
]) {
  camera.position.set(12, 14, 18);
  camera.lookAt(0, 0, 0);
  camera.zoom = 2;
  const orientation = camera.quaternion.clone();
  const center = frameInterference(camera, worldBounds);

  assert.deepEqual(center.toArray(), [-136.5, 72.15, 306.5]);
  assert.ok(camera.quaternion.equals(orientation));
  assert.ok(center.clone().project(camera).setZ(0).length() < 1e-8);
  let largestProjection = 0;
  const [min, max] = worldBounds;
  for (const x of [min[0], max[0]]) {
    for (const y of [min[1], max[1]]) {
      for (const z of [min[2], max[2]]) {
        const projected = new Vector3(x, y, z).project(camera);
        assert.ok(Math.abs(projected.z) < 1);
        largestProjection = Math.max(largestProjection, Math.abs(projected.x), Math.abs(projected.y));
      }
    }
  }
  assert.ok(largestProjection > .7 && largestProjection < .85, 'the complete overlap should fill most of the view');
}
console.log('Interference camera framing passed for orthographic and perspective views.');
