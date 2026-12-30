import {featureInputs, orderedSketchBodyFeatures, terminalModifiers, updateDerivedFeatureOrder} from './cutGraph';
import type {ExtrusionCapRole} from './extrusionCapReferences';
import {createCircleSketch, profilePoints, sketchPointToWorld, validateSketchModelState} from './model';
import type {Sketch, SketchExtrusion, SketchModelState} from './types';

export type HoleParams = {
  featureId: string;
  role: ExtrusionCapRole;
  x: number;
  y: number;
  diameter: number;
  depth: number;
};

type HoleIds = {sketchId: string; cutId: string; bodyId: string};
type Point = [number, number];

const MIN_RADIUS = 1e-5;
const MIN_DEPTH = 1e-5;
const RIGHT_ANGLE_TOLERANCE = 1e-9;

function rectangle(sketch: Sketch | undefined) {
  if (!sketch || sketch.plane !== 'XY' || !sketch.closed || sketch.geometry ||
      sketch.holes?.length || sketch.points.length !== 4) return undefined;
  let points: Point[];
  try {
    points = profilePoints(sketch);
  } catch {
    return undefined;
  }
  const edges = points.map(([x, y], i) => {
    const [nextX, nextY] = points[(i + 1) % points.length];
    const length = Math.hypot(nextX - x, nextY - y);
    return {start: [x, y] as Point, ux: (nextX - x) / length, uy: (nextY - y) / length};
  });
  if (!edges.every(({ux, uy}, i) => {
    const next = edges[(i + 1) % edges.length];
    return Math.abs(ux * next.ux + uy * next.uy) <= RIGHT_ANGLE_TOLERANCE;
  })) return undefined;
  const winding = Math.sign(edges[0].ux * edges[1].uy - edges[0].uy * edges[1].ux);
  return {edges, winding};
}

export function holeCenter(sketch: Sketch): {x: number; y: number} {
  const [originX, originY] = sketch.origin;
  const profile = rectangle(sketch);
  if (!profile) return {x: originX, y: originY};
  const [a, , c] = profile.edges;
  return {x: originX + (a.start[0] + c.start[0]) / 2, y: originY + (a.start[1] + c.start[1]) / 2};
}

export function holeTargets(state: SketchModelState): SketchExtrusion[] {
  return eligibleTargets(state);
}

function eligibleTargets(state: SketchModelState, onlyId?: string): SketchExtrusion[] {
  const profiles = new Map(state.sketches.map(sketch => [sketch.id, sketch]));
  const suppressed = new Set((state.suppressedFeatures ?? []).map(item => item.featureId));
  const used = new Set([
    ...orderedSketchBodyFeatures(state).flatMap(featureInputs),
    ...terminalModifiers(state).map(feature => feature.sourceBodyId),
  ]);
  return state.extrusions.filter(feature =>
    (onlyId === undefined || feature.id === onlyId) &&
    !suppressed.has(feature.id) && !used.has(feature.bodyId) && Math.abs(feature.depth) > MIN_DEPTH &&
    rectangle(profiles.get(feature.sketchId)) !== undefined,
  );
}

function holePlacement(source: SketchModelState, params: HoleParams) {
  const {featureId, role, x, y, diameter, depth} = params;
  if (role !== 'start-cap' && role !== 'end-cap') throw Error('Выберите грань выдавливания.');
  const extrusion = eligibleTargets(source, featureId)[0];
  if (!extrusion) throw Error('Отверстие требует исходное прямоугольное выдавливание в плоскости XY.');
  const radius = diameter / 2;
  if (!Number.isFinite(diameter) || radius < MIN_RADIUS) throw Error('Диаметр отверстия должен быть от 0.00002 мм.');
  if (!Number.isFinite(depth) || depth < MIN_DEPTH || depth >= Math.abs(extrusion.depth)) {
    throw Error('Глубина отверстия должна быть от 0.00001 мм и меньше глубины выдавливания.');
  }
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw Error('Укажите координаты центра отверстия.');

  const sketch = source.sketches.find(item => item.id === extrusion.sketchId)!;
  const {edges, winding} = rectangle(sketch)!;
  const [originX, originY, originZ] = sketch.origin;
  const localX = x - originX;
  const localY = y - originY;
  const fits = edges.every(({start: [edgeX, edgeY], ux, uy}) =>
    winding * (ux * (localY - edgeY) - uy * (localX - edgeX)) > radius,
  );
  if (!fits) throw Error('Вся окружность отверстия должна быть внутри грани выдавливания.');

  const origin = sketchPointToWorld('XY', [x, y, originZ + (role === 'end-cap' ? extrusion.depth : 0)], [0, 0]);
  return {extrusion, radius, origin};
}

export function validateHole(state: SketchModelState, params: HoleParams): string {
  try {
    holePlacement(state, params);
    return '';
  } catch (error) {
    return error instanceof Error ? error.message : 'Некорректные параметры отверстия.';
  }
}

export function createHole(state: SketchModelState, params: HoleParams, ids: HoleIds): SketchModelState {
  const source = validateSketchModelState(state);
  const {extrusion, radius, origin} = holePlacement(source, params);
  const {featureId, role, depth} = params;
  const profile = {...createCircleSketch(ids.sketchId, radius), origin};
  const cut = {
    id: ids.cutId, sketchId: profile.id, bodyId: ids.bodyId, targetBodyId: extrusion.bodyId,
    depth, targetCap: {featureId, role},
  };
  return validateSketchModelState(updateDerivedFeatureOrder({
    ...source, sketches: [...source.sketches, profile], cuts: [...(source.cuts ?? []), cut],
  }));
}
