import type {SketchConstraint} from './types';

// A dimension can be entered in either direction. Orient both lines consistently
// before comparing directed angles, then account for swapping the two lines.
function dimension(c: SketchConstraint) {
  if (c.kind !== 'angle' && c.kind !== 'distance') return;
  if (c.a === c.b || !Number.isFinite(c.value)) return;
  const first = [c.a, c.b].sort();
  if (c.kind === 'distance') return {key: JSON.stringify(first), value: c.value};
  if (c.c === c.d) return;
  const second = [c.c, c.d].sort();
  const reversed = (c.a > c.b) !== (c.c > c.d);
  const degrees = c.value + (reversed ? 180 : 0);
  const swap = first[0] > second[0] || (first[0] === second[0] && first[1] > second[1]);
  return {
    key: JSON.stringify(swap ? [second, first] : [first, second]),
    value: (swap ? -degrees : degrees) * Math.PI / 180,
  };
}

export function dimensionConflicts(constraints: SketchConstraint[]): string[] {
  const groups = new Map<string, {id: string; value: number}[]>();
  const ids = new Set<string>();
  for (const c of constraints) {
    const target = dimension(c);
    if (!target) continue;
    const group = groups.get(target.key) ?? [];
    for (const other of group) {
      const delta = target.value - other.value;
      const difference = c.kind === 'angle' ? Math.atan2(Math.sin(delta), Math.cos(delta)) : delta;
      // Both rows can tolerate a 1e-8 residual in the native nonlinear solver.
      if (Math.abs(difference) > 2e-8) {
        ids.add(other.id);
        ids.add(c.id);
      }
    }
    group.push({id: c.id, value: target.value});
    groups.set(target.key, group);
  }
  return constraints.filter(c => ids.has(c.id)).map(c => c.id);
}
