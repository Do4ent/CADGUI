import type {OcctKernel, ShapeHandle} from 'occt-wasm';
import {validateSheet} from './sheetParameters';
import {routeSegments, type PlanarTubeRoute, type RouteSegment} from './tubeSweep';

export const MAX_STRIP_BENDS = 16;

export type StripParameters = {
  width: number;
  thickness: number;
  inlet: number;
  kFactor: number;
  /** Inside radius, signed turn in degrees, and tangent length after each bend. */
  bends: {radius: number; angle: number; straight: number}[];
  flat: boolean;
};

function record<K extends string>(value: unknown, keys: readonly K[]): Record<K, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Reflect.ownKeys(value).length !== keys.length || keys.some(key => !Object.hasOwn(value, key))) {
    throw Error('Проверьте параметры листовой полосы');
  }
  return value as Record<K, unknown>;
}

export function validateStrip(input: unknown): StripParameters {
  const {width, thickness, inlet, kFactor, bends, flat} = record(input, [
    'width', 'thickness', 'inlet', 'kFactor', 'bends', 'flat',
  ]);
  if (typeof flat !== 'boolean') throw Error('Укажите состояние листовой полосы');
  if (!Array.isArray(bends) || bends.length < 1 || bends.length > MAX_STRIP_BENDS) {
    throw Error(`Листовая полоса должна содержать от 1 до ${MAX_STRIP_BENDS} сгибов`);
  }
  const validatedBends = Array.from(bends, bend => {
    const {radius, angle, straight} = record(bend, ['radius', 'angle', 'straight']);
    if (typeof angle !== 'number') throw Error('Недопустимый угол сгиба');
    const sheet = validateSheet({width, thickness, inlet, kFactor, radius, angle: Math.abs(angle), outlet: straight});
    return {sheet, angle};
  });
  const first = validatedBends[0].sheet;
  return {
    width: first.width, thickness: first.thickness, inlet: first.inlet, kFactor: first.kFactor, flat,
    bends: validatedBends.map(({sheet, angle}) => ({radius: sheet.radius, angle, straight: sheet.outlet})),
  };
}

export function stripRoute(p: StripParameters): PlanarTubeRoute {
  return {
    diameter: p.thickness, wall: 0, inlet: p.inlet,
    bends: p.bends.map(bend => ({...bend, radius: bend.radius + p.thickness / 2})),
  };
}

function metrics(p: StripParameters) {
  let flatLength = p.inlet;
  let formedLength = p.inlet;
  const bendCenters = p.bends.map(({radius, angle, straight}) => {
    const radians = Math.abs(angle) * Math.PI / 180;
    const allowance = (radius + p.kFactor * p.thickness) * radians;
    const center = flatLength + allowance / 2;
    flatLength += allowance + straight;
    formedLength += (radius + p.thickness / 2) * radians + straight;
    return center;
  });
  return {flatLength, bendCenters, volume: p.width * p.thickness * (p.flat ? flatLength : formedLength)};
}

export function stripMetrics(p: StripParameters) {
  return metrics(validateStrip(p));
}

export function stripSolid(k: OcctKernel, input: StripParameters): ShapeHandle {
  const p = validateStrip(input);
  if (p.flat) return k.makeBox(metrics(p).flatLength, p.thickness, p.width);

  const segments = routeSegments(stripRoute(p));

  const half = p.thickness / 2;
  const normal = {x: 0, y: 0, z: 1};
  const point = ({x, y}: RouteSegment['start']) => ({x, y: y + half, z: 0});

  function side(offset: number) {
    const edges: ShapeHandle[] = [];
    const start = point({x: 0, y: offset});
    let end = start;
    for (const segment of segments) {
      const {arc} = segment;
      if (arc) {
        const radius = arc.radius - Math.sign(arc.sweep) * offset;
        const edge = k.makeCircleArc(point(arc.center), normal, radius, arc.arcStart, arc.arcStart + Math.abs(arc.sweep));
        edges.push(arc.sweep > 0 ? edge : k.reverseShape(edge));
      } else {
        const dx = segment.end.x - segment.start.x;
        const dy = segment.end.y - segment.start.y;
        const scale = offset / Math.hypot(dx, dy);
        const offsetPoint = ({x, y}: RouteSegment['start']) => point({x: x - dy * scale, y: y + dx * scale});
        end = offsetPoint(segment.end);
        edges.push(k.makeLineEdge(offsetPoint(segment.start), end));
      }
    }
    return {start, end, edges};
  }

  const lower = side(-half);
  const upper = side(half);
  const wire = k.makeWire([
    ...lower.edges, k.makeLineEdge(lower.end, upper.end),
    ...upper.edges.reverse().map(edge => k.reverseShape(edge)), k.makeLineEdge(upper.start, lower.start),
  ]);
  return k.extrude(k.makeFace(wire), 0, 0, p.width);
}
