import {featureInputs, orderedSketchBodyFeatures, terminalModifiers, updateDerivedFeatureOrder} from './cutGraph';
import type {ExtrusionCapRole} from './extrusionCapReferences';
import {resolveMirrors} from './mirrorGeometry';
import {createCircleSketch, curvedProfile, holeRectangle, MIN_HOLE_DEPTH, resolveHolePlacementDepth, sketchPointToWorld, solveSketch, validateSketchModelState} from './model';
import type {HoleThread} from './thread';
import type {Sketch, SketchCut, SketchExtrusion, SketchModelState} from './types';

export type HoleParams = {
  featureId: string;
  role: ExtrusionCapRole;
  x: number;
  y: number;
  diameter: number;
  depth: number;
  through?: boolean;
  countersink?: SketchCut['countersink'];
  counterbore?: SketchCut['counterbore'];
  thread?: HoleThread;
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
    !suppressed.has(feature.id) && !used.has(feature.bodyId) && Math.abs(feature.depth) >= MIN_HOLE_DEPTH &&
    holeRectangle(profiles.get(feature.sketchId)) !== undefined,
  );
}

function holePlacement(source: SketchModelState, params: HoleParams) {
  const extrusion = eligibleTargets(source, params.featureId)[0];
  if (!extrusion) throw Error('Отверстие требует исходное прямоугольное выдавливание в плоскости XY.');
  return {extrusion, ...holePlacementOnExtrusion(source, extrusion, params)};
}

function holePlacementOnExtrusion(source: SketchModelState, extrusion: SketchExtrusion, params: HoleParams) {
  const {role, x, y, diameter} = params;
  if (role !== 'start-cap' && role !== 'end-cap') throw Error('Выберите грань выдавливания.');
  const radius = Number.isFinite(diameter) ? diameter / 2 : NaN;
  const sketch = source.sketches.find(item => item.id === extrusion.sketchId)!;
  const depth = resolveHolePlacementDepth(
    holeRectangle(sketch), sketch.origin, extrusion.depth, x, y, radius, params.depth, params.through === true, params,
  );
  const originZ = sketch.origin[2];
  const origin = sketchPointToWorld('XY', [x, y, originZ + (role === 'end-cap' ? extrusion.depth : 0)], [0, 0]);
  return {radius, origin, depth};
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
  const {extrusion, radius, origin, depth} = holePlacement(source, params);
  const {featureId, role, through} = params;
  const profile = {...createCircleSketch(ids.sketchId, radius), origin};
  const cut: SketchCut = {
    id: ids.cutId, sketchId: profile.id, bodyId: ids.bodyId, targetBodyId: extrusion.bodyId,
    ...(params.counterbore ? {counterbore: params.counterbore} : {}),
    ...(params.countersink ? {countersink: params.countersink} : {}),
    ...(params.thread ? {thread: params.thread} : {}),
    depth, targetCap: {featureId, role}, ...(through === true ? {throughHole: true} : {blindHole: true}),
  };
  return validateSketchModelState(updateDerivedFeatureOrder({
    ...source, sketches: [...source.sketches, profile], cuts: [...(source.cuts ?? []), cut],
  }));
}

function editableHole(state: SketchModelState, cutId: string) {
  const cut = state.cuts?.find(item => item.id === cutId);
  if (!(cut?.blindHole || cut?.throughHole) || !cut.targetCap) throw Error('Выберите глухое отверстие или сквозное отверстие.');
  const targetCap = cut.targetCap;
  if (state.suppressedFeatures?.some(item => item.featureId === cutId || item.featureId === targetCap.featureId)) {
    throw Error('Сначала возобновите подавленную операцию отверстия.');
  }
  const extrusion = state.extrusions.find(item => item.id === targetCap.featureId && item.bodyId === cut.targetBodyId);
  const sketch = state.sketches.find(item => item.id === cut.sketchId);
  const geometry = sketch?.geometry;
  const circle = sketch && curvedProfile(sketch);
  if (!extrusion || !sketch || geometry?.kind !== 'circle' || circle?.kind !== 'circle') {
    throw Error('Не найдены опоры отверстия.');
  }
  return {cut, targetCap, extrusion, sketch, geometry, circle};
}

export function holeParameters(state: SketchModelState, cutId: string): HoleParams {
  const {cut, targetCap, extrusion, sketch, circle} = editableHole(state, cutId);
  const [x, y] = sketchPointToWorld(sketch.plane, sketch.origin, circle.center);
  return {
    ...(cut.countersink ? {countersink: {...cut.countersink}} : {}),
    ...(cut.counterbore ? {counterbore: {...cut.counterbore}} : {}),
    ...(cut.thread ? {thread: {...cut.thread}} : {}),
    ...targetCap, x, y, diameter: circle.radius * 2,
    ...(cut.throughHole ? {depth: Math.abs(extrusion.depth), through: true} : {depth: cut.depth}),
  };
}

export function editHole(state: SketchModelState, cutId: string, params: HoleParams): SketchModelState {
  const source = validateSketchModelState(state);
  const {cut, targetCap, extrusion, sketch, geometry, circle} = editableHole(source, cutId);
  if (params.featureId !== targetCap.featureId) throw Error('Нельзя изменить исходное выдавливание отверстия.');
  if (sketch.mirrorLink) throw Error('Сначала разорвите зеркальную связь.');

  const {radius, origin, depth} = holePlacementOnExtrusion(source, extrusion, params);
  const [centerX, centerY] = circle.center;
  const ratio = radius / circle.radius;
  const profile: Sketch = {
    ...sketch,
    origin: sketchPointToWorld('XY', origin, [-centerX, -centerY]),
    points: sketch.points.map(point => point.id === geometry.rim ? {
      ...point, x: centerX + (point.x - centerX) * ratio, y: centerY + (point.y - centerY) * ratio,
    } : point),
    constraints: sketch.constraints.map(constraint => constraint.kind === 'distance' &&
      ((constraint.a === geometry.center && constraint.b === geometry.rim) ||
       (constraint.b === geometry.center && constraint.a === geometry.rim))
      ? {...constraint, value: radius} : constraint),
  };

  // Solve the profile and refresh linked copies before validating the complete edit.
  const solve = (candidate: Sketch): Sketch => {
    const result = solveSketch(candidate);
    if (result.status === 'inconsistent') throw Error(result.message ?? 'Противоречивые ограничения эскиза.');
    return {...candidate, points: result.points};
  };
  const solved = solve(profile);
  // A projection constraint can rotate the rim while preserving the requested circle.
  const center = solved.points.find(point => point.id === geometry.center)!;
  const rim = solved.points.find(point => point.id === geometry.rim)!;
  if (Math.hypot(center.x - centerX, center.y - centerY) > 1e-8 ||
      Math.abs(Math.hypot(rim.x - center.x, rim.y - center.y) - radius) > 1e-8) {
    throw Error('Ограничения эскиза не позволяют задать указанные центр и диаметр отверстия.');
  }

  const sketches = source.sketches.map(item => item.id === sketch.id ? solved : item);
  const {blindHole, throughHole, countersink, counterbore, thread, ...baseCut} = cut;
  const editedCut: SketchCut = {
    ...(params.counterbore ? {counterbore: params.counterbore} : {}),
    ...(params.countersink ? {countersink: params.countersink} : {}),
    ...(params.thread ? {thread: params.thread} : {}),
    ...baseCut, depth, targetCap: {...targetCap, role: params.role},
    ...(params.through === true ? {throughHole: true} : {blindHole: true}),
  };
  const cuts = source.cuts!.map(item => item.id === cut.id ? editedCut : item);
  return validateSketchModelState({...source, sketches: resolveMirrors(sketches, solve), cuts});
}

export function validateHoleEdit(state: SketchModelState, cutId: string, params: HoleParams): string {
  try {
    editHole(state, cutId, params);
    return '';
  } catch (error) {
    return error instanceof Error ? error.message : 'Некорректные параметры отверстия.';
  }
}
