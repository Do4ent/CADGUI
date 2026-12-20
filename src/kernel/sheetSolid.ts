import type {OcctKernel, ShapeHandle} from 'occt-wasm';
import type {SheetParameters} from './sheetParameters';

/**
 * Extrude a validated single-bend cross-section through the sheet width.
 * The outer inlet edge starts at the origin and runs along +X.
 */
export function sheetSolid(k: OcctKernel, p: SheetParameters): ShapeHandle {
  const angle = p.angle * Math.PI / 180;
  const outerRadius = p.radius + p.thickness;
  const center = {x: p.inlet, y: outerRadius, z: 0};
  const normal = {x: 0, y: 0, z: 1};
  const arcStart = 3 * Math.PI / 2;
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);

  function side(radius: number) {
    const y = outerRadius - radius;
    const start = {x: 0, y, z: 0};
    const bendStart = {x: p.inlet, y, z: 0};
    const bendEnd = {
      x: p.inlet + radius * sin,
      y: y + 2 * radius * Math.sin(angle / 2) ** 2,
      z: 0,
    };
    const end = {x: bendEnd.x + p.outlet * cos, y: bendEnd.y + p.outlet * sin, z: 0};
    return {start, bendStart, bendEnd, end};
  }

  const outer = side(outerRadius);
  const inner = side(p.radius);
  const outerArc = k.makeCircleArc(center, normal, outerRadius, arcStart, arcStart + angle);
  const innerArc = k.makeCircleArc(center, normal, p.radius, arcStart, arcStart + angle);
  const outline = k.makeWire([
    k.makeLineEdge(outer.start, outer.bendStart),
    outerArc,
    k.makeLineEdge(outer.bendEnd, outer.end),
    k.makeLineEdge(outer.end, inner.end),
    k.makeLineEdge(inner.end, inner.bendEnd),
    k.reverseShape(innerArc),
    k.makeLineEdge(inner.bendStart, inner.start),
    k.makeLineEdge(inner.start, outer.start),
  ]);
  return k.extrude(k.makeFace(outline), 0, 0, p.width);
}
