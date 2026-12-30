import {Quaternion, Vector3} from 'three';
import {detachAssemblyInstance, resolveAssemblyHierarchy, type AssemblyGroup} from './assemblyHierarchy';
import {validateAssemblyInstances, type AssemblyInstance} from './assemblyInstances';
import type {AssemblyMate} from './assemblyMates';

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
  if (!Number.isInteger(count) || count < 2 || count > 100) throw Error('Укажите количество от 2 до 100');
  if (instances.length + count - 1 > 100) throw Error('Допускается до 100 вхождений');
  if (axis !== 'X' && axis !== 'Y' && axis !== 'Z') throw Error('Выберите ось X, Y или Z');
  if (!Number.isFinite(step) || step === 0) throw Error('Укажите ненулевой шаг в миллиметрах');
  const prefix = params.prefix.trim();
  if (!prefix) throw Error('Введите префикс имени');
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
  resolveAssemblyHierarchy(result, groups, mates);
  return result;
}
