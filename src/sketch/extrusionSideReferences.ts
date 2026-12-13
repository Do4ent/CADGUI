import type {ExactModelState, PlanarFaceInspection} from '../kernel/types';
import {inspectExtrusion, type ExtrusionCapResolution} from './extrusionCapReferences';
import {profilePoints, sketchPointToWorld} from './model';
import type {SketchModelState} from './types';

export type ExtrusionSideReference = Readonly<{
  featureId: string;
  sketchId: string;
  startId: string;
  endId: string;
}>;

type SideResolution = ExtrusionCapResolution |
  {status: 'unresolved'; reason: 'missing-edge' | 'missing-side' | 'ambiguous-side'};

/** The two endpoints identify an undirected outer polygon edge. A BREP face
 * index is valid only for the inspected snapshot, never part of the key. */
export async function resolveExtrusionSideReference(
  state: SketchModelState,
  exact: ExactModelState,
  reference: ExtrusionSideReference,
  inspect: (brep: string) => Promise<PlanarFaceInspection>,
): Promise<SideResolution> {
  if (!reference || [reference.featureId, reference.sketchId, reference.startId, reference.endId]
    .some(id => typeof id !== 'string' || !id.trim()) || reference.startId === reference.endId) {
    return {status: 'unresolved', reason: 'invalid-reference'};
  }
  const {featureId, sketchId, startId, endId} = reference;
  const feature = state.extrusions.find(item => item.id === featureId);
  if (!feature) return {status: 'unresolved', reason: 'missing-extrusion'};
  const sketch = state.sketches.find(item => item.id === feature.sketchId);
  if (!sketch) return {status: 'unresolved', reason: 'missing-sketch'};
  if (sketch.id !== sketchId || sketch.geometry || !sketch.closed) {
    return {status: 'unresolved', reason: 'missing-edge'};
  }
  const n = sketch.points.length;
  const i = sketch.points.findIndex(({id}, k) => {
    const next = sketch.points[(k + 1) % n].id;
    return (id === startId && next === endId) || (id === endId && next === startId);
  });
  if (i < 0) return {status: 'unresolved', reason: 'missing-edge'};

  const result = await inspectExtrusion(state, exact, featureId, inspect);
  if (result.status === 'unresolved') return result;
  const {bodyId, faces} = result;
  try {
    const points = profilePoints(sketch);
    const a = points[i], b = points[(i + 1) % n];
    // Signed area in the local sketch basis. Depth reversal changes the
    // cap normals, while the outward direction of each wall stays fixed.
    let area = 0;
    for (let k = 0; k < n; k++) {
      const p = points[k], q = points[(k + 1) % n];
      area += (p[0] - a[0]) * (q[1] - a[1]) - (p[1] - a[1]) * (q[0] - a[0]);
    }
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const scale = Math.sign(area) / Math.hypot(dx, dy);
    const normal = sketchPointToWorld(sketch.plane, [0, 0, 0], [dy * scale, -dx * scale]);
    const origin = sketchPointToWorld(sketch.plane, sketch.origin, a);
    const matches = faces.filter(face =>
      Math.hypot(...normal.map((value, j) => value - face.normal[j])) <= 1e-9 &&
      Math.abs(normal.reduce((sum, value, j) => sum + value * (face.origin[j] - origin[j]), 0)) <= 1e-6);
    if (!matches.length) return {status: 'unresolved', reason: 'missing-side'};
    if (matches.length !== 1) return {status: 'unresolved', reason: 'ambiguous-side'};
    const face = matches[0];
    return {status: 'resolved', bodyId, face: {
      faceIndex: face.faceIndex, normal: [...face.normal], origin: [...face.origin],
    }};
  } catch {
    return {status: 'unresolved', reason: 'invalid-source'};
  }
}
