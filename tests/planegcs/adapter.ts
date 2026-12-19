import type { Constraint, SketchLine, SketchPoint, SketchPrimitive } from '@salusoft89/planegcs';
import type { Sketch } from '../../src/sketch/types';

export function toPrimitives(sketch: Sketch): SketchPrimitive[] {
  if (sketch.holes?.length) throw new Error('Linked hole contours require their own profiles');
  const ids = new Set<string>();
  const points = new Map<string, SketchPoint>();
  const lines: SketchLine[] = [];
  const constraints: Constraint[] = [];

  const claimId = (id: string) => {
    if (ids.has(id)) throw new Error(`Duplicate PlaneGCS primitive ID "${id}"`);
    ids.add(id);
  };
  const point = (id: string) => {
    const result = points.get(id);
    if (!result) throw new Error(`Unknown PlaneGCS point "${id}"`);
    return result;
  };
  const allocateId = (base: string) => {
    let id = base;
    for (let suffix = 1; ids.has(id); suffix++) id = `${base}:${suffix}`;
    ids.add(id);
    return id;
  };
  const equalLength = (id: string, a: string, b: string, c: string, d: string) => {
    if (a === b || c === d || (a === c && b === d) || (a === d && b === c)) {
      throw new Error(`Invalid PlaneGCS equal-length line references for "${id}"`);
    }
    const first = allocateId(`${id}:line-1`);
    const second = allocateId(`${id}:line-2`);
    lines.push({ id: first, type: 'line', p1_id: a, p2_id: b });
    lines.push({ id: second, type: 'line', p1_id: c, p2_id: d });
    constraints.push({ id, type: 'equal_length', l1_id: first, l2_id: second });
  };

  for (const { id, x, y } of sketch.points) {
    claimId(id);
    points.set(id, { id, type: 'point', x, y, fixed: false });
  }

  for (const { id } of sketch.constraints) claimId(id);
  for (const constraint of sketch.constraints) {
    const { id, kind } = constraint;
    if (kind === 'fixed') {
      const target = point(constraint.pointId);
      if (target.fixed) throw new Error(`Multiple fixed constraints for point "${target.id}"`);
      Object.assign(target, { fixed: true, x: constraint.x, y: constraint.y });
      continue;
    }
    if (kind === 'tangent') {
      const { center, point: contact, other } = constraint;
      constraints.push({
        id, type: 'perpendicular_pppp',
        l1p1_id: point(center).id, l1p2_id: point(contact).id,
        l2p1_id: contact, l2p2_id: point(other).id,
      });
      continue;
    }

    const a = point(constraint.a).id;
    const b = point(constraint.b).id;
    switch (kind) {
      case 'dx':
      case 'dy': {
        const prop = kind === 'dx' ? 'x' : 'y';
        // PlaneGCS difference uses param2 - param1, matching BendCore's signed dimensions.
        constraints.push({
          id, type: 'difference', param1: { o_id: a, prop }, param2: { o_id: b, prop },
          difference: constraint.value,
        });
        break;
      }
      case 'angle':
        constraints.push({
          id, type: 'l2l_angle_pppp',
          l1p1_id: a, l1p2_id: b, l2p1_id: point(constraint.c).id, l2p2_id: point(constraint.d).id,
          angle: constraint.value * Math.PI / 180,
        });
        break;
      case 'distance':
        constraints.push({ id, type: 'p2p_distance', p1_id: a, p2_id: b, distance: constraint.value });
        break;
      case 'equal-length':
        equalLength(id, a, b, point(constraint.c).id, point(constraint.d).id);
        break;
      case 'horizontal':
        constraints.push({ id, type: 'horizontal_pp', p1_id: a, p2_id: b });
        break;
      case 'vertical':
        constraints.push({ id, type: 'vertical_pp', p1_id: a, p2_id: b });
        break;
      case 'coincident':
        constraints.push({ id, type: 'p2p_coincident', p1_id: a, p2_id: b });
        break;
      default:
        throw new Error(`Unsupported PlaneGCS constraint "${kind}" with ID "${id}"`);
    }
  }

  if (sketch.geometry) {
    if (sketch.geometry.kind !== 'mixed') {
      throw new Error(`Unsupported PlaneGCS sketch geometry "${sketch.geometry.kind}"`);
    }
    for (const segment of sketch.geometry.segments) {
      const start = point(segment.start);
      const end = point(segment.end);
      if (segment.kind === 'line') continue;

      const center = point(segment.center);
      const startRadius = Math.hypot(start.x - center.x, start.y - center.y);
      const endRadius = Math.hypot(end.x - center.x, end.y - center.y);
      if (!Number.isFinite(startRadius) || !Number.isFinite(endRadius) ||
          startRadius < 1e-5 || endRadius < 1e-5) {
        throw new Error(`PlaneGCS comparison requires valid radii for arc "${segment.id}"`);
      }
      if (start.fixed && end.fixed && center.fixed) {
        // A valid fixed arc already satisfies the implicit radius equation.
        if (Math.abs(startRadius - endRadius) > 1e-8) {
          throw new Error(`PlaneGCS comparison requires equal fixed radii for arc "${segment.id}"`);
        }
        continue;
      }
      equalLength(allocateId(`arc-radius:${segment.id}`), center.id, start.id, center.id, end.id);
    }
  }

  return [...points.values(), ...lines, ...constraints];
}
