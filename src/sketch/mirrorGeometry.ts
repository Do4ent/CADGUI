import type {MirrorLink, Sketch, SketchConstraint} from './types';

function reflectionNormal(axis: MirrorLink['axis'], angle: number): [number, number] {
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
  sketch: Sketch, axis: MirrorLink['axis'], angle: number, normal: [number, number], offset: number,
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
  const {mirrorLink: _link, geometry, constraintAngle = 0, ...snapshot} = sketch;
  // The V reflection reverses the frame's U direction, so its DX sign changes instead.
  let reflectedAngle = ((axis === 'line' ? 2 * angle : 0) - constraintAngle) % 360;
  if (reflectedAngle <= -180) reflectedAngle += 360;
  if (reflectedAngle > 180) reflectedAngle -= 360;
  const reflected = {
    ...snapshot, points, constraints,
    ...(reflectedAngle !== 0 ? {constraintAngle: reflectedAngle} : {}),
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

export function mirrorProfile(source: Sketch, link: MirrorLink, id: string, name: string,
  holeIds: string[], linked: boolean, outer?: Sketch): Sketch {
  const {axis, angle = 0, offset} = link;
  const normal = reflectionNormal(axis, angle);
  const copy = {...reflectSketch(source, axis, angle, normal, outer ? 0 : offset), id, name};
  if (source.holes) copy.holes = holeIds;
  if (linked) copy.mirrorLink = link;
  if (outer) {
    const u = outer.plane === 'YZ' ? 1 : 0;
    const v = outer.plane === 'XY' ? 1 : 2;
    const origin: Sketch['origin'] = [...source.origin];
    const relative = reflectedCoordinates(normal, offset, origin[u] - outer.origin[u], origin[v] - outer.origin[v]);
    if (normal[0] !== 0) origin[u] = outer.origin[u] + relative.x;
    if (normal[1] !== 0) origin[v] = outer.origin[v] + relative.y;
    copy.origin = origin;
  }
  return copy;
}

// Resolve by stable IDs, including mirrors of mirrors and inner contours.
// Source record order is arbitrary in native files. The model caps the graph at 20 sketches.
export function resolveMirrors(sketches: Sketch[], solve: (value: Sketch) => Sketch): Sketch[] {
  const inputs = new Map(sketches.map(item => [item.id, item]));
  const resolved = new Map<string, Sketch>();
  const visiting = new Set<string>();
  const broken = () => Error('Нарушена связь зеркального эскиза с исходным контуром');
  function visit(id: string): Sketch {
    const cached = resolved.get(id);
    if (cached) return cached;
    if (visiting.has(id)) throw Error('Циклическая связь зеркальных эскизов');
    const item = inputs.get(id);
    if (!item) throw Error('Исходный эскиз зеркальной копии отсутствует');
    visiting.add(id);
    let result = item;
    const link = item.mirrorLink;
    if (link) {
      const source = visit(link.sourceId);
      let outer: Sketch | undefined;
      if (link.ownerId) {
        const owner = inputs.get(link.ownerId);
        const parent = owner?.mirrorLink;
        if (!parent || parent.ownerId || !owner?.holes?.includes(id) ||
            parent.axis !== link.axis || parent.offset !== link.offset || parent.angle !== link.angle) throw broken();
        outer = visit(parent.sourceId);
      }
      const holes = item.holes ?? [];
      if (holes.length !== (source.holes?.length ?? 0)) throw broken();
      for (const [index, holeId] of holes.entries()) {
        const child = inputs.get(holeId)?.mirrorLink;
        if (child?.ownerId !== id || child.sourceId !== source.holes?.[index]) throw broken();
      }
      result = solve(mirrorProfile(source, link, item.id, item.name, holes, true, outer));
    }
    for (const hole of item.holes ?? []) visit(hole);
    visiting.delete(id);
    resolved.set(id, result);
    return result;
  }
  return sketches.map(item => visit(item.id));
}
