import {Box3, Matrix4, Quaternion, Vector3} from 'three';
import {detachAssemblyInstance, resolveAssemblyHierarchy, type AssemblyGroup} from './assemblyHierarchy';
import {MAX_ASSEMBLY_INSTANCES, validateAssemblyInstances, type AssemblyInstance} from './assemblyInstances';
import type {AssemblyMate, AssemblyWorldPose} from './assemblyMates';
import type {KernelBodyResult} from '../kernel/types';

export const MAX_ASSEMBLY_PATTERN_COUNT = 100;

export type PatternParams = {
  sourceId: string;
  axis: 'X' | 'Y' | 'Z';
  count: number;
  step: number;
  prefix: string;
};

/** Append independent occurrences spaced along a world axis, keeping the seed's parent. */
export function linearPattern(
  instances: readonly AssemblyInstance[], groups: readonly AssemblyGroup[], mates: readonly AssemblyMate[],
  params: PatternParams, ids: readonly string[],
): AssemblyInstance[] {
  const {sourceId, axis, count, step} = params;
  const source = instances.find(instance => instance.id === sourceId);
  if (!source) throw Error('Исходное вхождение не найдено');
  if (!Number.isInteger(count) || count < 2 || count > MAX_ASSEMBLY_PATTERN_COUNT) {
    throw Error(`Укажите количество от 2 до ${MAX_ASSEMBLY_PATTERN_COUNT}`);
  }
  if (instances.length + count - 1 > MAX_ASSEMBLY_INSTANCES) {
    throw Error(`Допускается до ${MAX_ASSEMBLY_INSTANCES} вхождений`);
  }
  if (axis !== 'X' && axis !== 'Y' && axis !== 'Z') throw Error('Выберите ось X, Y или Z');
  if (!Number.isFinite(step) || step === 0) throw Error('Укажите ненулевой шаг в миллиметрах');
  const prefix = params.prefix.trim();
  if (!prefix) throw Error('Введите префикс имени');
  if ((prefix + ' ' + count).length > 200) throw Error('Сократите префикс. Имя копии вместе с номером должно содержать не более 200 символов');
  if (ids.length < count - 1) throw Error('Недостаточно идентификаторов для копий');

  const {world} = resolveAssemblyHierarchy(instances, groups, mates);
  const seed = mates.some(mate => mate.followerId === sourceId) ? detachAssemblyInstance(source, world) : source;
  const direction = new Vector3(Number(axis === 'X'), Number(axis === 'Y'), Number(axis === 'Z'));
  if (seed.parentId !== undefined) {
    direction.applyQuaternion(new Quaternion(...world.get(seed.parentId)!.quaternion).invert());
  }
  const names = new Set([...instances, ...groups].map(item => item.name));
  const copies = Array.from({length: count - 1}, (_, index): AssemblyInstance => {
    const name = `${prefix} ${index + 2}`;
    if (names.has(name)) throw Error(`Имя «${name}» уже используется`);
    const position = new Vector3(...seed.position).addScaledVector(direction, step * (index + 1)).toArray();
    return {...seed, id: ids[index], name, position};
  });
  const sourceIds = new Set(instances.map(instance => instance.sourceBodyId));
  const result = validateAssemblyInstances([...instances, ...copies], sourceIds);
  const placed = resolveAssemblyHierarchy(result, groups, mates).world;
  const coordinate = {X: 0, Y: 1, Z: 2}[axis];
  let previous = world.get(sourceId)!.position[coordinate];
  for (const copy of copies) {
    const current = placed.get(copy.id)!.position[coordinate];
    if ((current - previous) * Math.sign(step) <= 0) throw Error('Увеличьте шаг. Положения соседних вхождений неразличимы');
    previous = current;
  }
  return result;
}


export type PatternOverlap = {
  overlappingPairs: number;
  uncheckedPairs: number;
  example?: readonly [string, string];
};

// A small clearance absorbs floating-point error when placing touching boxes.
const overlapToleranceMm = 1e-6;

/** Compare world-space bounding boxes for pairs that include at least one new copy. */
export function assessPatternOverlap(
  instances: readonly AssemblyInstance[], existingCount: number,
  world: ReadonlyMap<string, AssemblyWorldPose>,
  sourceBounds: ReadonlyMap<string, KernelBodyResult['bounds']>,
  candidate?: (copy: AssemblyInstance, other: AssemblyInstance) => void,
  options?: {overlapToleranceMm?: number; includeUnchecked?: boolean},
): PatternOverlap {
  const tolerance = options?.overlapToleranceMm ?? overlapToleranceMm;
  const boxes = instances.map(instance => {
    const bounds = sourceBounds.get(instance.sourceBodyId);
    const pose = world.get(instance.id);
    if (!bounds || !pose || !bounds.every(point => point.every(Number.isFinite))) return undefined;

    const box = new Box3(new Vector3(...bounds[0]), new Vector3(...bounds[1]));
    if (box.isEmpty()) return undefined;
    const transform = new Matrix4().compose(
      new Vector3(...pose.position), new Quaternion(...pose.quaternion), new Vector3(1, 1, 1),
    );
    return box.applyMatrix4(transform);
  });
  const result: PatternOverlap = {overlappingPairs: 0, uncheckedPairs: 0};
  for (let copyIndex = existingCount; copyIndex < instances.length; copyIndex++) {
    for (let otherIndex = 0; otherIndex < copyIndex; otherIndex++) {
      const copyBox = boxes[copyIndex];
      const otherBox = boxes[otherIndex];
      if (!copyBox || !otherBox) {
        result.uncheckedPairs++;
        if (options?.includeUnchecked) candidate?.(instances[copyIndex], instances[otherIndex]);
        continue;
      }

      const overlap = Math.min(
        Math.min(copyBox.max.x, otherBox.max.x) - Math.max(copyBox.min.x, otherBox.min.x),
        Math.min(copyBox.max.y, otherBox.max.y) - Math.max(copyBox.min.y, otherBox.min.y),
        Math.min(copyBox.max.z, otherBox.max.z) - Math.max(copyBox.min.z, otherBox.min.z),
      );
      if (overlap > tolerance) {
        result.overlappingPairs++;
        candidate?.(instances[copyIndex], instances[otherIndex]);
        result.example ??= [instances[copyIndex].name, instances[otherIndex].name];
      }
    }
  }
  return result;
}
