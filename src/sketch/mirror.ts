import {mirrorProfile} from './mirrorGeometry';
import {SKETCH_TEXT_LIMIT as NAME_LIMIT, validateSketchModelState} from './model';
import type {MirrorLink, SketchModelState} from './types';

export type MirrorParams = {axis: 'u' | 'v' | 'line'; offset: number; angle?: number; name: string; linked?: boolean};

/** Append a mirrored profile with optional source links. */
export function mirrorSketch(
  state: SketchModelState,
  sourceId: string,
  params: MirrorParams,
  ids: readonly string[],
): SketchModelState {
  const {axis, offset, name, angle = NaN} = params;
  if (axis !== 'u' && axis !== 'v' && axis !== 'line') throw new Error('Выберите ось U, V или прямую');
  if (!Number.isFinite(offset) || Math.abs(offset) > 1e6) {
    throw new Error('Смещение оси должно быть конечным в пределах ±1000000 мм');
  }
  if (axis === 'line' && (!Number.isFinite(angle) || Math.abs(angle) > 180)) {
    throw new Error('Введите угол прямой от −180 до 180 градусов');
  }
  const link: MirrorLink = {sourceId, axis, offset, ...(axis === 'line' ? {angle} : {})};

  const model = validateSketchModelState(state);
  const byId = new Map(model.sketches.map(sketch => [sketch.id, sketch]));
  const source = byId.get(sourceId);
  if (!source) throw new Error('Исходный эскиз отсутствует');
  const copyName = name.trim();
  if (!copyName || copyName.length > NAME_LIMIT) {
    throw new Error(`Введите имя эскиза длиной от 1 до ${NAME_LIMIT} символов`);
  }
  const usedNames = new Set(model.sketches.map(sketch => sketch.name.trim().toLowerCase()));
  if (usedNames.has(copyName.toLowerCase())) throw new Error('Эскиз с таким именем уже существует');
  usedNames.add(copyName.toLowerCase());
  const holeIds = source.holes ?? [];
  if (ids.length !== holeIds.length + 1 || new Set(ids).size !== ids.length || ids.some(id => byId.has(id))) {
    throw new Error('Нужны новые уникальные ID эскиза и его внутренних контуров');
  }

  const [id, ...newHoleIds] = ids;
  const mirrored = mirrorProfile(source, link, id, copyName, newHoleIds, !!params.linked);
  const holes = holeIds.map((holeId, index) => {
    // Model validation guarantees that the source's holes are present and coplanar.
    const hole = byId.get(holeId)!;
    const baseName = hole.name.trim();
    let holeName: string;
    let serial = 1;
    do {
      const suffix = serial === 1 ? ' (зеркало)' : ` (зеркало ${serial})`;
      holeName = baseName.slice(0, NAME_LIMIT - suffix.length) + suffix;
      serial++;
    } while (usedNames.has(holeName.toLowerCase()));
    usedNames.add(holeName.toLowerCase());
    return mirrorProfile(hole, {...link, sourceId:holeId, ownerId:id}, newHoleIds[index],
      holeName, [], !!params.linked, source);
  });
  return validateSketchModelState({...model, sketches: [...model.sketches, mirrored, ...holes]});
}
