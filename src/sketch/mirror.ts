import {SKETCH_TEXT_LIMIT as NAME_LIMIT, validateSketchModelState} from './model';
import type {Sketch, SketchConstraint, SketchModelState} from './types';

export type MirrorParams = {axis: 'u' | 'v'; offset: number; name: string};

function reflectedCoordinates(axis: MirrorParams['axis'], offset: number, x: number, y: number) {
  return axis === 'u' ? {x, y: 2 * offset - y} : {x: 2 * offset - x, y};
}

function reflectSketch(sketch: Sketch, axis: MirrorParams['axis'], offset: number): Sketch {
  const constraints = sketch.constraints.map((constraint): SketchConstraint => {
    if (constraint.kind === 'fixed') {
      return {...constraint, ...reflectedCoordinates(axis, offset, constraint.x, constraint.y)};
    }
    if (constraint.kind === 'angle' || (constraint.kind === 'dx' && axis === 'v')
      || (constraint.kind === 'dy' && axis === 'u')) {
      return {...constraint, value: -constraint.value};
    }
    return constraint;
  });
  const points = sketch.points.map(point => ({
    ...point,
    ...reflectedCoordinates(axis, offset, point.x, point.y),
  }));
  const {geometry} = sketch;
  if (geometry?.kind === 'arc') {
    return {...sketch, points, constraints, geometry: {...geometry, ccw: !geometry.ccw}};
  }
  if (geometry?.kind === 'mixed') {
    const segments = geometry.segments.map(segment =>
      segment.kind === 'arc' ? {...segment, ccw: !segment.ccw} : segment);
    return {...sketch, points, constraints, geometry: {...geometry, segments}};
  }
  return {...sketch, points, constraints};
}

/** Append a mirrored snapshot and its independent inner contours. */
export function mirrorSketch(
  state: SketchModelState,
  sourceId: string,
  params: MirrorParams,
  ids: readonly string[],
): SketchModelState {
  const {axis, offset, name} = params;
  if (axis !== 'u' && axis !== 'v') throw new Error('Выберите ось U или V');
  if (!Number.isFinite(offset) || Math.abs(offset) > 1e6) {
    throw new Error('Смещение оси должно быть конечным в пределах ±1000000 мм');
  }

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
  const mirrored: Sketch = {...reflectSketch(source, axis, offset), id, name: copyName};
  if (source.holes) mirrored.holes = newHoleIds;

  const reflectedAxis = axis === 'u'
    ? (source.plane === 'XY' ? 1 : 2)
    : (source.plane === 'YZ' ? 1 : 0);
  const holes = holeIds.map((holeId, index) => {
    // Model validation guarantees that the source's holes are present and coplanar.
    const hole = byId.get(holeId)!;
    const origin: Sketch['origin'] = [...hole.origin];
    const axisOrigin = source.origin[reflectedAxis];
    origin[reflectedAxis] = axisOrigin + 2 * offset - (origin[reflectedAxis] - axisOrigin);
    const baseName = hole.name.trim();
    let holeName: string;
    let serial = 1;
    do {
      const suffix = serial === 1 ? ' (зеркало)' : ` (зеркало ${serial})`;
      holeName = baseName.slice(0, NAME_LIMIT - suffix.length) + suffix;
      serial++;
    } while (usedNames.has(holeName.toLowerCase()));
    usedNames.add(holeName.toLowerCase());
    return {...reflectSketch(hole, axis, 0), id: newHoleIds[index], name: holeName, origin};
  });
  return validateSketchModelState({...model, sketches: [...model.sketches, mirrored, ...holes]});
}
