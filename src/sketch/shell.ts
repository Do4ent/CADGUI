import type {KernelClient} from '../kernel/client';
import type {ExactModelState, KernelBodyResult} from '../kernel/types';
import {resolveExtrusionCapReference} from './extrusionCapReferences';
import type {ShellFeature, SketchModelState} from './types';

/** A face ordinal only applies to the BREP inspected during this call. */
export async function resolveShell(
  state: SketchModelState, exact: ExactModelState, feature: ShellFeature,
  client: Pick<KernelClient, 'execute' | 'inspectPlanarFaces'>,
): Promise<KernelBodyResult> {
  const {sourceBodyId, role, direction, thickness} = feature;
  const owner = state.extrusions.find(item => item.bodyId === sourceBodyId);
  const source = exact.bodies.find(item => item.id === sourceBodyId);
  if (!owner || !source) throw Error('Исходное выдавливание оболочки отсутствует.');
  if (direction === 'inward' && thickness >= Math.abs(owner.depth)) {
    throw Error('Толщина стенки внутрь должна быть меньше глубины выдавливания.');
  }
  const cap = await resolveExtrusionCapReference(state, exact, {featureId: owner.id, role},
    brep => client.inspectPlanarFaces(brep));
  if (cap.status !== 'resolved') throw Error('Не удалось однозначно определить удаляемую грань оболочки.');
  const result = await client.execute({
    op: 'shell', brep: source.brep, faceIndex: cap.face.faceIndex, direction, thickness,
  });
  if (typeof result === 'string') throw Error('Ядро не вернуло оболочку.');
  return result;
}
