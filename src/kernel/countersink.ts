import type {Counterbore, Countersink} from './types';

const MIN_LENGTH = 1e-5;

export function countersinkHeight(boreDiameter: number, sink: Countersink): number {
 return (sink.diameter - boreDiameter) / 2 / Math.tan(sink.angle * Math.PI / 360);
}

export function validateCountersink(boreDiameter: number, sink: Countersink, depth: number): number {
 if (!sink || typeof sink !== 'object' || Array.isArray(sink) ||
     ![boreDiameter, sink.diameter, sink.angle, depth].every(Number.isFinite) ||
     boreDiameter <= 0 || (sink.diameter - boreDiameter) / 2 < MIN_LENGTH ||
     sink.angle <= 0 || sink.angle >= 180) {
  throw Error('Диаметр зенковки должен превышать диаметр отверстия, а угол быть между 0° и 180°');
 }

 const height = countersinkHeight(boreDiameter, sink);
 if (height < MIN_LENGTH || depth - height < MIN_LENGTH) {
  throw Error('Конус зенковки и цилиндрическая часть отверстия должны иметь глубину не менее 0.00001 мм');
 }
 return height;
}

export function validateCounterbore(boreDiameter: number, step: Counterbore, depth: number): void {
 // Compare input dimensions directly to avoid cancellation at the minimum step.
 if (!step || typeof step !== 'object' || Array.isArray(step) ||
     ![boreDiameter, step.diameter].every(Number.isFinite) || boreDiameter <= 0 ||
     step.diameter < boreDiameter + 2 * MIN_LENGTH) {
  throw Error('Диаметр цековки должен превышать диаметр отверстия минимум на 0.00002 мм');
 }
 if (![step.depth, depth].every(Number.isFinite) ||
     step.depth < MIN_LENGTH || depth < step.depth + MIN_LENGTH) {
  throw Error('Цековка и цилиндрическая часть отверстия должны иметь глубину не менее 0.00001 мм');
 }
}
