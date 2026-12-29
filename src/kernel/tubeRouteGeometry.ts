import {Arc, Point, Polygon, Segment} from '@flatten-js/core';
import {planarTubeMetrics, routeSegments, type PlanarTubeRoute, type RouteSegment} from './tubeSweep';
export type {RouteSegment} from './tubeSweep';

// For a planar sweep, the outer envelope in XY is a rectangle or an
// annular sector. Flat ends avoid false contacts at short tangent runs.
function footprint({start,end,arc}:RouteSegment, half:number):Polygon {
  if (arc) {
    const {center,radius,arcStart,sweep} = arc;
    const c = new Point(center.x,center.y);
    const stop = arcStart + Math.abs(sweep);
    const outer = new Arc(c,radius+half,arcStart,stop,true);
    const inner = new Arc(c,radius-half,stop,arcStart,false);
    return new Polygon([outer,new Segment(outer.end,inner.start),inner,new Segment(inner.end,outer.start)]);
  }
  const dx = end.x-start.x, dy = end.y-start.y;
  const scale = half/Math.hypot(dx,dy);
  const offset = (p:typeof start, sign:number) =>
    new Point(p.x-sign*dy*scale,p.y+sign*dx*scale);
  return new Polygon([offset(start,1),offset(start,-1),offset(end,-1),offset(end,1)]);
}

export function inspectRoute(p:PlanarTubeRoute):{segments:RouteSegment[]; conflict?:[number,number]} {
  const segments = routeSegments(p);
  const shapes = segments.map(segment => footprint(segment,p.diameter/2));
  const bounds = shapes.map(shape => shape.box);
  // Neighbors share a cap by construction. Other contacts (including
  // tangency) would join distinct stations of the same sweep.
  for (let j=2;j<shapes.length;j++) {
    for (let i=0;i<j-1;i++) {
      if (!bounds[i].intersect(bounds[j])) continue;
      const a=shapes[i], b=shapes[j];
      if (a.intersect(b).length || a.contains(b.vertices[0]) || b.contains(a.vertices[0])) {
        return {segments,conflict:[i,j]};
      }
    }
  }
  return {segments};
}

export function checkRouteClearance(p:PlanarTubeRoute) {
  planarTubeMetrics(p);
  const {conflict} = inspectRoute(p);
  if (conflict) throw Error(`Самопересечение трубы на участках ${conflict[0]+1} и ${conflict[1]+1}`);
}
