import type {BooleanTopologyEntry, ExactModelState, PlanarFaceInspection} from '../kernel/types';
import {inspectExtrusion} from './extrusionCapReferences';
import {resolveExtrusionSideReference} from './extrusionSideReferences';
import type {SketchModelState} from './types';

type Name = {key: string; label: string};
type Inspect = (brep: string) => Promise<PlanarFaceInspection>;

/** Only assign an edge key when exactly one edge belongs to the two named
 * faces. Other rows still expose their current snapshot positions. */
export async function booleanSourceNames(
  state: SketchModelState, exact: ExactModelState, operand: 'a' | 'b', bodyId: string,
  entries: BooleanTopologyEntry[], inspect: Inspect,
): Promise<Map<BooleanTopologyEntry, Name>> {
  const faces = await extrusionFaceNames(state, exact, bodyId, inspect);
  return namedTopologyEntries(entries, operand, faces);
}

/** Shared semantic keys for direct edges and Boolean lineage. */
export async function extrusionFaceNames(
  state: SketchModelState, exact: ExactModelState, bodyId: string, inspect: Inspect,
): Promise<Map<number, Name | null>> {
  const faces = new Map<number, Name | null>();
  const root = state.extrusions.find(feature => feature.bodyId === bodyId);
  if (!root) return faces;
  // All semantic lookups share a single catalog for this exact input BREP.
  let catalog: Promise<PlanarFaceInspection> | undefined;
  const cached: Inspect = brep => catalog ??= inspect(brep);
  const extrusion = await inspectExtrusion(state, exact, root.id, cached);
  if (extrusion.status !== 'inspected') return faces;

  const {sketch, start, end} = extrusion;
  function nameFace(index: number, label: string, ...parts: string[]) {
    const key = JSON.stringify([root!.id, sketch.id, ...parts]);
    faces.set(index, faces.has(index) ? null : {key, label});
  }
  nameFace(start.faceIndex, 'Начальная грань', 'start-cap');
  nameFace(end.faceIndex, 'Конечная грань', 'end-cap');
  if (!sketch.geometry && sketch.closed) {
    for (const [i, point] of sketch.points.entries()) {
      const startId = point.id, endId = sketch.points[(i + 1) % sketch.points.length].id;
      const side = await resolveExtrusionSideReference(state, exact, {
        featureId: root.id, sketchId: sketch.id, startId, endId,
      }, cached);
      if (side.status === 'resolved') {
        nameFace(side.face.faceIndex, startId + ' → ' + endId, 'side', ...[startId, endId].sort());
      }
    }
  }

  return faces;
}

/** A face pair identifies an edge only if it occurs once on this operand. */
export function namedTopologyEntries(
  entries: BooleanTopologyEntry[], operand: 'a' | 'b', faces: ReadonlyMap<number, Name | null>,
): Map<BooleanTopologyEntry, Name> {
  const names = new Map<BooleanTopologyEntry, Name>();
  const addEdge = uniqueEdgeNamer(names);
  for (const entry of entries) {
    if (entry.operand !== operand) continue;
    if (entry.kind === 'face') {
      const name = faces.get(entry.index);
      if (name) names.set(entry, name);
    } else if (entry.adjacentFaces?.length === 2) {
      const [a, b] = entry.adjacentFaces.map(index => faces.get(index));
      if (a && b) addEdge(entry, a, b);
    }
  }
  return names;
}

/** Keep a pair ambiguous even when a third edge shares both faces. */
export function uniqueEdgeNamer<T extends number | BooleanTopologyEntry>(names: Map<T, Name>) {
  const edges = new Map<string, T | null>();
  return (entry: T, a: Name, b: Name) => {
    if (a.key === b.key) return;
    const key = JSON.stringify([a.key, b.key].sort());
    const previous = edges.get(key);
    if (previous !== undefined) {
      if (previous !== null) names.delete(previous);
      edges.set(key, null);
    } else {
      edges.set(key, entry);
      names.set(entry, {key, label: a.label + ' / ' + b.label});
    }
  };
}
