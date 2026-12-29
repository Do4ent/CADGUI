import type {OcctKernel, ShapeHandle, Vec3} from 'occt-wasm';
import {validateTube, type BentTube} from './tubeParameters';

/** Sweep a validated annular section along the tangent centerline. */
export function tubeSweep(k: OcctKernel, p: BentTube): ShapeHandle {
  const angle = p.angle * Math.PI / 180;
  const start = {x: 0, y: 0, z: 0};
  const bendStart = {x: p.inlet, y: 0, z: 0};
  const bendEnd = {
    x: p.inlet + p.radius * Math.sin(angle),
    y: 2 * p.radius * Math.sin(angle / 2) ** 2,
    z: 0,
  };
  const end = {
    x: bendEnd.x + p.outlet * Math.cos(angle),
    y: bendEnd.y + p.outlet * Math.sin(angle),
    z: 0,
  };
  // On the +Z-oriented circle, the bottom point has tangent +X.
  const arcStart = 3 * Math.PI / 2;
  const spine = k.makeWire([
    k.makeLineEdge(start, bendStart),
    k.makeCircleArc({x: p.inlet, y: p.radius, z: 0}, {x: 0, y: 0, z: 1}, p.radius, arcStart, arcStart + angle),
    k.makeLineEdge(bendEnd, end),
  ]);

  return sweepAnnulus(k, start, spine, p.diameter, p.wall);
}

function sweepAnnulus(k: OcctKernel, start: Vec3, spine: ShapeHandle, diameter: number, wall: number): ShapeHandle {
  const normal: Vec3 = {x: 1, y: 0, z: 0};
  const outerRadius = diameter / 2;
  const outer = k.makeWire([k.makeCircleEdge(start, normal, outerRadius)]);
  const inner = k.makeWire([k.makeCircleEdge(start, normal, outerRadius - wall)]);
  const section = k.addHolesInFace(k.makeFace(outer), [inner]);
  return k.pipe(section, spine);
}

export type PlanarTubeRoute = {
  diameter: number;
  wall: number;
  inlet: number;
  /** Minimum outside gap between nonadjacent sections in mm. */
  minClearance?: number;
  /** Signed degrees measured from the incoming tangent. The straight follows the bend. */
  bends: readonly {radius: number; angle: number; straight: number}[];
};

const radiansPerDegree = Math.PI / 180;
const turn = 2 * Math.PI;

export function planarTubeMetrics(p: PlanarTubeRoute) {
  if (!p || !Array.isArray(p.bends) || p.bends.length === 0) {
    throw Error('Маршрут трубы должен содержать хотя бы один гиб');
  }
  if (p.minClearance !== undefined &&
      (!Number.isFinite(p.minClearance) || p.minClearance < 0 || p.minClearance > 100000)) {
    throw Error('Минимальный зазор должен быть от 0 до 100 000 мм');
  }
  let cutLength = p.inlet;
  for (const bend of p.bends) {
    if (!bend || !Number.isFinite(bend.angle)) throw Error('Недопустимый угол гиба');
    validateTube({
      kind: 'bend', diameter: p.diameter, wall: p.wall, inlet: p.inlet,
      radius: bend.radius, angle: Math.abs(bend.angle), outlet: bend.straight,
    });
    cutLength += bend.radius * Math.abs(bend.angle) * radiansPerDegree + bend.straight;
  }
  return {cutLength, volume: Math.PI * p.wall * (p.diameter - p.wall) * cutLength};
}

type XY = {x:number; y:number};
export type RouteSegment = {
  start: XY;
  end: XY;
  arc?: {center: XY; radius: number; sweep: number; arcStart: number};
};

/** The same ordered tangency points drive OCCT, clearance and the SVG view. */
export function routeSegments(p: PlanarTubeRoute): RouteSegment[] {
  let point = {x:p.inlet, y:0};
  let heading = 0;
  const segments: RouteSegment[] = [{start:{x:0,y:0}, end:point}];

  for (const {radius, angle, straight} of p.bends) {
    const sweep = angle * radiansPerDegree;
    const sign = Math.sign(sweep);
    const center = {
      x: point.x - sign * radius * Math.sin(heading),
      y: point.y + sign * radius * Math.cos(heading),
    };
    // OCCT builds an increasing +Z arc. The wire connects a right bend
    // through its geometric end first and reverses the edge orientation.
    const lower = heading - sign * Math.PI / 2 + Math.min(0, sweep);
    const arcStart = (lower % turn + turn) % turn;


    heading += sweep;
    const bendEnd = {
      x: center.x + sign * radius * Math.sin(heading),
      y: center.y - sign * radius * Math.cos(heading),
    };
    segments.push({start:point, end:bendEnd, arc:{center, radius, sweep, arcStart}});
    point = {
      x: bendEnd.x + straight * Math.cos(heading),
      y: bendEnd.y + straight * Math.sin(heading),
    };
    segments.push({start:bendEnd, end:point});
  }
  return segments;
}

function sweepRoute(k: OcctKernel, p: PlanarTubeRoute): ShapeHandle {
  const edges = routeSegments(p).map(({start,end,arc}) => arc
    ? k.makeCircleArc({...arc.center,z:0}, {x:0,y:0,z:1}, arc.radius, arc.arcStart, arc.arcStart + Math.abs(arc.sweep))
    : k.makeLineEdge({...start,z:0},{...end,z:0}));
  return sweepAnnulus(k, {x:0,y:0,z:0}, k.makeWire(edges), p.diameter, p.wall);
}

/** Sweep a hollow circular section from +X along the signed route in XY. */
export function planarTubeSweep(k: OcctKernel, p: PlanarTubeRoute): ShapeHandle {
  const {volume} = planarTubeMetrics(p);
  const first = p.bends[0];
  const shape = p.bends.length === 1 && first.angle > 0
    ? tubeSweep(k, {
      kind: 'bend', diameter: p.diameter, wall: p.wall, inlet: p.inlet,
      radius: first.radius, angle: first.angle, outlet: first.straight,
    })
    : sweepRoute(k, p);
  if (k.isNull(shape) || k.getShapeType(shape) !== 'solid' || !k.isValid(shape)) {
    throw Error('Не удалось построить корректное объёмное тело трубы');
  }
  const actual = k.getVolume(shape);
  if (!Number.isFinite(actual) || actual <= 0 || Math.abs(actual - volume) > 1e-5 * volume) {
    throw Error('Объём трубы не соответствует длине маршрута');
  }
  return shape;
}
