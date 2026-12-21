import type {SketchConstraint} from './types';

const solverTolerance = 1e-8;
const fullTurn = 2 * Math.PI;

type Relation = {
  id: string;
  from: string;
  to: string;
  angle: number;
  tolerance: number;
  tangent: boolean;
};

function wrap(angle: number, period: number): number {
  return angle - period * Math.round(angle / period);
}

function segment(a: string, b: string): string {
  return JSON.stringify(a < b ? [a, b] : [b, a]);
}

function relation(constraint: SketchConstraint): Relation | undefined {
  if (constraint.kind === 'angle') {
    const {id, a, b, c, d, value} = constraint;
    const target = value * Math.PI / 180;
    if (a === b || c === d || !Number.isFinite(target)) return;
    const reversal = (a > b) !== (c > d) ? Math.PI : 0;
    // The solver subtracts the unwrapped target before reducing its residual.
    const tolerance = solverTolerance + 8 * Number.EPSILON * (Math.abs(target) + fullTurn);
    if (tolerance >= Math.PI) return;
    return {
      id,
      from: segment(a, b),
      to: segment(c, d),
      angle: Math.atan2(Math.sin(target), Math.cos(target)) + reversal,
      tolerance,
      tangent: false,
    };
  }
  if (constraint.kind === 'tangent') {
    const {id, center, point, other} = constraint;
    if (center === point || point === other) return;
    return {
      id,
      from: segment(center, point),
      to: segment(point, other),
      angle: Math.PI / 2,
      tolerance: Math.asin(solverTolerance) + 8 * Number.EPSILON * fullTurn,
      tangent: true,
    };
  }
}

type Arc = {relation: Relation; from: string; to: string; angle: number};
type Visit = {depth: number; parent?: Arc};

function collectConflicts(relations: readonly Relation[], period: number, conflicts: Set<string>) {
  const adjacency = new Map<string, Arc[]>();
  const append = (arc: Arc) => {
    const arcs = adjacency.get(arc.from) ?? [];
    arcs.push(arc);
    adjacency.set(arc.from, arcs);
  };
  for (const edge of relations) {
    if (edge.from === edge.to || edge.tolerance >= period / 2) continue;
    const angle = wrap(edge.angle, period);
    append({relation: edge, from: edge.from, to: edge.to, angle});
    append({relation: edge, from: edge.to, to: edge.from, angle: -angle});
  }

  const visits = new Map<string, Visit>();
  const tree = new Set<Relation>();
  for (const root of adjacency.keys()) {
    if (visits.has(root)) continue;
    visits.set(root, {depth: 0});
    const queue = [root];
    for (let i = 0; i < queue.length; i++) {
      const current = queue[i];
      const {depth} = visits.get(current)!;
      for (const arc of adjacency.get(current)!) {
        if (visits.has(arc.to)) continue;
        visits.set(arc.to, {depth: depth + 1, parent: arc});
        tree.add(arc.relation);
        queue.push(arc.to);
      }
    }
  }

  // Each non-tree edge closes one simple cycle. Walk only its two branches,
  // so shared tree edges above the cycle never contribute tolerance or evidence.
  for (const edge of relations) {
    if (edge.from === edge.to || edge.tolerance >= period / 2 || tree.has(edge)) continue;
    const evidence = [edge];
    let mismatch = wrap(edge.angle, period);
    let tolerance = edge.tolerance;
    let from = visits.get(edge.from)!;
    let to = visits.get(edge.to)!;
    while (from !== to && tolerance < period / 2) {
      const walkFrom = from.depth >= to.depth;
      const arc = (walkFrom ? from : to).parent!;
      const parent = visits.get(arc.from)!;
      if (walkFrom) from = parent;
      else to = parent;
      mismatch = wrap(mismatch + (walkFrom ? arc.angle : -arc.angle), period);
      tolerance += arc.relation.tolerance;
      evidence.push(arc.relation);
    }
    // Plain two-angle duplicates are handled by dimensionConflicts. A
    // tangent paired with a driving angle also needs the half-turn check.
    const relevant = evidence.length >= 3 || evidence.some(item => item.tangent);
    if (from === to && relevant && Math.abs(mismatch) > tolerance) {
      for (const witness of evidence) conflicts.add(witness.id);
    }
  }
}

export function angleConflicts(constraints: readonly SketchConstraint[]): string[] {
  const relations = constraints.map(relation).filter(edge => edge !== undefined);
  const conflicts = new Set<string>();
  collectConflicts(relations.filter(edge => !edge.tangent), fullTurn, conflicts);
  // Tangency fixes an angle only up to a half-turn.
  if (relations.some(edge => edge.tangent)) collectConflicts(relations, Math.PI, conflicts);
  return constraints.filter(constraint => conflicts.has(constraint.id)).map(constraint => constraint.id);
}
