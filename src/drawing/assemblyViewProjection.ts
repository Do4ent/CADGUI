import {Quaternion, Vector3} from 'three';
import type {Point2} from './types';

export type AssemblyViewOrientation = 'front' | 'top' | 'right';
export const MAX_ASSEMBLY_VIEW_PATHS = 20_000;
export const MAX_PROJECTED_SEGMENTS = 1_000_000;
const projectedPrecision = 1e7;

type OccurrenceEdges = {
  position: readonly [number,number,number];
  quaternion: readonly [number,number,number,number];
  /** Consecutive pairs of XYZ vertices in source body coordinates. */
  lines: Float32Array;
};

function viewPoint(point: Vector3, orientation: AssemblyViewOrientation): Point2 {
  switch (orientation) {
    case 'front': return [point.x,-point.y];
    case 'top': return [point.x,point.z];
    case 'right': return [-point.z,-point.y];
    default: throw Error('Неизвестная ориентация вида');
  }
}

/** Transform exact-body edge tessellation to paper axes and normalize to the upper left. */
export function projectAssemblyDrawingEdges(
  occurrences: readonly OccurrenceEdges[], orientation: AssemblyViewOrientation, scale: number,
): {paths: Point2[][]; width: number; height: number} {
  if (!Number.isFinite(scale) || scale <= 0) throw Error('Масштаб вида должен быть положительным');
  const segmentCount = occurrences.reduce((total,occurrence)=>total+occurrence.lines.length/6,0);
  if (segmentCount>MAX_PROJECTED_SEGMENTS) throw Error('Слишком много рёбер для проекции сборки');
  const paths: [Point2,Point2][] = [];
  const seen = new Set<string>();
  let left=Infinity, top=Infinity, right=-Infinity, bottom=-Infinity;

  for (const occurrence of occurrences) {
    const {position,quaternion,lines}=occurrence;
    if (lines.length%6 || !position.every(Number.isFinite) || !quaternion.every(Number.isFinite) ||
        Math.abs(Math.hypot(...quaternion)-1)>1e-9) throw Error('Некорректная геометрия вхождения');
    const rotation = new Quaternion(...quaternion);
    const translation = new Vector3(...position);
    const vertex = new Vector3();
    const projected = (offset:number):Point2 => {
      vertex.set(lines[offset],lines[offset+1],lines[offset+2]).applyQuaternion(rotation).add(translation);
      const [x,y]=viewPoint(vertex,orientation);
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw Error('Превышен диапазон координат вида');
      return [Math.round(x*projectedPrecision)/projectedPrecision,Math.round(y*projectedPrecision)/projectedPrecision];
    };
    for (let offset=0;offset<lines.length;offset+=6) {
      const start=projected(offset);
      const end=projected(offset+3);
      const a=start.join(',');
      const b=end.join(',');
      if (a===b) continue;
      const key=a<b?a+';'+b:b+';'+a;
      if (seen.has(key)) continue;
      seen.add(key);
      if (seen.size>MAX_ASSEMBLY_VIEW_PATHS) throw Error('Слишком много линий для вида сборки');
      paths.push([start,end]);
      left=Math.min(left,start[0],end[0]);
      top=Math.min(top,start[1],end[1]);
      right=Math.max(right,start[0],end[0]);
      bottom=Math.max(bottom,start[1],end[1]);
    }
  }
  if (!paths.length) throw Error('Нет рёбер для построения вида сборки');
  const width=(right-left)*scale;
  const height=(bottom-top)*scale;
  if (!Number.isFinite(width) || !Number.isFinite(height) || (width===0 && height===0)) {
    throw Error('Превышен диапазон размеров вида');
  }
  return {
    paths:paths.map(path=>path.map(([x,y])=>[(x-left)*scale,(y-top)*scale])),
    width,height,
  };
}
