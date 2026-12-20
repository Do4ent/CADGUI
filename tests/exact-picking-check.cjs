const assert = require('node:assert/strict');
const fs = require('node:fs');
const {performance} = require('node:perf_hooks');
const ts = require('typescript');
const THREE = require('three');

require.extensions['.ts'] = (module, filename) => {
  const {outputText} = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
  });
  module._compile(outputText, filename);
};
const {attachExactPickBVH, exactPickBVHBytes, visiblePickRaycast} = require('../src/kernel/exactPickRaycast.ts');

function geometryFor(mesh) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(mesh.normals, 3));
  geometry.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function timing(rays, mesh) {
  const batchSize = 12;
  for (const ray of rays) ray.intersectObject(mesh, false);
  const samples = [];
  for (let batch = 0; batch < batchSize; batch++) {
    for (const ray of rays) {
      const start = performance.now();
      ray.intersectObject(mesh, false);
      samples.push(performance.now() - start);
    }
  }
  samples.sort((a, b) => a - b);
  return {p50Ms: +samples[Math.floor(samples.length * .50)].toFixed(4),
    p95Ms: +samples[Math.floor(samples.length * .95)].toFixed(4)};
}

function checkMesh(label, mesh) {
  const baselineGeometry = geometryFor(mesh);
  const acceleratedGeometry = geometryFor(mesh);
  const occurrenceGeometry = geometryFor(mesh);
  const material = new THREE.MeshBasicMaterial({side: THREE.DoubleSide});
  const baseline = new THREE.Mesh(baselineGeometry, material);
  const accelerated = new THREE.Mesh(acceleratedGeometry, material);
  const occurrence = new THREE.Mesh(occurrenceGeometry, material);
  for (const object of [baseline, accelerated, occurrence]) {
    object.position.set(6, -7, 11);
    object.rotation.set(.2, -.3, .4);
    object.updateMatrixWorld();
  }
  const toWorld = accelerated.matrixWorld;
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0).applyMatrix4(toWorld);
  const raycast = visiblePickRaycast([plane]);
  baseline.raycast = accelerated.raycast = occurrence.raycast = raycast;

  const rays = Array.from({length: 32}, (_, i) => new THREE.Raycaster(
    new THREE.Vector3(35 + (i % 8) * 1.7, 1.3 + Math.floor(i / 8) * 2.2, 40).applyMatrix4(toWorld),
    new THREE.Vector3(0, 0, -1).transformDirection(toWorld),
    i % 4 === 3 ? 45 : 0,
    i % 4 === 2 ? 61 : 100,
  ));
  const originalIndex = mesh.indices.slice();
  const result = {mesh};
  const started = performance.now();
  const release = attachExactPickBVH(acceleratedGeometry, result);
  const buildMs = +(performance.now() - started).toFixed(3);
  const retainedBytes = exactPickBVHBytes(acceleratedGeometry);
  assert.ok(retainedBytes > 0);
  const releaseOccurrence = attachExactPickBVH(occurrenceGeometry, result);
  assert.equal(exactPickBVHBytes(occurrenceGeometry), retainedBytes);
  assert.equal(acceleratedGeometry.index.array, mesh.indices);
  assert.deepEqual(mesh.indices, originalIndex);

  for (const ray of rays) {
    ray.firstHitOnly = true;
    const unfiltered = [];
    THREE.Mesh.prototype.raycast.call(baseline, ray, unfiltered);
    const expected = unfiltered.filter(hit => plane.distanceToPoint(hit.point) >= 0)
      .sort((a, b) => a.distance - b.distance);
    if (ray.near === 0) assert.ok(unfiltered.some(hit => plane.distanceToPoint(hit.point) < 0));
    assert.ok(expected.length > 0);
    const actual = ray.intersectObject(accelerated, false);
    assert.equal(ray.firstHitOnly, true);
    assert.deepEqual(actual.map(hit => hit.faceIndex), expected.map(hit => hit.faceIndex));
    for (const [index, hit] of actual.entries()) {
      assert.equal(hit.object, accelerated);
      assert.ok(hit.point.distanceTo(expected[index].point) < 1e-8);
      assert.deepEqual([hit.face.a, hit.face.b, hit.face.c],
        Array.from(originalIndex.subarray(hit.faceIndex * 3, hit.faceIndex * 3 + 3)));
    }
    const previousHit = {point: plane.coplanarPoint(new THREE.Vector3()).addScaledVector(plane.normal, -1)};
    const accumulated = [previousHit];
    raycast.call(accelerated, ray, accumulated);
    assert.equal(accumulated[0], previousHit);
    assert.equal(accumulated.length, expected.length + 1);
    delete ray.firstHitOnly;
  }

  console.log(JSON.stringify({model: label, triangles: mesh.indices.length / 3, buildMs,
    retainedBytes, baseline: timing(rays, baseline), bvh: timing(rays, accelerated)}));

  release();
  release();
  assert.equal(exactPickBVHBytes(acceleratedGeometry), 0);
  assert.equal(exactPickBVHBytes(occurrenceGeometry), retainedBytes);
  assert.deepEqual(rays[0].intersectObject(occurrence, false).map(hit => hit.faceIndex),
    rays[0].intersectObject(baseline, false).map(hit => hit.faceIndex));
  assert.deepEqual(rays[0].intersectObject(accelerated, false).map(hit => hit.faceIndex),
    rays[0].intersectObject(baseline, false).map(hit => hit.faceIndex));
  releaseOccurrence();
  assert.equal(exactPickBVHBytes(occurrenceGeometry), 0);
  const releaseReplacement = attachExactPickBVH(occurrenceGeometry, result);
  assert.equal(exactPickBVHBytes(occurrenceGeometry), retainedBytes);
  releaseReplacement();
  baselineGeometry.dispose();
  acceleratedGeometry.dispose();
  occurrenceGeometry.dispose();
  material.dispose();
}

async function main() {
  const small = new THREE.BoxGeometry(1, 1, 1);
  const releaseSmall = attachExactPickBVH(small);
  assert.equal(exactPickBVHBytes(small), 0);
  releaseSmall();
  small.dispose();

  const {OcctKernel} = await import('occt-wasm');
  const kernel = await OcctKernel.init();
  const torus = kernel.makeTorus(40, 12);
  const compoundTorus = kernel.makeTorus(40, 12);
  const box = kernel.makeBox(20, 15, 10);
  const translatedBox = kernel.translate(box, 30, 0, -25);
  const compound = kernel.makeCompound([compoundTorus, translatedBox]);
  try {
    checkMesh('OCCT torus', kernel.meshShape(torus, {linearDeflection: .05, angularDeflection: .2}));
    checkMesh('OCCT torus and box compound',
      kernel.meshShape(compound, {linearDeflection: .05, angularDeflection: .1}));
  } finally {
    for (const handle of [compound, translatedBox, box, compoundTorus, torus]) kernel.release(handle);
  }
  console.log('PASS original triangle indices, world-space clipping, all visible hits, and BVH lifetime');
}
main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
