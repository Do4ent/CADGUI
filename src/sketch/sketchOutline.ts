import {regionBoundarySvg, regionViewBox} from './HoleContoursEditor';
import {sketchRegion, solveSketch} from './model';
import {mixedSvgEdges, sketchCurveSvg, sketchGeometryViewBox} from './SketchEditor';
import type {Sketch, SketchModelState} from './types';
export interface SketchOutline {path:string; bounds:[number,number,number,number]; point?:{x:number;y:number}}

export function sketchOutline(state: SketchModelState, sketch: Sketch): SketchOutline {
  try {
    const region = sketchRegion(state, sketch.id);
    return {
      path: [region.outer, ...region.holes].map(regionBoundarySvg).join(' '),
      bounds: regionViewBox(region),
    };
  } catch (error) {
    if (sketch.holes?.length) throw error;
  }

  // Open and non-extrudable sketches still have drawable geometry.
  const solved = {...sketch, points: solveSketch(sketch).points};
  const curve = sketchCurveSvg(solved);
  const mixed = mixedSvgEdges(solved);
  const polygon = solved.points.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${-point.y}`).join(' ');
  const point = solved.points.length === 1 ? solved.points[0] : undefined;
  return {
    path: curve?.path ?? (mixed.length
      ? mixed.map(edge => edge.path).join(' ')
      : polygon && `${polygon}${solved.closed ? ' Z' : ''}`),
    bounds: sketchGeometryViewBox(solved),
    point,
  };
}
