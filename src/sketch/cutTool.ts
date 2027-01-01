import type {ExactModelState, KernelRequest, PlanarFaceInspection, Vec3} from '../kernel/types';
import {resolveExtrusionCapReference} from './extrusionCapReferences';
import {sketchNormal} from './model';
import {sketchRegion} from './region';
import type {Sketch, SketchCut, SketchModelState} from './types';

type InspectPlanarFaces = (brep: string) => Promise<PlanarFaceInspection>;

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

async function resolveCutPlacement(
  state: SketchModelState,
  exact: ExactModelState,
  feature: SketchCut,
  sketch: Sketch,
  inspectPlanarFaces: InspectPlanarFaces,
): Promise<{origin: Vec3; depth: number}> {
  const {targetCap} = feature;
  if (!targetCap) {
    if (feature.throughHole) throw Error('Сквозное отверстие требует опору на грань выдавливания.');
    return {origin: sketch.origin, depth: feature.depth};
  }

  const resolved = await resolveExtrusionCapReference(state, exact, targetCap, inspectPlanarFaces);
  if (resolved.status === 'unresolved') {
    throw new Error(`Не удалось разрешить опорную грань вырезания «${feature.id}» (${resolved.reason})`);
  }
  if (resolved.bodyId !== feature.targetBodyId) {
    throw new Error('Опорная грань не принадлежит исходному телу вырезания');
  }

  const normal = sketchNormal(sketch.plane);
  const offset = dot(normal, resolved.face.origin) - dot(normal, sketch.origin);
  const origin: Vec3 = [
    sketch.origin[0] + normal[0] * offset,
    sketch.origin[1] + normal[1] * offset,
    sketch.origin[2] + normal[2] * offset,
  ];
  // The cap normal points out of the solid. A supported cut extends inward.
  let length = feature.depth;
  if (feature.throughHole) {
    // Rebuild and history replay both use the current stock thickness.
    const extrusion = state.extrusions.find(item => item.id === targetCap.featureId);
    if (!extrusion) throw Error('Не найдено исходное выдавливание отверстия.');
    length = Math.abs(extrusion.depth);
  }
  const depth = -Math.sign(dot(normal, resolved.face.normal)) * length;
  return {origin, depth};
}

// Use the identical profile and signed placement for rebuild and OCCT history replay.
export async function sketchCutTool(
  state: SketchModelState, exact: ExactModelState, feature: SketchCut, inspect: InspectPlanarFaces,
): Promise<Omit<Extract<KernelRequest, {op: 'cut-region'}>, 'target'>> {
  const sketch = state.sketches.find(s => s.id === feature.sketchId);
  if (!sketch) throw Error('Эскиз вырезания отсутствует.');
  const placement = await resolveCutPlacement(state, exact, feature, sketch, inspect);
  return {op: 'cut-region', region: sketchRegion(state, sketch.id), plane: sketch.plane, ...placement,
    ...(feature.counterbore ? {counterbore: feature.counterbore} : {}),
    ...(feature.countersink ? {countersink: feature.countersink} : {})};
}
