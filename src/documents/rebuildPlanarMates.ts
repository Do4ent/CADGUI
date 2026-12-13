import type {KernelClient} from '../kernel/client';
import type {ExactModelState, PlanarFaceInspection} from '../kernel/types';
import type {SketchModelState} from '../sketch/types';
import {rebindPlanarFace} from '../sketch/rebindPlanarFace';
import {assertAssemblyPlanarFaceSource, captureAssemblyPlanarFaceReference,
  resolveAssemblyPlanarFaceReference, type AssemblyPlanarFaceReference} from './assemblyFaceReferences';
import type {AssemblyMate} from './assemblyMates';
import type {CadDocument} from './documentModel';
import {planarMateTransform, planarMateTransformMatches} from './planarMateTransform';

type Client = Pick<KernelClient, 'inspectPlanarFaces' | 'inspectBooleanTopology'>;

/** Stage every affected pair before publishing any part of the new scene. */
export async function rebuildPlanarMates(
  doc: CadDocument, sketch: SketchModelState, exact: ExactModelState, mates: AssemblyMate[], kernel: Client,
): Promise<AssemblyMate[]> {
  const instances = doc.assemblyInstances ?? [];
  const old = {instances, bodies: doc.exactModel.bodies};
  const next = {instances, bodies: exact.bodies};
  const inspections = new Map<string, Promise<PlanarFaceInspection>>();
  const client: Client = {
    inspectBooleanTopology: request => kernel.inspectBooleanTopology(request),
    inspectPlanarFaces(brep) {
      let pending = inspections.get(brep);
      if (!pending) {
        pending = kernel.inspectPlanarFaces(brep);
        inspections.set(brep, pending);
      }
      return pending;
    },
  };
  const indices = new Map<string, number>();
  const changed = (ref: AssemblyPlanarFaceReference) =>
    old.bodies.find(b => b.id === ref.sourceBodyId)?.brep !== next.bodies.find(b => b.id === ref.sourceBodyId)?.brep;
  async function plane(ref: AssemblyPlanarFaceReference) {
    assertAssemblyPlanarFaceSource(old, ref);
    let reference = ref;
    if (changed(ref)) {
      const key = JSON.stringify([ref.sourceBodyId, ref.faceIndex]);
      let index = indices.get(key);
      if (index === undefined) {
        index = await rebindPlanarFace(doc.sketchModel, doc.exactModel, sketch, exact,
          ref.sourceBodyId, ref.faceIndex, client);
        indices.set(key, index);
      }
      reference = await captureAssemblyPlanarFaceReference(next, ref.occurrenceId, index, client.inspectPlanarFaces);
    }
    const resolved = await resolveAssemblyPlanarFaceReference(next, reference, client.inspectPlanarFaces);
    if (resolved.status !== 'resolved') throw Error('Не удалось восстановить плоскую грань сопряжения.');
    return {reference, face: resolved.face};
  }

  const result: AssemblyMate[] = [];
  for (const mate of mates) {
    if (!('leaderFace' in mate) || (!changed(mate.leaderFace) && !changed(mate.followerFace))) {
      result.push(mate);
      continue;
    }
    const leader = await plane(mate.leaderFace);
    const follower = await plane(mate.followerFace);
    // The saved pose is already relative to the leader, even across subassemblies.
    const pose = planarMateTransform({position: [0,0,0], quaternion: [0,0,0,1]},
      {position: mate.translation, quaternion: mate.quaternion}, leader.face, follower.face);
    if (!planarMateTransformMatches(pose, leader.face, follower.face)) {
      throw Error('После перестроения плоскости сопряжения не совпадают.');
    }
    result.push({...mate, leaderFace: leader.reference, followerFace: follower.reference,
      translation: pose.position, quaternion: pose.quaternion});
  }
  return result;
}
