import { Quaternion, Vector3 } from 'three';
import type { AnsatzModel, Pose3, SolveEnvelope } from 'ansatz-wasm/types/ansatz';
import { resolveAssemblyHierarchy } from '../../src/documents/assemblyHierarchy';
import type { AssemblyInstance } from '../../src/documents/assemblyInstances';
import { createFixedAssemblyMate, resolveAssemblyPoses, type AssemblyWorldPose } from '../../src/documents/assemblyMates';
import { createDocument, parseDocument, serializeDocument, type CadDocument } from '../../src/documents/documentModel';
import box from '../fixtures/occt-5.15-box.json';

const xyz = ([x, y, z]: readonly [number, number, number]) => ({ x, y, z });

function toAnsatzPose({ position, quaternion: [x, y, z, w] }: AssemblyWorldPose): Pose3 {
  const sine = Math.hypot(x, y, z);
  const scale = sine === 0 ? 0 : 2 * Math.atan2(sine, w) / sine;
  return { translation: xyz(position), rotation: { vector: [x * scale, y * scale, z * scale] } };
}

function fromAnsatzPose({ translation: { x, y, z }, rotation: { vector } }: Pose3): AssemblyWorldPose {
  const axis = new Vector3(...vector);
  const angle = axis.length();
  return {
    position: [x, y, z],
    quaternion: new Quaternion().setFromAxisAngle(axis.normalize(), angle).toArray(),
  };
}

function assemblyPoses(document: CadDocument) {
  const { world } = resolveAssemblyHierarchy(
    document.assemblyInstances ?? [], document.assemblyGroups ?? [], document.assemblyFixedMates ?? [],
  );
  return { leader: world.get('leader')!, follower: world.get('follower')! };
}

export function runRigid(solve: (model: unknown) => SolveEnvelope) {
  const leader: AssemblyInstance = {
    id: 'leader', name: 'Leader', sourceBodyId: box.id, position: [0, 0, 0], rotation: [0, 0, 0],
  };
  const follower: AssemblyInstance = {
    id: 'follower', name: 'Follower', sourceBodyId: box.id, position: [10, 2, -4], rotation: [30, 0, 0],
  };
  const mate = createFixedAssemblyMate([leader, follower], [], leader.id, follower.id);
  const movedLeader: AssemblyInstance = { ...leader, position: [1, 2, 3], rotation: [0, 0, 90] };
  const base = createDocument('rigid');
  const document = {
    ...base,
    exactModel: { ...base.exactModel, bodies: [box] },
    assemblyInstances: [movedLeader, follower],
    assemblyFixedMates: [mate],
  };
  const reopened = parseDocument(serializeDocument(document));
  const legacy = parseDocument(JSON.stringify({
    ...base,
    schemaVersion: 15,
    exactModel: document.exactModel,
    assemblyInstances: [movedLeader, { ...follower, position: [-1, 12, -1], rotation: [0, 30, 90] }],
  }));

  // Use stored placements as the seed, including the follower's pre-move pose.
  const seed = resolveAssemblyPoses(document.assemblyInstances, []);
  const origin = xyz([0, 0, 0]);
  const axis = new Vector3(0, 0, 1);
  const reference = new Vector3(1, 0, 0);
  const relative = new Quaternion(...mate.quaternion);
  // A revolute with zero drive aligns both mate frames and locks the remaining twist.
  const model: AnsatzModel = {
    entities: [leader.id, follower.id].map((id, i) => ({
      id: i + 1, geometry: { type: 'rigid3', pose: toAnsatzPose(seed.get(id)!) },
    })),
    constraints: [
      { id: 1, kind: { type: 'fixed', a: 1 } },
      { id: 2, kind: {
        type: 'revolute', a: 1, b: 2, drive: 0,
        a_axis: { origin: xyz(mate.translation), direction: xyz(axis.clone().applyQuaternion(relative).toArray()) },
        b_axis: { origin, direction: xyz(axis.toArray()) },
        a_ref: xyz(reference.clone().applyQuaternion(relative).toArray()),
        b_ref: xyz(reference.toArray()),
      } },
    ],
  };
  const envelope = solve(model);
  if (!envelope.ok) throw new Error(`Ansatz rigid solve failed (${envelope.error.kind}): ${envelope.error.message}`);
  const { outcome, entities, diagnostics } = envelope.result;
  if (outcome !== 'converged' || diagnostics.conflicts.length > 0) {
    throw new Error(`Ansatz rigid solve returned ${outcome} with ${diagnostics.conflicts.length} conflict groups`);
  }
  const solvedPose = (id: number) => {
    const geometry = entities.find(entity => entity.id === id)?.geometry;
    if (geometry?.type !== 'rigid3') throw new Error(`Ansatz rigid pose missing for entity ${id}`);
    return fromAnsatzPose(geometry.pose);
  };
  return {
    outcome,
    dof: diagnostics.dof_remaining,
    maxResidual: diagnostics.max_residual?.residual ?? null,
    iterations: diagnostics.iterations,
    bendcore: assemblyPoses(document),
    reopened: assemblyPoses(reopened),
    legacy: assemblyPoses(legacy),
    ansatz: { leader: solvedPose(1), follower: solvedPose(2) },
    nativeMateCount: reopened.assemblyFixedMates?.length ?? 0,
    legacyHasMates: Object.hasOwn(legacy, 'assemblyFixedMates'),
  };
}
