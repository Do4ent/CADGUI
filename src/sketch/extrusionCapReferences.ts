import {validateExactModelState} from '../kernel/model';
import type {ExactModelState, PlanarFaceDescriptor, PlanarFaceInspection, Vec3} from '../kernel/types';
import {sketchNormal} from './model';
import type {Sketch, SketchModelState} from './types';

export type ExtrusionCapRole = 'start-cap' | 'end-cap';

export type ExtrusionCapReference = Readonly<{
  featureId: string;
  role: ExtrusionCapRole;
}>;

type ResolutionFailure =
  | 'invalid-reference' | 'missing-extrusion' | 'suppressed' | 'missing-sketch' | 'missing-body'
  | 'invalid-source' | 'inspection-failed' | 'missing-cap' | 'ambiguous-cap';

export type ExtrusionCapResolution =
  | {status: 'resolved'; bodyId: string; face: PlanarFaceDescriptor}
  | {status: 'unresolved'; reason: ResolutionFailure};

const unresolved = (reason: ResolutionFailure): Extract<ExtrusionCapResolution, {status: 'unresolved'}> => ({status: 'unresolved', reason});

const PLANE_TOLERANCE = 1e-6; // mm. Keep below the minimum supported extrusion depth of 1e-5 mm.
const NORMAL_TOLERANCE = 1e-9;

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const finiteVector = (v: unknown): v is Vec3 =>
  Array.isArray(v) && v.length === 3 && Array.from(v).every(Number.isFinite);

/** Resolve a cap against one immutable document snapshot. Native face indices
 * belong to its current BREP and must be resolved again after a rebuild. */
export async function resolveExtrusionCapReference(
  state: SketchModelState,
  exact: ExactModelState,
  reference: ExtrusionCapReference,
  inspect: (brep: string) => Promise<PlanarFaceInspection>,
): Promise<ExtrusionCapResolution> {
  if (!reference || typeof reference.featureId !== 'string' || !reference.featureId.trim() ||
      (reference.role !== 'start-cap' && reference.role !== 'end-cap')) return unresolved('invalid-reference');

  const result = await inspectExtrusion(state, exact, reference.featureId, inspect);
  if (result.status === 'unresolved') return result;
  const {faceIndex, origin, normal} = reference.role === 'start-cap' ? result.start : result.end;
  return {status: 'resolved', bodyId: result.bodyId, face: {faceIndex, origin: [...origin], normal: [...normal]}};
}

export async function inspectExtrusion(
  state: SketchModelState,
  exact: ExactModelState,
  featureId: string,
  inspect: (brep: string) => Promise<PlanarFaceInspection>,
): Promise<
  | {status: 'inspected'; bodyId: string; sketch: Sketch; start: PlanarFaceDescriptor;
     end: PlanarFaceDescriptor; faces: PlanarFaceDescriptor[]}
  | Extract<ExtrusionCapResolution, {status: 'unresolved'}>
> {
  const feature = state.extrusions.find(item => item.id === featureId);
  if (!feature) return unresolved('missing-extrusion');
  if (state.suppressedFeatures?.some(record => record.featureId === featureId)) return unresolved('suppressed');

  const {bodyId, sketchId, depth} = feature;
  const otherOutputs = [...state.extrusions.filter(item => item !== feature), ...(state.revolutions ?? []),
    ...(state.cuts ?? []), ...(state.fusions ?? []), ...(state.bodyBooleans ?? [])];
  if (otherOutputs.some(item => item.id === featureId || item.bodyId === bodyId)) return unresolved('invalid-source');

  const sketches = state.sketches.filter(item => item.id === sketchId);
  if (!sketches.length) return unresolved('missing-sketch');
  const sketch = sketches[0];
  const bodies = exact.bodies.filter(item => item.id === bodyId);
  if (!bodies.length) return unresolved('missing-body');
  if (sketches.length !== 1 || bodies.length !== 1 || !finiteVector(sketch.origin) ||
      !['XY', 'XZ', 'YZ'].includes(sketch.plane) || !Number.isFinite(depth) ||
      Math.abs(depth) < 1e-5 || Math.abs(depth) > 1e6) return unresolved('invalid-source');

  const {brep} = bodies[0];
  try {
    validateExactModelState({...exact, bodies});
  } catch {
    return unresolved('invalid-source');
  }
  const normal = sketchNormal(sketch.plane);
  const startPlane = dot(normal, sketch.origin);
  const endPlane = startPlane + depth;
  const endDirection = Math.sign(depth);
  let result: PlanarFaceInspection;
  try {
    result = await inspect(brep);
  } catch {
    return unresolved('inspection-failed');
  }
  if (result?.kind !== 'planar-faces' || result.brep !== brep || !Array.isArray(result.faces)) {
    return unresolved('inspection-failed');
  }

  // Check both supports. There is no separate provenance field on exact bodies,
  // so a same-ID replacement sharing both supports is indistinguishable here.
  const starts: PlanarFaceDescriptor[] = [];
  const ends: PlanarFaceDescriptor[] = [];
  const indices = new Set<number>();
  for (const face of result.faces) {
    if (!face || !Number.isSafeInteger(face.faceIndex) || face.faceIndex < 0 ||
        indices.has(face.faceIndex) || !finiteVector(face.origin) || !finiteVector(face.normal) ||
        Math.abs(Math.hypot(...face.normal) - 1) > NORMAL_TOLERANCE) return unresolved('inspection-failed');
    indices.add(face.faceIndex);
    const plane = dot(normal, face.origin);
    const direction = dot(normal, face.normal) * endDirection;
    if (Math.abs(plane - startPlane) <= PLANE_TOLERANCE && direction <= -1 + NORMAL_TOLERANCE) starts.push(face);
    if (Math.abs(plane - endPlane) <= PLANE_TOLERANCE && direction >= 1 - NORMAL_TOLERANCE) ends.push(face);
  }
  if (starts.length > 1 || ends.length > 1) return unresolved('ambiguous-cap');
  if (!starts.length || !ends.length) return unresolved('missing-cap');

  return {status: 'inspected', bodyId, sketch, start: starts[0], end: ends[0], faces: result.faces};
}
