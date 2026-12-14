import type {KernelClient} from '../kernel/client';
import type {ExactModelState, KernelBodyResult, PlanarFaceInspection} from '../kernel/types';
import {resolveExtrusionCapReference} from './extrusionCapReferences';
import {resolveExtrusionSideReference} from './extrusionSideReferences';
import type {DraftFeature, SketchModelState} from './types';

/** Resolve both named faces on one snapshot. Neither ordinal survives a rebuild. */
export async function resolveDraft(
  state: SketchModelState, exact: ExactModelState, feature: DraftFeature,
  client: Pick<KernelClient, 'execute' | 'inspectPlanarFaces'>,
): Promise<KernelBodyResult> {
  const {sourceBodyId, sketchId, startId, endId, neutralRole, angle} = feature;
  const owner = state.extrusions.find(item => item.bodyId === sourceBodyId);
  const source = exact.bodies.find(item => item.id === sourceBodyId);
  if (!owner || !source) throw Error('Исходное выдавливание уклона отсутствует.');
  let snapshot: Promise<PlanarFaceInspection> | undefined;
  const inspect = (brep: string) => snapshot ??= client.inspectPlanarFaces(brep);
  const side = await resolveExtrusionSideReference(state, exact,
    {featureId: owner.id, sketchId, startId, endId}, inspect);
  if (side.status !== 'resolved') throw Error('Не удалось однозначно определить боковую грань уклона.');
  const cap = await resolveExtrusionCapReference(state, exact, {featureId: owner.id, role: neutralRole}, inspect);
  if (cap.status !== 'resolved') throw Error('Не удалось определить нейтральную грань уклона.');
  const result = await client.execute({
    op: 'draft', brep: source.brep, faceIndex: side.face.faceIndex, neutralFaceIndex: cap.face.faceIndex, angle,
  });
  if (typeof result === 'string') throw Error('Ядро не вернуло результат уклона.');
  return result;
}
