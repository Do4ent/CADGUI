import {SKETCH_TEXT_LIMIT as NAME_LIMIT, validateSketchModelState} from './model';
import type {Sketch, SketchConstraint, SketchModelState} from './types';

export type MirrorParams = {axis: 'u' | 'v' | 'line'; offset: number; angle?: number; name: string};

function reflectionNormal(axis: MirrorParams['axis'], angle: number): [number, number] {
  if (axis === 'u') return [0, 1];
  if (axis === 'v' || angle === -90) return [1, 0];
  if (angle === 0) return [0, 1];
  if (angle === 90) return [-1, 0];
  if (Math.abs(angle) === 180) return [0, -1];
  const radians = angle * Math.PI / 180;
  return [-Math.sin(radians), Math.cos(radians)];
}

function reflectedCoordinates(normal: [number, number], offset: number, x: number, y: number) {
  const [nx, ny] = normal;
  if (nx === 0) return {x, y: 2 * offset * ny - y};
  if (ny === 0) return {x: 2 * offset * nx - x, y};
  const twiceDistance = 2 * (nx * x + ny * y - offset);
  return {x: x - twiceDistance * nx, y: y - twiceDistance * ny};
}

function reflectSketch(
  sketch: Sketch, axis: MirrorParams['axis'], angle: number, normal: [number, number], offset: number,
): Sketch {
  const constraints = sketch.constraints.map((constraint): SketchConstraint => {
    if (constraint.kind === 'fixed') {
      return {...constraint, ...reflectedCoordinates(normal, offset, constraint.x, constraint.y)};
    }
    if (constraint.kind === 'angle' || (constraint.kind === 'dx' && axis === 'v')
      || (constraint.kind === 'dy' && axis !== 'v')) {
      return {...constraint, value: -constraint.value};
    }
    return constraint;
  });
  const points = sketch.points.map(point => ({
    ...point,
    ...reflectedCoordinates(normal, offset, point.x, point.y),
  }));
  const {geometry, constraintAngle = 0, ...snapshot} = sketch;
  // The V reflection reverses the frame's U direction, so its DX sign changes instead.
  let reflectedAngle = ((axis === 'line' ? 2 * angle : 0) - constraintAngle) % 360;
  if (reflectedAngle <= -180) reflectedAngle += 360;
  if (reflectedAngle > 180) reflectedAngle -= 360;
  const reflected = {
    ...snapshot, points, constraints,
    ...(Math.abs(reflectedAngle) > 1e-12 ? {constraintAngle: reflectedAngle} : {}),
  };
  if (geometry?.kind === 'arc') {
    return {...reflected, geometry: {...geometry, ccw: !geometry.ccw}};
  }
  if (geometry?.kind === 'mixed') {
    const segments = geometry.segments.map(segment =>
      segment.kind === 'arc' ? {...segment, ccw: !segment.ccw} : segment);
    return {...reflected, geometry: {...geometry, segments}};
  }
  return {...reflected, ...(geometry ? {geometry} : {})};
}

/** Append a mirrored snapshot and its independent inner contours. */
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
  const normal = reflectionNormal(axis, angle);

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
  const mirrored: Sketch = {...reflectSketch(source, axis, angle, normal, offset), id, name: copyName};
  if (source.holes) mirrored.holes = newHoleIds;

  const u = source.plane === 'YZ' ? 1 : 0;
  const v = source.plane === 'XY' ? 1 : 2;
  const holes = holeIds.map((holeId, index) => {
    // Model validation guarantees that the source's holes are present and coplanar.
    const hole = byId.get(holeId)!;
    const origin: Sketch['origin'] = [...hole.origin];
    const reflectedOrigin = reflectedCoordinates(
      normal, offset, origin[u] - source.origin[u], origin[v] - source.origin[v],
    );
    if (normal[0] !== 0) origin[u] = source.origin[u] + reflectedOrigin.x;
    if (normal[1] !== 0) origin[v] = source.origin[v] + reflectedOrigin.y;
    const baseName = hole.name.trim();
    let holeName: string;
    let serial = 1;
    do {
      const suffix = serial === 1 ? ' (зеркало)' : ` (зеркало ${serial})`;
      holeName = baseName.slice(0, NAME_LIMIT - suffix.length) + suffix;
      serial++;
    } while (usedNames.has(holeName.toLowerCase()));
    usedNames.add(holeName.toLowerCase());
    return {...reflectSketch(hole, axis, angle, normal, 0), id: newHoleIds[index], name: holeName, origin};
  });
  return validateSketchModelState({...model, sketches: [...model.sketches, mirrored, ...holes]});
}
