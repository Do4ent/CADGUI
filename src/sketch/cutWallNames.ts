import type {PlanarFaceDescriptor} from '../kernel/types';
import type {sketchCutTool} from './cutTool';
import {sketchNormal, sketchPointToWorld} from './model';
import {boundarySignedArea} from './region';
import type {Sketch, SketchCut, SketchModelState} from './types';

type Name = {key: string; label: string};

// Segment order is the sourceBoundary order used to construct sketchRegion.
function endpoints(sketch: Sketch, i: number) {
  const g = sketch.geometry;
  if (!g) return {start: sketch.points[i].id, end: sketch.points[(i+1) % sketch.points.length].id};
  if (g.kind === 'mixed') {
    const segment = g.segments[i];
    if (segment.kind === 'line') return segment;
  }
  if (g.kind === 'arc') {
    if (i === 0) return {start: g.center, end: g.start};
    if (i === 2) return {start: g.end, end: g.center};
  }
}

/** Identify straight walls on the untrimmed tool, before subtraction can
 * shorten or split them. Each rectangular wall has its centroid halfway
 * along the segment and halfway through the signed tool depth. */
export function cutWallNames(
  state: SketchModelState, cut: SketchCut, tool: Awaited<ReturnType<typeof sketchCutTool>>,
  planes: readonly PlanarFaceDescriptor[],
): Map<number, Name> {
  const names = new Map<number, Name>();
  const used = new Set<number>();
  const outer = state.sketches.find(s => s.id === cut.sketchId)!;
  const axis = sketchNormal(tool.plane);
  const boundaries = [tool.region.outer, ...tool.region.holes];
  const sources = [outer.id, ...(outer.holes ?? [])];
  for (const [j, boundary] of boundaries.entries()) {
    if (boundary.kind !== 'wire') continue;
    const sketch = state.sketches.find(s => s.id === sources[j]);
    if (!sketch) continue;
    const direction = Math.sign(boundarySignedArea(boundary)) * (j === 0 ? 1 : -1);
    for (const [i, edge] of boundary.edges.entries()) {
      if (edge.kind !== 'line') continue;
      const segment = endpoints(sketch, i);
      if (!segment) continue;
      const [x, y] = edge.start;
      const dx = edge.end[0]-x, dy = edge.end[1]-y;
      const scale = direction / Math.hypot(dx, dy);
      const normal = sketchPointToWorld(tool.plane, [0,0,0], [dy*scale, -dx*scale]);
      const center = sketchPointToWorld(tool.plane, tool.origin, [x+dx/2, y+dy/2]);
      const matches = planes.filter(face =>
        normal.every((n,k) => Math.abs(face.normal[k]-n) <= 1e-9) &&
        center.every((c,k) => Math.abs(face.origin[k]-c-axis[k]*tool.depth/2) <= 1e-6));
      if (matches.length !== 1) continue;
      const index = matches[0].faceIndex;
      if (used.has(index)) {
        names.delete(index);
        continue;
      }
      used.add(index);
      const {start, end} = segment;
      const key = JSON.stringify([cut.id, cut.sketchId, 'cut-wall', sketch.id,
        'id' in segment ? segment.id : null, ...[start, end].sort()]);
      names.set(index, {key: 'face:' + key, label: 'Стенка вырезания · ' + sketch.name + ' · ' + start + ' → ' + end});
    }
  }
  return names;
}
