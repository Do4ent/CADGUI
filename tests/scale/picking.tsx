import {BoxGeometry, DoubleSide, Mesh, MeshBasicMaterial, Plane, Raycaster, Vector3} from 'three';
import {attachExactPickBVH, exactPickBVHBytes, visiblePickRaycast} from '../../src/kernel/exactPickRaycast';

// A shared, indexed mesh at 64 distinct placements. A world-space section
// hides each front wall so the back wall must still be reachable.
const geometry = new BoxGeometry(2, 2, 2, 32, 32, 32);
geometry.clearGroups();
const material = new MeshBasicMaterial({side: DoubleSide});
const instances = Array.from({length:64}, (_, i) => {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(4 * (i % 8), 4 * Math.floor(i / 8), 0);
  mesh.rotation.z = i * 0.02;
  mesh.updateMatrixWorld();
  return mesh;
});
const plane = new Plane(new Vector3(0, 0, -1), 0);
const ray = new Raycaster();
const origins = instances.map(m => m.position.clone().add(new Vector3(0.135, -0.212, 4)));
function sample(filterNative = true) {
  const start = performance.now();
  const picks = origins.map(origin => {
    ray.set(origin, new Vector3(0, 0, -1));
    const hits = ray.intersectObjects(instances, false);
    const hit = filterNative ? hits.find(h => plane.distanceToPoint(h.point) >= 0) : hits[0];
    if (!hit || hit.point.z > -0.99) throw Error('Missing rear face');
    return [hit.object.id, hit.faceIndex];
  });
  return {ms: performance.now() - start, picks};
}
sample();
const native = sample();
const start = performance.now();
const release = attachExactPickBVH(geometry);
const buildMs = performance.now() - start;
const bytes = exactPickBVHBytes(geometry);
for (const mesh of instances) mesh.raycast = visiblePickRaycast([plane]);
ray.firstHitOnly = true;
sample(false);
const accelerated = sample(false);
release();
Object.assign(window, {measurement: {
  native, accelerated, buildMs, bytes, remaining: exactPickBVHBytes(geometry),
  triangles: geometry.index!.count / 3, firstHitOnly: ray.firstHitOnly,
}});
geometry.dispose();
material.dispose();
