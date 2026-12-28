import type {OcctKernel, ShapeHandle} from 'occt-wasm';
import {sheetMetrics, validateSheet, type SheetParameters} from './sheetParameters';

/** Equal and opposite turns. All three straight lengths stop at tangency. */
export type ZSheetParameters = SheetParameters & {web: number};

export function zSheetMetrics(parameters: ZSheetParameters) {
  const {web, ...sheet} = parameters;
  const p = validateSheet(sheet);
  if (!Number.isFinite(web) || web < 0.01 || web > 100000) throw Error('Длина стенки должна быть от 0,01 до 100 000 мм');
  if (p.angle > 90) throw Error('Угол сгиба Z-профиля должен быть от 1° до 90°');
  const first = sheetMetrics(p);
  const arcLength = (p.radius + p.thickness / 2) * p.angle * Math.PI / 180;
  return {
    allowancePerBend: first.allowance,
    flatLength: first.flatLength + web + first.allowance,
    bendCenters: [first.bendCenter, first.bendCenter + first.allowance + web],
    volume: first.volume + p.width * p.thickness * (web + arcLength),
  };
}

export function zSheetSolid(k: OcctKernel, p: ZSheetParameters): ShapeHandle {
  zSheetMetrics(p);
  const angle = p.angle * Math.PI / 180;
  const sin = Math.sin(angle), cos = Math.cos(angle);
  const outer = p.radius + p.thickness;
  const point = (x: number, y: number) => ({x, y, z: 0});
  const normal = {x: 0, y: 0, z: 1};
  const first = point(p.inlet, outer);
  const second = point(first.x + (outer + p.radius) * sin + p.web * cos,
                       first.y - (outer + p.radius) * cos + p.web * sin);
  // A continuous side changes from outside to inside at the reverse bend.
  function side(r1: number, r2: number) {
    const start = point(0, first.y - r1);
    const end = point(second.x + p.outlet, second.y + r2);
    const a = point(first.x + r1 * sin, first.y - r1 * cos);
    const b = point(second.x - r2 * sin, second.y + r2 * cos);
    const halfPi = Math.PI / 2;
    return {start, end, edges: [
      k.makeLineEdge(start, point(first.x, start.y)),
      k.makeCircleArc(first, normal, r1, 3 * halfPi, 3 * halfPi + angle),
      k.makeLineEdge(a, b),
      k.reverseShape(k.makeCircleArc(second, normal, r2, halfPi, halfPi + angle)),
      k.makeLineEdge(point(second.x, end.y), end),
    ]};
  }
  const lower = side(outer, p.radius), upper = side(p.radius, outer);
  const wire = k.makeWire([
    ...lower.edges, k.makeLineEdge(lower.end, upper.end),
    ...upper.edges.reverse().map(edge => k.reverseShape(edge)),
    k.makeLineEdge(upper.start, lower.start),
  ]);
  return k.extrude(k.makeFace(wire), 0, 0, p.width);
}
