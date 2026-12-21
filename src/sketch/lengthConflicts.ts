import {alg, Graph} from '@dagrejs/graphlib';
import type {SketchConstraint} from './types';

const EPS = 1e-8; // Maximum accepted residual of each nonlinear solver row.

type Distance = Extract<SketchConstraint, {kind: 'distance'}>;
type Search = {driver: Distance; paths: ReturnType<typeof alg.dijkstra>; reported: Set<string>};
type Bound = {value: number; source: Search};
type Side = {key: string; lower: Bound; upper: Bound};

function segment(a: string, b: string): string {
  return JSON.stringify(a < b ? [a, b] : [b, a]);
}

function exceeds(value: number, limit: number): boolean {
  // Leave room for rounding when constructing and combining bounds.
  return value - limit > 8 * Number.EPSILON * Math.max(Math.abs(value), Math.abs(limit));
}

export function lengthConflicts(constraints: readonly SketchConstraint[]): string[] {
  const graph = new Graph({directed: false});
  const endpoints = new Map<string, [string, string]>();
  const drivers: Distance[] = [];
  for (const constraint of constraints) {
    if (constraint.kind === 'distance' && constraint.a !== constraint.b &&
        Number.isFinite(constraint.value) && constraint.value > 0) {
      drivers.push(constraint);
      const key = segment(constraint.a, constraint.b);
      graph.setNode(key);
      endpoints.set(key, [constraint.a, constraint.b]);
    } else if (constraint.kind === 'equal-length' && constraint.a !== constraint.b &&
               constraint.c !== constraint.d) {
      const first = segment(constraint.a, constraint.b);
      const second = segment(constraint.c, constraint.d);
      if (first === second) continue;
      if (!graph.hasEdge(first, second)) graph.setEdge(first, second, constraint.id);
      endpoints.set(first, [constraint.a, constraint.b]);
      endpoints.set(second, [constraint.c, constraint.d]);
    }
  }

  const evidence = new Set<string>();
  const addEvidence = (source: Search, target: string) => {
    evidence.add(source.driver.id);
    // Each search produces a tree. Once a path is reported, its prefixes are already included.
    while (!source.reported.has(target)) {
      source.reported.add(target);
      const {distance, predecessor: previous} = source.paths[target];
      if (distance === 0 || previous === undefined) break;
      evidence.add(graph.edge(previous, target) as string);
      target = previous;
    }
  };

  const sides = new Map<string, Side>();
  for (const [index, driver] of drivers.entries()) {
    const key = segment(driver.a, driver.b);
    const paths = alg.dijkstra(graph, key, undefined, node => graph.nodeEdges(node) ?? []);
    const source: Search = {driver, paths, reported: new Set()};
    for (let otherIndex = index + 1; otherIndex < drivers.length; otherIndex++) {
      const other = drivers[otherIndex];
      const target = segment(other.a, other.b);
      // Direct duplicates are covered by dimensionConflicts.
      if (target === key) continue;
      if (exceeds(Math.abs(driver.value - other.value), (paths[target].distance + 2) * EPS)) {
        evidence.add(other.id);
        addEvidence(source, target);
      }
    }

    for (const [target, path] of Object.entries(paths)) {
      if (!Number.isFinite(path.distance)) continue;
      // The driving row contributes one residual and each equality contributes another.
      const allowance = (path.distance + 1) * EPS;
      const lower = {value: Math.max(0, driver.value - allowance), source};
      const upper = {value: driver.value + allowance, source};
      const side = sides.get(target);
      if (!side) sides.set(target, {key: target, lower, upper});
      else {
        if (lower.value > side.lower.value) side.lower = lower;
        if (upper.value < side.upper.value) side.upper = upper;
      }
    }
  }

  // Orient sides by point ID to visit each triangle once. Only sides with
  // a driving bound can participate in a triangle inequality proof.
  const neighbors = new Map<string, Map<string, Side>>();
  for (const [key, side] of sides) {
    const [a, b] = endpoints.get(key)!;
    const [first, second] = a < b ? [a, b] : [b, a];
    if (!neighbors.has(first)) neighbors.set(first, new Map());
    neighbors.get(first)!.set(second, side);
  }
  for (const adjacent of neighbors.values()) {
    for (const [middle, first] of adjacent) {
      for (const [last, second] of neighbors.get(middle) ?? []) {
        const third = adjacent.get(last);
        if (!third) continue;
        for (const [long, shortA, shortB] of [[first, second, third], [second, first, third], [third, first, second]]) {
          if (!exceeds(long.lower.value, shortA.upper.value + shortB.upper.value)) continue;
          addEvidence(long.lower.source, long.key);
          addEvidence(shortA.upper.source, shortA.key);
          addEvidence(shortB.upper.source, shortB.key);
        }
      }
    }
  }

  return constraints.filter(({id}) => evidence.has(id)).map(({id}) => id);
}
