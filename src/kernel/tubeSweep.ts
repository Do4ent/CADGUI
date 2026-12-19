import type {OcctKernel, ShapeHandle, Vec3} from 'occt-wasm';
import type {BentTube} from './tubeParameters';

/** Sweep a validated annular section along the tangent centerline. */
export function tubeSweep(k: OcctKernel, p: BentTube): ShapeHandle {
  const angle = p.angle * Math.PI / 180;
  const start = {x: 0, y: 0, z: 0};
  const bendStart = {x: p.inlet, y: 0, z: 0};
  const bendEnd = {
    x: p.inlet + p.radius * Math.sin(angle),
    y: 2 * p.radius * Math.sin(angle / 2) ** 2,
    z: 0,
  };
  const end = {
    x: bendEnd.x + p.outlet * Math.cos(angle),
    y: bendEnd.y + p.outlet * Math.sin(angle),
    z: 0,
  };
  // On the +Z-oriented circle, the bottom point has tangent +X.
  const arcStart = 3 * Math.PI / 2;
  const spine = k.makeWire([
    k.makeLineEdge(start, bendStart),
    k.makeCircleArc({x: p.inlet, y: p.radius, z: 0}, {x: 0, y: 0, z: 1}, p.radius, arcStart, arcStart + angle),
    k.makeLineEdge(bendEnd, end),
  ]);

  const normal: Vec3 = {x: 1, y: 0, z: 0};
  const outerRadius = p.diameter / 2;
  const outer = k.makeWire([k.makeCircleEdge(start, normal, outerRadius)]);
  const inner = k.makeWire([k.makeCircleEdge(start, normal, outerRadius - p.wall)]);
  const section = k.addHolesInFace(k.makeFace(outer), [inner]);
  return k.pipe(section, spine);
}
