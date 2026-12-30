import {updateCylinderMate} from './cylinderMateLinks';
import type {KernelClient} from '../kernel/client';
import type {ExactModelState, CylinderFaceDescriptor, PlanarFaceInspection, PlanarFaceDescriptor} from '../kernel/types';
import type {SketchModelState} from '../sketch/types';
import {rebindPlanarFace} from '../sketch/rebindPlanarFace';
import {assertAssemblyPlanarFaceSource, captureAssemblyPlanarFaceReference,
  resolveAssemblyPlanarFaceReference, type AssemblyPlanarFaceReference} from './assemblyFaceReferences';
import type {AssemblyMate} from './assemblyMates';
import type {CadDocument} from './documentModel';
import {planarMateTransform, planarMateTransformMatches} from './planarMateTransform';

export interface SplitFaceRequest {
  occurrence: string;
  partner: string;
  body: string;
  originalIndex: number;
  cylinders?: readonly CylinderFaceDescriptor[];
  faces: readonly PlanarFaceDescriptor[];
}
export type ChooseSplitFace = (request: SplitFaceRequest) => Promise<number>;

type Client = Pick<KernelClient, 'inspectPlanarFaces' | 'inspectBooleanTopology'>;

/** Stage every affected pair before publishing any part of the new scene. */
export async function rebuildPlanarMates(
  doc: CadDocument, sketch: SketchModelState, exact: ExactModelState, mates: AssemblyMate[], kernel: Client,
  choose?: ChooseSplitFace,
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
  async function plane(ref: AssemblyPlanarFaceReference, partnerId: string) {
    assertAssemblyPlanarFaceSource(old, ref);
    let reference = ref;
    if (changed(ref)) {
      // Cache only automatic matches. Each mate may need a different fragment.
      const key = JSON.stringify([ref.sourceBodyId, ref.faceIndex]);
      let index = indices.get(key);
      if (index === undefined) {
        let manual = false;
        index = await rebindPlanarFace(doc.sketchModel, doc.exactModel, sketch, exact,
          ref.sourceBodyId, ref.faceIndex, client, choose && (faces => {
            manual = true;
            return choose({
              partner: instances.find(i => i.id === partnerId)?.name ?? partnerId,
              occurrence: instances.find(i => i.id === ref.occurrenceId)?.name ?? ref.occurrenceId,
              body: next.bodies.find(b => b.id === ref.sourceBodyId)?.name ?? ref.sourceBodyId,
              originalIndex: ref.faceIndex, faces,
            });
          }));
        if (!manual) indices.set(key, index);
      }
      reference = await captureAssemblyPlanarFaceReference(next, ref.occurrenceId, index, client.inspectPlanarFaces);
    }
    const resolved = await resolveAssemblyPlanarFaceReference(next, reference, client.inspectPlanarFaces);
    if (resolved.status !== 'resolved') throw Error('Не удалось восстановить плоскую грань сопряжения.');
    return {reference, face: resolved.face};
  }

  const result: AssemblyMate[] = [];
  for (const mate of mates) {
    if ('coaxial' in mate && mate.cylinderFaces &&
        (changed(mate.cylinderFaces.leader) || changed(mate.cylinderFaces.follower))) {
      result.push(await updateCylinderMate(mate, old, next, client.inspectPlanarFaces, choose));
      continue;
    }
    if (!('leaderFace' in mate) || (!changed(mate.leaderFace) && !changed(mate.followerFace))) {
      result.push(mate);
      continue;
    }
    const leader = await plane(mate.leaderFace, mate.followerId);
    const follower = await plane(mate.followerFace, mate.leaderId);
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
