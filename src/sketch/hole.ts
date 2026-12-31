import {featureInputs, orderedSketchBodyFeatures, terminalModifiers, updateDerivedFeatureOrder} from './cutGraph';
import type {ExtrusionCapRole} from './extrusionCapReferences';
import {assertBlindHolePlacement, createCircleSketch, holeRectangle, MIN_HOLE_DEPTH, sketchPointToWorld, validateSketchModelState} from './model';
import type {Sketch, SketchCut, SketchExtrusion, SketchModelState} from './types';

export type HoleParams = {
  featureId: string;
  role: ExtrusionCapRole;
  x: number;
  y: number;
  diameter: number;
  depth: number;
};

type HoleIds = {sketchId: string; cutId: string; bodyId: string};

export function holeCenter(sketch: Sketch): {x: number; y: number} {
  const [originX, originY] = sketch.origin;
  const profile = holeRectangle(sketch);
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
    !suppressed.has(feature.id) && !used.has(feature.bodyId) && Math.abs(feature.depth) > MIN_HOLE_DEPTH &&
    holeRectangle(profiles.get(feature.sketchId)) !== undefined,
  );
}

function holePlacement(source: SketchModelState, params: HoleParams) {
  const {featureId, role, x, y, diameter, depth} = params;
  if (role !== 'start-cap' && role !== 'end-cap') throw Error('Выберите грань выдавливания.');
  const extrusion = eligibleTargets(source, featureId)[0];
  if (!extrusion) throw Error('Отверстие требует исходное прямоугольное выдавливание в плоскости XY.');
  const radius = Number.isFinite(diameter) ? diameter / 2 : NaN;
  const sketch = source.sketches.find(item => item.id === extrusion.sketchId)!;
  assertBlindHolePlacement(holeRectangle(sketch), sketch.origin, extrusion.depth, x, y, radius, depth);
  const originZ = sketch.origin[2];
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
  const cut: SketchCut = {
    id: ids.cutId, sketchId: profile.id, bodyId: ids.bodyId, targetBodyId: extrusion.bodyId,
    depth, targetCap: {featureId, role}, blindHole: true,
  };
  return validateSketchModelState(updateDerivedFeatureOrder({
    ...source, sketches: [...source.sketches, profile], cuts: [...(source.cuts ?? []), cut],
  }));
}
