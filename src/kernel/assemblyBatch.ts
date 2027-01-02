import {Color, Euler, Matrix4, Quaternion, Vector3, type InstancedMesh} from 'three';
import type {AssemblyInstance} from '../documents/assemblyInstances';

export function groupOccurrences(instances: readonly AssemblyInstance[]) {
  const groups = new Map<string, AssemblyInstance[]>();
  for (const instance of instances) {
    const group = groups.get(instance.sourceBodyId);
    if (group) group.push(instance);
    else groups.set(instance.sourceBodyId, [instance]);
  }
  return groups;
}

export function occurrenceRotation(instance: AssemblyInstance) {
  const [x,y,z] = instance.rotation;
  const radians = Math.PI / 180;
  return new Quaternion().setFromEuler(new Euler(x*radians, y*radians, z*radians, 'XYZ'));
}

/** Only visible copies occupy GPU slots. A hidden copy must not extend fit bounds. */
export function placeCopies(mesh: InstancedMesh, instances: readonly AssemblyInstance[], hidden?: ReadonlySet<string>) {
  const matrix = new Matrix4();
  const position = new Vector3();
  const scale = new Vector3(1,1,1);
  let count = 0;
  for (const instance of instances) {
    if (hidden?.has(instance.id)) continue;
    matrix.compose(position.fromArray(instance.position), occurrenceRotation(instance), scale);
    mesh.setMatrixAt(count++, matrix);
  }
  mesh.count = count;
  mesh.visible = count > 0;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
}

export function colorCopies(mesh: InstancedMesh, instances: readonly AssemblyInstance[], color: string,
  hidden?: ReadonlySet<string>, selected?: string) {
  const regular = new Color(color);
  const highlight = new Color('#ffbf47');
  let slot = 0;
  for (const instance of instances) {
    if (!hidden?.has(instance.id)) mesh.setColorAt(slot++, instance.id === selected ? highlight : regular);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}
