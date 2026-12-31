import {constraintAxes} from './nonlinear';
import type {Sketch} from './types';

const EPS = 1e-8; // Match the linear solver's tolerance in model.ts.
const origin = Symbol('fixed coordinate origin');

type Vertex = string | typeof origin;
type Edge = {to: Vertex; offset: number; id: string};
type Visit = {offset: number; previous?: {from: Vertex; id: string}};

class AxisForest {
  private readonly edges = new Map<Vertex, Edge[]>();

  path(from: Vertex, to: Vertex): {offset: number; ids: string[]} | undefined {
    const visits = new Map<Vertex, Visit>([[from, {offset: 0}]]);
    const pending: Vertex[] = [from];
    while (pending.length && !visits.has(to)) {
      const current = pending.pop()!;
      const currentOffset = visits.get(current)!.offset;
      for (const edge of this.edges.get(current) ?? []) {
        if (visits.has(edge.to)) continue;
        visits.set(edge.to, {
          offset: currentOffset + edge.offset,
          previous: {from: current, id: edge.id},
        });
        pending.push(edge.to);
      }
    }

    const implied = visits.get(to);
    if (!implied) return;
    const ids: string[] = [];
    for (let step = implied.previous; step; step = visits.get(step.from)!.previous) ids.push(step.id);
    return {offset: implied.offset, ids};
  }

  addRow(from: Vertex, to: Vertex, offset: number, id: string, conflicts: Set<string>): boolean {
    const implied = this.path(from, to);
    if (!implied) {
      // Independent rows become edges, so there is at most one path between any two coordinates.
      this.addEdge(from, {to, offset, id});
      this.addEdge(to, {to: from, offset: -offset, id});
      return false;
    }

    if (Math.abs(implied.offset - offset) <= EPS) return true;

    conflicts.add(id);
    for (const other of implied.ids) conflicts.add(other);
    return false;
  }

  private addEdge(from: Vertex, edge: Edge): void {
    const adjacent = this.edges.get(from);
    if (adjacent) adjacent.push(edge);
    else this.edges.set(from, [edge]);
  }
}

export function linearDiagnostics(sketch: Sketch): {conflicts: string[]; redundant: string[]} {
  if (sketch.geometry || sketch.holes?.length || sketch.constraints.some(({kind}) =>
    kind === 'distance' || kind === 'equal-length' || kind === 'angle' || kind === 'tangent',
  )) return {conflicts: [], redundant: []};

  const {conflicts, redundant} = coordinatePaths(sketch);
  return {conflicts: orderedIds(sketch, conflicts), redundant};
}

function orderedIds(sketch: Sketch, ids: Set<string>) {
  return sketch.constraints.filter(({id}) => ids.has(id)).map(({id}) => id);
}

function coordinatePaths(sketch: Sketch) {
  const [u, v] = constraintAxes(sketch.constraintAngle);
  const x = new AxisForest();
  const y = new AxisForest();
  const conflicts = new Set<string>();
  const redundant: string[] = [];

  for (const constraint of sketch.constraints) {
    const {id} = constraint;
    let repeated = false;
    switch (constraint.kind) {
      case 'fixed': {
        const xRepeated = x.addRow(origin, constraint.pointId, u[0]*constraint.x + u[1]*constraint.y, id, conflicts);
        const yRepeated = y.addRow(origin, constraint.pointId, v[0]*constraint.x + v[1]*constraint.y, id, conflicts);
        repeated = xRepeated && yRepeated;
        break;
      }
      case 'coincident': {
        const xRepeated = x.addRow(constraint.a, constraint.b, 0, id, conflicts);
        const yRepeated = y.addRow(constraint.a, constraint.b, 0, id, conflicts);
        repeated = xRepeated && yRepeated;
        break;
      }
      case 'horizontal':
        repeated = y.addRow(constraint.a, constraint.b, 0, id, conflicts);
        break;
      case 'vertical':
        repeated = x.addRow(constraint.a, constraint.b, 0, id, conflicts);
        break;
      case 'dx':
        repeated = x.addRow(constraint.a, constraint.b, constraint.value, id, conflicts);
        break;
      case 'dy':
        repeated = y.addRow(constraint.a, constraint.b, constraint.value, id, conflicts);
        break;
    }
    if (repeated) redundant.push(id);
  }
  return {x, y, conflicts, redundant};
}

/** A length cannot be shorter than its projection. With both projections
 * known, the Pythagorean length is determined even for indirect paths. */
export function projectedLengthConflicts(sketch: Sketch): string[] {
  const lengths = sketch.constraints.filter(c => c.kind === 'distance');
  if (!lengths.length) return [];
  const {x, y} = coordinatePaths(sketch);
  const ids = new Set<string>();
  for (const length of lengths) {
    if (length.a === length.b || !(length.value > 0)) continue;
    const dx = x.path(length.a, length.b);
    const dy = y.path(length.a, length.b);
    // Each equation can consume the native solver's residual tolerance.
    const impossible = [dx, dy].find(path => path &&
      Math.abs(path.offset) - length.value > EPS * (1 + path.ids.length));
    if (impossible) {
      ids.add(length.id);
      for (const id of impossible.ids) ids.add(id);
    } else if (dx && dy) {
      const tolerance = EPS * (1 + Math.hypot(dx.ids.length, dy.ids.length));
      if (Math.abs(Math.hypot(dx.offset, dy.offset) - length.value) <= tolerance) continue;
      ids.add(length.id);
      for (const id of [...dx.ids, ...dy.ids]) ids.add(id);
    }
  }
  return orderedIds(sketch, ids);
}
