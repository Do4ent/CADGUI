import type {Sketch, SketchConstraint, SketchSolveResult} from './types';

export function constraintPoints(constraint: SketchConstraint): string[] {
  switch (constraint.kind) {
    case 'fixed':
      return [constraint.pointId];
    case 'tangent':
      return [constraint.center, constraint.point, constraint.other];
    case 'angle':
    case 'equal-length':
      return [...new Set([constraint.a, constraint.b, constraint.c, constraint.d])];
    default:
      return [...new Set([constraint.a, constraint.b])];
  }
}

function arcs(sketch: Sketch) {
  const geometry = sketch.geometry;
  if (geometry?.kind === 'arc') return [geometry];
  return geometry?.kind === 'mixed'
    ? geometry.segments.filter(segment => segment.kind === 'arc')
    : [];
}

export function dependentElements(sketch: Sketch, pointId: string): {points: string[]; constraints: string[]} {
  if (!sketch.points.some(point => point.id === pointId)) return {points: [], constraints: []};

  const relations = sketch.constraints.map(constraintPoints);
  const links = [...relations, ...arcs(sketch).map(arc => [arc.center, arc.start, arc.end])];
  if (sketch.geometry?.kind === 'circle') links.push([sketch.geometry.center, sketch.geometry.rim]);

  const visited = new Set([pointId]);
  let previousSize = 0;
  while (previousSize !== visited.size) {
    previousSize = visited.size;
    for (const link of links) {
      if (link.some(id => visited.has(id))) {
        for (const id of link) visited.add(id);
      }
    }
  }

  return {
    points: sketch.points.filter(point => visited.has(point.id)).map(point => point.id),
    constraints: sketch.constraints.filter((_, index) => relations[index].some(id => visited.has(id)))
      .map(constraint => constraint.id),
  };
}

const MAX_POINTS = 10;
const MAX_CONSTRAINTS = 16;
const MAX_MIXED_SEGMENTS = 16;

type Outcome = 'passes' | 'fails' | 'unusable';

function classify(sketch: Sketch, result: SketchSolveResult): Outcome {
  if (!Number.isFinite(result.residual) || result.points.some(point =>
    !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
    Math.abs(point.x) > 1e6 || Math.abs(point.y) > 1e6
  )) return 'unusable';

  // The nonlinear solver also records singular directions encountered during iteration.
  if (result.message?.startsWith('Совпадающие точки')) return 'unusable';

  const points = new Map(result.points.map(point => [point.id, point]));
  const length = (a: string, b: string) => {
    const start = points.get(a);
    const end = points.get(b);
    return start && end ? Math.hypot(end.x - start.x, end.y - start.y) : 0;
  };
  for (const constraint of sketch.constraints) {
    switch (constraint.kind) {
      case 'distance':
      case 'equal-length':
        if (length(constraint.a, constraint.b) < 1e-12 ||
          (constraint.kind === 'equal-length' && length(constraint.c, constraint.d) < 1e-12)) return 'unusable';
        break;
      case 'angle':
        if (length(constraint.a, constraint.b) < 1e-10 || length(constraint.c, constraint.d) < 1e-10) return 'unusable';
        break;
      case 'tangent':
        if (length(constraint.center, constraint.point) < 1e-10 ||
          length(constraint.point, constraint.other) < 1e-10) return 'unusable';
        break;
    }
  }
  for (const arc of arcs(sketch)) {
    if (length(arc.center, arc.start) < 1e-5 || length(arc.center, arc.end) < 1e-5 ||
      length(arc.start, arc.end) < 1e-5) return 'unusable';
  }
  if (sketch.geometry?.kind === 'circle' && length(sketch.geometry.center, sketch.geometry.rim) < 1e-5) {
    return 'unusable';
  }
  if (result.status === 'inconsistent') return result.residual > 1e-8 ? 'fails' : 'unusable';
  return result.residual <= 1e-7 ? 'passes' : 'unusable';
}

/** Return one failing subset whose single-row removals all converge from the original seed. */
export function isolateConflict(sketch: Sketch, solve: (source: Sketch) => SketchSolveResult): {ids: string[]; limited: boolean} {
  const empty = {ids: [], limited: false};
  if (!sketch.constraints.length) return empty;
  if (sketch.points.length > MAX_POINTS || sketch.constraints.length > MAX_CONSTRAINTS ||
    (sketch.geometry?.kind === 'mixed' && sketch.geometry.segments.length > MAX_MIXED_SEGMENTS)) {
    return {ids: [], limited: true};
  }

  const outcomes = new Map<string, Outcome>();
  const check = (indices: number[]): Outcome => {
    const key = indices.join(',');
    const known = outcomes.get(key);
    if (known) return known;
    const trial = {...sketch, constraints: indices.map(index => sketch.constraints[index])};
    let outcome: Outcome = 'unusable';
    try {
      outcome = classify(trial, solve(trial));
    } catch {
      // Invalid input and invalid controls provide no evidence for isolation.
    }
    outcomes.set(key, outcome);
    return outcome;
  };

  const all = sketch.constraints.map((_, index) => index);
  if (check(all) !== 'fails') return empty;

  let candidate = all;
  for (const index of all) {
    const smaller = candidate.filter(other => other !== index);
    if (check(smaller) === 'fails') candidate = smaller;
  }

  // Recheck against the final subset: nonlinear convergence can change after other rows are removed.
  if (!candidate.every(index => check(candidate.filter(other => other !== index)) === 'passes')) return empty;
  return {ids: candidate.map(index => sketch.constraints[index].id), limited: false};
}
