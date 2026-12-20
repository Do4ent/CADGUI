import {MeshBVH} from 'three-mesh-bvh';
import {Mesh, type BufferGeometry, type Intersection, type Plane, type Raycaster} from 'three';
import type {KernelBodyResult} from './types';

const minimumTriangles = 4096;
const attachedTrees = new WeakMap<BufferGeometry, MeshBVH>();
const trees = new WeakMap<object, {tree: MeshBVH; users: number}>();

/** Geometries for the same immutable inspection result share one triangle tree. */
export function attachExactPickBVH(geometry: BufferGeometry, result?: KernelBodyResult): () => void {
  if (attachedTrees.has(geometry) || !geometry.index || geometry.index.count / 3 < minimumTriangles) return () => {};

  const key = result ?? geometry;
  let entry = trees.get(key);
  if (!entry) {
    // The OCCT face ranges refer to the original index order.
    entry = {tree: new MeshBVH(geometry, {indirect: true, setBoundingBox: false}), users: 0};
    trees.set(key, entry);
  }
  const {tree} = entry;
  entry.users++;
  attachedTrees.set(geometry, tree);
  let released = false;

  return () => {
    if (released) return;
    released = true;
    attachedTrees.delete(geometry);
    if (--entry.users === 0) trees.delete(key);
  };
}

/** Retained BVH buffer bytes, excluding the existing geometry and JavaScript object overhead. */
export function exactPickBVHBytes(geometry: BufferGeometry): number {
  const tree = attachedTrees.get(geometry);
  if (!tree) return 0;
  const {roots, indirectBuffer} = MeshBVH.serialize(tree, {cloneBuffers: false});
  return roots.reduce((bytes, root) => bytes + root.byteLength, indirectBuffer?.byteLength ?? 0);
}

function collectHits(mesh: Mesh, raycaster: Raycaster, hits: Intersection[]) {
  const tree = attachedTrees.get(mesh.geometry);
  if (!tree) {
    Mesh.prototype.raycast.call(mesh, raycaster, hits);
    return;
  }

  // A clipped front hit can have a visible hit behind it.
  const firstHitOnly = raycaster.firstHitOnly;
  if (firstHitOnly === true) raycaster.firstHitOnly = false;
  try {
    tree.raycastObject3D(mesh, raycaster, hits);
  } finally {
    if (firstHitOnly === true) raycaster.firstHitOnly = true;
  }
  // Three.js sorts by distance downstream. Preserve native triangle order for ties.
  if (hits.length > 1) hits.sort((a, b) => (a.faceIndex ?? 0) - (b.faceIndex ?? 0));
}

/** Raycast the visible region using the same world-space planes as the viewport material. */
export function visiblePickRaycast(planes: readonly Plane[]): Mesh['raycast'] {
  return function (this: Mesh, raycaster, intersections) {
    const hits: Intersection[] = [];
    collectHits(this, raycaster, hits);
    for (const hit of hits) {
      if (planes.every(plane => plane.distanceToPoint(hit.point) >= 0)) intersections.push(hit);
    }
  };
}
