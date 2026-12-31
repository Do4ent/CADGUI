import {angleConflicts} from './angleConflicts';
import {dimensionConflicts} from './dimensionConflicts';
import {lengthConflicts} from './lengthConflicts';
import {linearDiagnostics, projectedLengthConflicts} from './linearDiagnostics';
import {solveSketch, upsertSketch} from './model';
import type {Sketch, SketchConstraint, SketchModelState} from './types';

export type DimensionChoice = {id: string; label: string; value: number; unit: 'мм' | '°'};

const MAX_LENGTH = 1e6;
const MIN_LENGTH = 1e-5;

function isPresetSize(constraint: SketchConstraint): boolean {
  return (constraint.kind === 'dx' && constraint.id === 'width') ||
    (constraint.kind === 'dy' && constraint.id === 'height');
}

function isRadius(sketch: Sketch, a: string, b: string): boolean {
  const matches = (center: string, rim: string) =>
    (a === center && b === rim) || (b === center && a === rim);
  const geometry = sketch.geometry;
  switch (geometry?.kind) {
    case 'circle': return matches(geometry.center, geometry.rim);
    case 'arc': return matches(geometry.center, geometry.start) || matches(geometry.center, geometry.end);
    case 'mixed': return geometry.segments.some(segment => segment.kind === 'arc' &&
      (matches(segment.center, segment.start) || matches(segment.center, segment.end)));
    default: return false;
  }
}

function dimensionChoice(sketch: Sketch, constraint: SketchConstraint): DimensionChoice | undefined {
  const {id} = constraint;
  switch (constraint.kind) {
    case 'dx':
      return isPresetSize(constraint)
        ? {id, label: sketch.geometry?.kind === 'mixed' ? 'Длина прямой части' : 'Ширина эскиза', value: Math.abs(constraint.value), unit: 'мм'}
        : {id, label: 'ΔX', value: constraint.value, unit: 'мм'};
    case 'dy':
      return isPresetSize(constraint)
        ? {id, label: 'Высота эскиза', value: Math.abs(constraint.value), unit: 'мм'}
        : {id, label: 'ΔY', value: constraint.value, unit: 'мм'};
    case 'distance':
      return {id, label: isRadius(sketch, constraint.a, constraint.b) ? 'Радиус эскиза' : 'Расстояние', value: constraint.value, unit: 'мм'};
    case 'angle':
      return {id, label: 'Угол', value: constraint.value, unit: '°'};
    default:
      return undefined;
  }
}

export function sketchDimensions(sketch: Sketch): DimensionChoice[] {
  return sketch.constraints.flatMap(constraint => dimensionChoice(sketch, constraint) ?? []);
}

function conflictIds(sketch: Sketch): string[] {
  const direct = [...linearDiagnostics(sketch).conflicts, ...dimensionConflicts(sketch.constraints)];
  const chain = direct.length ? direct : [
    ...lengthConflicts(sketch.constraints, sketch.geometry),
    ...angleConflicts(sketch.constraints),
  ];
  return [...new Set(chain.length ? chain : projectedLengthConflicts(sketch))];
}

export function editDimension(state: SketchModelState, sketchId: string, id: string, value: number): SketchModelState {
  const sketch = state.sketches.find(sketch => sketch.id === sketchId);
  if (!sketch) throw Error('Эскиз для изменения размера не найден');
  const constraint = sketch.constraints.find(constraint => constraint.id === id);
  const dimension = constraint && dimensionChoice(sketch, constraint);
  if (!constraint || !('value' in constraint) || !dimension) throw Error('Размер эскиза не найден');

  const presetSize = isPresetSize(constraint);
  if (!Number.isFinite(value)) throw Error(`${dimension.label}: введите конечное число`);
  if (dimension.unit === '°') {
    if (Math.abs(value) > 180) throw Error('Угол должен быть от −180 до 180°');
  } else if (constraint.kind === 'distance' || presetSize) {
    if (value < MIN_LENGTH || value > MAX_LENGTH) {
      throw Error(`${dimension.label}: введите значение от 0,00001 до 1 000 000 мм`);
    }
  } else if (Math.abs(value) > MAX_LENGTH) {
    throw Error(`${dimension.label}: введите значение от −1 000 000 до 1 000 000 мм`);
  }

  const storedValue = presetSize && constraint.value < 0 ? -value : value;
  const candidate = {
    ...sketch,
    constraints: sketch.constraints.map(other => other.id === id ? {...constraint, value: storedValue} : other),
  };
  const solved = solveSketch(candidate);
  if (solved.status === 'inconsistent') {
    const conflicts = conflictIds(candidate);
    const detail = conflicts.length ? `Конфликтующие ограничения: ${conflicts.join(', ')}` : solved.message;
    throw Error(`${dimension.label}: ${detail ?? 'противоречивые ограничения'}`);
  }
  return upsertSketch(state, {...candidate, points: solved.points});
}
