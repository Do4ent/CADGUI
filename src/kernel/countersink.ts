import type {Countersink} from './types';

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
