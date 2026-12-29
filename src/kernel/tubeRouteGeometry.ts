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

type Pair = [number,number];
type XY = {x:number; y:number};
type RouteInspection = {
  segments:RouteSegment[];
  clearance:number;
  closest:Pair;
  conflict?:Pair;
  /** Endpoints of the same shortest segment used for the measured gap, in model mm. */
  clearanceLine?:[XY,XY];
};

// Use the geometry library's default millimeter tolerance at the inclusive limit.
const gapTolerance = 1e-6;

export function inspectRoute(p:PlanarTubeRoute):RouteInspection {
  const segments = routeSegments(p);
  const shapes = segments.map(segment => footprint(segment,p.diameter/2));
  const bounds = shapes.map(shape => shape.box);
  let clearance = Infinity;
  let nearest:Segment | undefined;
  // Every valid route has at least an inlet, a bend and an outlet.
  let closest:Pair = [0,2];
  for (let j=2;j<shapes.length;j++) {
    for (let i=0;i<j-1;i++) {
      const u=bounds[i], v=bounds[j];
      // The distance between bounding boxes is a lower bound. Keep the
      // earlier pair on ties, including when several contacts exist.
      const dx=Math.max(0,u.xmin-v.xmax,v.xmin-u.xmax);
      const dy=Math.max(0,u.ymin-v.ymax,v.ymin-u.ymax);
      if (Math.hypot(dx,dy) >= clearance) continue;
      const a=shapes[i], b=shapes[j];
      if (u.intersect(v) && (a.intersect(b).length || a.contains(b.vertices[0]) || b.contains(a.vertices[0]))) {
        return {segments,clearance:0,closest:[i,j],conflict:[i,j]};
      }
      const [distance,line] = a.distanceTo(b);
      if (!Number.isFinite(distance)) throw Error('Не удалось измерить зазор трубы');
      if (!nearest || distance === 0 || distance < clearance - Number.EPSILON * 32 * Math.max(1, clearance)) {
        closest=[i,j];
        clearance=distance;
        nearest=line;
      }
    }
  }
  const violation = clearance===0 || clearance + gapTolerance < (p.minClearance ?? 0);
  const result:RouteInspection = {segments,clearance,closest,conflict:violation?closest:undefined};
  if (nearest && clearance>0) {
    const {start,end}=nearest;
    result.clearanceLine=[{x:start.x,y:start.y},{x:end.x,y:end.y}];
  }
  return result;
}

export function checkRouteClearance(p:PlanarTubeRoute) {
  planarTubeMetrics(p);
  const {conflict,clearance} = inspectRoute(p);
  if (!conflict) return;
  const reason=clearance===0?'Самопересечение трубы':'Недостаточный зазор трубы';
  throw Error(`${reason} на участках ${conflict[0]+1} и ${conflict[1]+1}`);
}
