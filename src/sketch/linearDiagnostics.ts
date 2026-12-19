import type {Sketch} from './types';

const EPS = 1e-8; // Match the linear solver's tolerance in model.ts.
const origin = Symbol('fixed coordinate origin');

type Vertex = string | typeof origin;
type Edge = {to: Vertex; offset: number; id: string};
type Visit = {offset: number; previous?: {from: Vertex; id: string}};

class AxisForest {
  private readonly edges = new Map<Vertex, Edge[]>();

  addRow(from: Vertex, to: Vertex, offset: number, id: string, conflicts: Set<string>): boolean {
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
    if (!implied) {
      // Independent rows become edges, so there is at most one path between any two coordinates.
      this.addEdge(from, {to, offset, id});
      this.addEdge(to, {to: from, offset: -offset, id});
      return false;
    }

    if (Math.abs(implied.offset - offset) <= EPS) return true;

    conflicts.add(id);
    for (let step = implied.previous; step; step = visits.get(step.from)!.previous) {
      conflicts.add(step.id);
    }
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

  const x = new AxisForest();
  const y = new AxisForest();
  const conflicts = new Set<string>();
  const redundant: string[] = [];

  for (const constraint of sketch.constraints) {
    const {id} = constraint;
    let repeated = false;
    switch (constraint.kind) {
      case 'fixed': {
        const xRepeated = x.addRow(origin, constraint.pointId, constraint.x, id, conflicts);
        const yRepeated = y.addRow(origin, constraint.pointId, constraint.y, id, conflicts);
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
  return {
    conflicts: sketch.constraints.filter(({id}) => conflicts.has(id)).map(({id}) => id),
    redundant,
  };
}
