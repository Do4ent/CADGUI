import type {OcctKernel, ShapeHandle, Vec3} from 'occt-wasm';

export type SurfaceParameters =
  | {kind: 'loft'; radius: number; endRadius: number; length: number; keep: number; extension: number}
  | {kind: 'sweep'; radius: number; pathRadius: number; angle: number; keep: number; extension: number};

const axisZ = {x: 0, y: 0, z: 1};
const origin = {x: 0, y: 0, z: 0};
const radiansPerDegree = Math.PI / 180;

export function validateSurface(input: unknown): SurfaceParameters {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw Error('Некорректные параметры поверхности');
  }
  const p = input as SurfaceParameters;
  if (p.kind !== 'loft' && p.kind !== 'sweep') throw Error('Неизвестный тип поверхности');
  const keys = ['kind', 'radius', 'keep', 'extension', ...(
    p.kind === 'loft' ? ['endRadius', 'length'] : ['pathRadius', 'angle']
  )];
  if (Reflect.ownKeys(p).length !== keys.length || keys.some(key => !Object.hasOwn(p, key))) {
    throw Error('Неверный набор параметров поверхности');
  }
  function inRange(value: number, min: number, max: number) {
    return Number.isFinite(value) && value >= min && value <= max;
  }
  const {kind, radius, keep, extension} = p;
  if (!inRange(keep, 1, 100)) throw Error('Доля сохраняемой поверхности должна быть от 1 до 100 %');
  if (!inRange(extension, 0, 10000)) throw Error('Продление должно быть от 0 до 10 000 мм');
  if (!inRange(radius, 0.01, 10000)) throw Error('Радиус сечения должен быть от 0,01 до 10 000 мм');
  if (kind === 'loft') {
    const {endRadius, length} = p;
    if (!inRange(endRadius, 0.01, 10000) || !inRange(length, 0.01, 10000)) {
      throw Error('Размеры перехода должны быть от 0,01 до 10 000 мм');
    }
    return {kind, radius, endRadius, length, keep, extension};
  }
  const {pathRadius, angle} = p;
  if (!inRange(pathRadius, 0.01, 10000) || pathRadius <= radius) {
    throw Error('Радиус траектории должен превышать радиус сечения и не превышать 10 000 мм');
  }
  if (!inRange(angle, 1, 180)) throw Error('Угол траектории должен быть от 1° до 180°');
  return {kind, radius, pathRadius, angle, keep, extension};
}

export function surfaceArea(parameters: SurfaceParameters): number {
  const p = validateSurface(parameters);
  const fraction = p.keep / 100;
  if (p.kind === 'loft') {
    const radialChange = (p.endRadius - p.radius) * fraction;
    const endRadius = p.radius + radialChange;
    return Math.PI * (p.radius + endRadius) * Math.hypot(p.length * fraction, radialChange)
      + 2 * Math.PI * endRadius * p.extension;
  }
  return 2 * Math.PI * p.radius * (p.pathRadius * p.angle * radiansPerDegree * fraction + p.extension);
}

/** Build an open shell. The trim retains the start of the loft or the sweep. */
export function surfaceShape(k: OcctKernel, parameters: SurfaceParameters): ShapeHandle {
  const p = validateSurface(parameters);
  const fraction = p.keep / 100;
  const temporary: ShapeHandle[] = [];

  function own(shape: ShapeHandle) {
    temporary.push(shape);
    return shape;
  }

  function section(center: Vec3, normal: Vec3, radius: number) {
    return own(k.makeWire([own(k.makeCircleEdge(center, normal, radius))]));
  }

  try {
    let shape: ShapeHandle;
    let end: Vec3;
    let tangent: Vec3;
    let endRadius: number;
    if (p.kind === 'loft') {
      end = {x: 0, y: 0, z: p.length * fraction};
      tangent = axisZ;
      endRadius = p.radius + (p.endRadius - p.radius) * fraction;
      const first = section(origin, tangent, p.radius);
      const last = section(end, tangent, endRadius);
      shape = k.loft([first, last], false, true);
    } else {
      const angle = p.angle * radiansPerDegree * fraction;
      const arcStart = 3 * Math.PI / 2;
      const center = {x: 0, y: p.pathRadius, z: 0};
      const edge = own(k.makeCircleArc(center, axisZ, p.pathRadius, arcStart, arcStart + angle));
      const spine = own(k.makeWire([edge]));
      const profile = section(origin, {x: 1, y: 0, z: 0}, p.radius);
      shape = k.pipe(profile, spine);
      end = {x: p.pathRadius * Math.sin(angle), y: 2 * p.pathRadius * Math.sin(angle / 2) ** 2, z: 0};
      tangent = {x: Math.cos(angle), y: Math.sin(angle), z: 0};
      endRadius = p.radius;
    }
    own(shape);

    if (p.extension > 0) {
      const extendedEnd = {
        x: end.x + p.extension * tangent.x,
        y: end.y + p.extension * tangent.y,
        z: end.z + p.extension * tangent.z,
      };
      // The cylinder follows the centerline tangent. The seam is G1 for the sweep
      // and constant-radius loft, and G0 for a tapered loft with a different wall slope.
      const first = section(end, tangent, endRadius);
      const last = section(extendedEnd, tangent, endRadius);
      const extension = own(k.loft([first, last], false, true));
      shape = own(k.sew([shape, extension]));
    }
    if (k.isNull(shape) || k.getShapeType(shape) !== 'shell' || !k.isValid(shape)) {
      throw Error('Не удалось построить корректную открытую поверхность');
    }
    if (p.extension > 0) {
      // A valid shell alone does not guarantee that the entire rim was sewn.
      const edges = k.getSubShapes(shape, 'edge').map(own);
      const {offsets, values} = k.ancestorsIndexed(shape, 'edge', 'face');
      let sharedLength = 0;
      for (const [index, edge] of edges.entries()) {
        const owners = values.subarray(offsets[index], offsets[index + 1]);
        if (owners.includes(0) && owners.includes(1)) sharedLength += k.getLength(edge);
      }
      const rim = 2 * Math.PI * endRadius;
      if (k.subShapeCount(shape, 'face') !== 2 || !Number.isFinite(sharedLength) ||
          Math.abs(sharedLength - rim) > rim * 1e-5) {
        throw Error('Открытый шов: не удалось сшить всю окружность');
      }
    }
    temporary.splice(temporary.lastIndexOf(shape), 1);
    return shape;
  } finally {
    for (const shape of temporary.reverse()) k.release(shape);
  }
}
