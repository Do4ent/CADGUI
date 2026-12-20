export type SheetParameters = {
  width: number; thickness: number; radius: number; angle: number;
  inlet: number; outlet: number; kFactor: number;
};

export function defaultSheet(): SheetParameters {
  return {width: 50, thickness: 2, radius: 4, angle: 90, inlet: 60, outlet: 40, kFactor: 0.4};
}

export function validateSheet(input: unknown): SheetParameters {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Некорректные параметры листа');
  const p = input as SheetParameters;
  const keys = Object.keys(defaultSheet()) as (keyof SheetParameters)[];
  if (Object.keys(p).length !== keys.length || keys.some(k => !Object.hasOwn(p, k) || !Number.isFinite(p[k]))) {
    throw Error('Проверьте параметры листовой детали');
  }
  if (p.kFactor < 0 || p.kFactor > 1) throw Error('K-фактор ANSI должен быть от 0 до 1');
  if (p.angle < 1 || p.angle > 180) throw Error('Угол сгиба должен быть от 1° до 180°');
  for (const n of [p.width, p.thickness, p.radius, p.inlet, p.outlet]) {
    if (n < 0.01 || n > 100000) throw Error('Размеры листа должны быть от 0,01 до 100 000 мм');
  }
  return {...p};
}

export function sheetMetrics(parameters: SheetParameters) {
  const p = validateSheet(parameters);
  const radians = p.angle * Math.PI / 180;
  const allowance = (p.radius + p.kFactor * p.thickness) * radians;
  // The neutral axis controls stock length. The geometric annular sector
  // occupies the same volume for every calibration of that axis.
  const volume = p.width * p.thickness * (p.inlet + p.outlet + (p.radius + p.thickness / 2) * radians);
  return {allowance, flatLength: p.inlet + allowance + p.outlet, bendCenter: p.inlet + allowance / 2, volume};
}
