import type {ExactModelState, KernelOutput, KernelRequest} from './types';

export type BentTube = {
  kind: 'bend'; diameter: number; wall: number; radius: number; angle: number; inlet: number; outlet: number;
};
export type TubeReducer = {
  kind: 'reducer'; diameter: number; wall: number; endDiameter: number; length: number;
};
export type TubeParameters = BentTube | TubeReducer;

export function defaultTube(kind: TubeParameters['kind']): TubeParameters {
  return kind === 'bend'
    ? {kind, diameter: 20, wall: 2, radius: 40, angle: 90, inlet: 60, outlet: 40}
    : {kind, diameter: 40, wall: 2, endDiameter: 20, length: 60};
}

export function validateTube(value: unknown): TubeParameters {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Некорректные параметры трубы');
  const p = value as TubeParameters;
  if (p.kind !== 'bend' && p.kind !== 'reducer') throw Error('Неизвестный тип трубы');
  const keys = Object.keys(defaultTube(p.kind));
  if (Object.keys(p).length !== keys.length || keys.some(k => !Object.hasOwn(p, k))) {
    throw Error('Неверный набор параметров трубы');
  }
  for (const [key, n] of Object.entries(p)) {
    if (key !== 'kind' && key !== 'angle' && (typeof n !== 'number' || !Number.isFinite(n) || n < 0.01 || n > 100000)) {
      throw Error('Размеры трубы должны быть от 0,01 до 100 000 мм');
    }
  }
  const minDiameter = p.kind === 'bend' ? p.diameter : Math.min(p.diameter, p.endDiameter);
  if (2 * p.wall + 0.01 - minDiameter > 2 * Number.EPSILON * minDiameter) throw Error('Внутренний диаметр должен быть не меньше 0,01 мм');
  if (p.kind === 'bend') {
    if (!Number.isFinite(p.angle) || p.angle < 1 || p.angle > 180) throw Error('Угол гиба должен быть от 1° до 180°');
    if (p.radius <= p.diameter / 2) throw Error('Радиус гиба должен превышать половину наружного диаметра');
  } else if (Math.abs(p.diameter - p.endDiameter) > 200 * p.length) {
    throw Error('Слишком короткий переход для выбранных диаметров');
  } else if (p.diameter === p.endDiameter) {
    throw Error('Диаметры перехода должны различаться');
  }
  return {...p};
}

export function tubeMetrics(parameters: TubeParameters) {
  const p = validateTube(parameters);
  const cutLength = p.kind === 'bend'
    ? p.inlet + p.radius * p.angle * Math.PI / 180 + p.outlet : p.length;
  // A concentric reducer has constant radial wall and a linear diameter profile.
  const meanDiameter = p.kind === 'bend' ? p.diameter : (p.diameter + p.endDiameter) / 2;
  return {cutLength, volume: Math.PI * p.wall * (meanDiameter - p.wall) * cutLength};
}

// A loaded recipe must describe the stored shape before it can drive edits or
// surface exports. Never replace a mismatched body or rebind its face indices.
export async function verifyTubeBodies(
  model: ExactModelState, execute: (request: KernelRequest) => Promise<KernelOutput>,
): Promise<void> {
  for (const body of model.bodies) {
    if (!body.tube) continue;
    const rebuilt = await execute({op: 'tube', parameters: body.tube});
    if (typeof rebuilt === 'string' || rebuilt.brep !== body.brep) {
      throw Error('Параметры трубы не соответствуют сохранённой геометрии BREP');
    }
  }
}
