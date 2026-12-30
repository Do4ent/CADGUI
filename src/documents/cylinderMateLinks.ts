import type {CylinderFaceDescriptor, ExactBody} from '../kernel/types';
import type {AssemblyInstance} from './assemblyInstances';
import {assertAssemblyPlanarFaceSource, exactBodySnapshotDigest,
  type AssemblyPlanarFaceReference as Reference, type InspectPlanarFaces} from './assemblyFaceReferences';
import type {CoaxialAssemblyMate} from './assemblyMates';
import {coaxialMateTransform} from './coaxialMateTransform';
import type {ChooseSplitFace} from './rebuildPlanarMates';

type Sources = {instances: readonly AssemblyInstance[]; bodies: readonly ExactBody[]};
const identity = {position:[0,0,0], quaternion:[0,0,0,1]} as const;

function source(sources: Sources, id: string) {
  const occurrence = sources.instances.find(item => item.id === id);
  const body = sources.bodies.find(item => item.id === occurrence?.sourceBodyId);
  if (!occurrence || !body) throw Error('Исходное тело цилиндрической грани недоступно.');
  return {body, occurrence};
}

export function cylinderReference(sources: Sources, occurrenceId: string, faceIndex: number): Reference {
  const {body} = source(sources, occurrenceId);
  return {version:1, occurrenceId, sourceBodyId:body.id, snapshotDigest:exactBodySnapshotDigest(body), faceIndex};
}

async function cylinders(body: ExactBody, inspect: InspectPlanarFaces) {
  const catalog = await inspect(body.brep);
  if (catalog.kind !== 'planar-faces' || catalog.brep !== body.brep) throw Error('Устаревший снимок тела.');
  const faces = catalog.cylinders ?? [];
  const seen = new Set<number>();
  for (const face of faces) {
    if (!Number.isSafeInteger(face.faceIndex) || face.faceIndex < 0 || seen.has(face.faceIndex) ||
        !Number.isFinite(face.radius) || face.radius <= 0 || face.origin.length !== 3 ||
        face.direction.length !== 3 || ![...face.direction,...face.origin].every(Number.isFinite) ||
        Math.abs(Math.hypot(...face.direction)-1) > 1e-8) throw Error('Некорректный каталог цилиндрических граней.');
    seen.add(face.faceIndex);
  }
  return faces;
}

function find(faces: readonly CylinderFaceDescriptor[], index: number) {
  const face = faces.find(f => f.faceIndex === index);
  if (!face) throw Error('Цилиндрическая грань не найдена. Последнее положение сохранено.');
  return face;
}

function aligned(mate: CoaxialAssemblyMate, first: CylinderFaceDescriptor, second: CylinderFaceDescriptor) {
  const pose = coaxialMateTransform(identity, {position:mate.translation, quaternion:mate.quaternion}, first, second);
  const near = (a: readonly number[] | undefined, b: readonly number[]) =>
    a?.length === b.length && a.every((v,i) => Math.abs(v-b[i]) <= 1e-7);
  if (!near(mate.coaxialAxis,first.direction) || !near(mate.coaxialPivot,first.origin) ||
      !near(mate.translation,pose.translation) || !near(mate.quaternion,pose.quaternion)) {
    throw Error('Сопряжение не соответствует цилиндрическим граням.');
  }
}

/** Never use a face ordinal from a different BREP. Verify both old axes before rebinding. */
export async function updateCylinderMate(mate: CoaxialAssemblyMate, old: Sources, next: Sources,
  inspect: InspectPlanarFaces, choose?: ChooseSplitFace): Promise<CoaxialAssemblyMate> {
  const refs = mate.cylinderFaces;
  if (!refs) return mate;
  async function previous(ref: Reference, id: string) {
    if (ref.occurrenceId !== id) throw Error('Грань принадлежит другому вхождению.');
    assertAssemblyPlanarFaceSource(old,ref,'cylindrical');
    const faces = await cylinders(source(old,id).body,inspect);
    return {faces, face:find(faces,ref.faceIndex)};
  }
  const a = await previous(refs.leader,mate.leaderId);
  const b = await previous(refs.follower,mate.followerId);
  aligned(mate,a.face,b.face);
  async function resolve(ref: Reference, before: typeof a, partner: string) {
    const {body,occurrence} = source(next,ref.occurrenceId);
    if (body.id !== ref.sourceBodyId) throw Error('Изменён источник вхождения.');
    if (exactBodySnapshotDigest(body) === ref.snapshotDigest) return before.face;
    const faces = await cylinders(body,inspect);
    if (faces.length === 0) throw Error('После перестроения нет цилиндрических граней. Изменение отменено.');
    if (before.faces.length === 1 && faces.length === 1) return faces[0];
    if (!choose) throw Error('Неоднозначная цилиндрическая грань. Требуется ручная замена.');
    const index = await choose({occurrence:occurrence.name, partner:source(next,partner).occurrence.name,
      body:body.name, originalIndex:ref.faceIndex, faces:[], cylinders:faces});
    return find(faces,index);
  }
  const first = await resolve(refs.leader,a,mate.followerId);
  const second = await resolve(refs.follower,b,mate.leaderId);
  if (first === a.face && second === b.face) return mate;
  const pose = coaxialMateTransform(identity,{position:mate.translation,quaternion:mate.quaternion},first,second);
  const result: CoaxialAssemblyMate = {...mate,...pose,coaxialAxis:[...first.direction],coaxialPivot:[...first.origin],
    cylinderFaces:{leader:cylinderReference(next,mate.leaderId,first.faceIndex),
      follower:cylinderReference(next,mate.followerId,second.faceIndex)}};
  aligned(result,first,second);
  return result;
}
