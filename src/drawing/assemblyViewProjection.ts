import {Quaternion, Vector3} from 'three';
import type {Point2} from './types';
import {createAssemblyEdgeOccluder,MAX_OCCLUSION_TRIANGLES,type ProjectedVertex} from './assemblyHiddenEdges';

export type AssemblyViewOrientation = 'front' | 'top' | 'right';
export const MAX_ASSEMBLY_VIEW_PATHS = 20_000;
export const MAX_PROJECTED_SEGMENTS = 1_000_000;
const projectedPrecision = 1e7;

type OccurrenceEdges = {
  position: readonly [number,number,number];
  quaternion: readonly [number,number,number,number];
  /** Consecutive pairs of XYZ vertices in source body coordinates. */
  lines: Float32Array;
  mesh?:{positions:Float32Array;indices:Uint32Array};
};

function viewVertex(point: Vector3, orientation: AssemblyViewOrientation): ProjectedVertex {
  switch (orientation) {
    case 'front': return [point.x,-point.y,point.z];
    case 'top': return [point.x,point.z,point.y];
    case 'right': return [-point.z,-point.y,point.x];
    default: throw Error('Неизвестная ориентация вида');
  }
}

function occurrenceProjector({position,quaternion,lines}:OccurrenceEdges,orientation:AssemblyViewOrientation) {
  if(lines.length%6||!position.every(Number.isFinite)||!quaternion.every(Number.isFinite)||
    Math.abs(Math.hypot(...quaternion)-1)>1e-9)throw Error('Некорректная геометрия вхождения');
  const rotation=new Quaternion(...quaternion),translation=new Vector3(...position),vertex=new Vector3();
  return (positions:Float32Array,offset:number):ProjectedVertex=>{
    vertex.set(positions[offset],positions[offset+1],positions[offset+2]).applyQuaternion(rotation).add(translation);
    const point=viewVertex(vertex,orientation);
    if(!point.every(Number.isFinite))throw Error('Превышен диапазон координат вида');
    return point;
  };
}

const paperPoint=(a:ProjectedVertex,b:ProjectedVertex,t:number):Point2=>[
  Math.round((a[0]+(b[0]-a[0])*t)*projectedPrecision)/projectedPrecision,
  Math.round((a[1]+(b[1]-a[1])*t)*projectedPrecision)/projectedPrecision,
];

/** Transform edge tessellation to paper axes; optionally clip against nearer mesh surfaces. */
export function projectAssemblyDrawingEdges(
  occurrences: readonly OccurrenceEdges[], orientation: AssemblyViewOrientation, scale: number, hideOccluded=false,
): {paths: Point2[][]; width: number; height: number} {
  if (!Number.isFinite(scale) || scale <= 0) throw Error('Масштаб вида должен быть положительным');
  const segmentCount = occurrences.reduce((total,occurrence)=>total+occurrence.lines.length/6,0);
  if (segmentCount>MAX_PROJECTED_SEGMENTS) throw Error('Слишком много рёбер для проекции сборки');
  const sources=occurrences.map(occurrence=>({occurrence,project:occurrenceProjector(occurrence,orientation)}));
  let visible:(a:ProjectedVertex,b:ProjectedVertex)=>[number,number][] = ()=>[[0,1]];
  if(hideOccluded){
    const triangles:[ProjectedVertex,ProjectedVertex,ProjectedVertex][]=[];
    for(const {occurrence,project} of sources){
      const mesh=occurrence.mesh;
      if(!mesh||mesh.positions.length%3||mesh.indices.length%3||!mesh.indices.length||
        !mesh.indices.every(index=>index<mesh.positions.length/3))throw Error('Нет корректных поверхностей для скрытия рёбер');
      if(triangles.length+mesh.indices.length/3>MAX_OCCLUSION_TRIANGLES)throw Error('Слишком много поверхностей для скрытия рёбер');
      const points=new Map<number,ProjectedVertex>();
      const point=(index:number)=>{
        const cached=points.get(index);
        if(cached)return cached;
        const value=project(mesh.positions,index*3);
        points.set(index,value);
        return value;
      };
      for(let offset=0;offset<mesh.indices.length;offset+=3){
        triangles.push([point(mesh.indices[offset]),point(mesh.indices[offset+1]),point(mesh.indices[offset+2])]);
      }
    }
    visible=createAssemblyEdgeOccluder(triangles);
  }
  const paths: [Point2,Point2][] = [];
  const seen = new Set<string>();
  let left=Infinity, top=Infinity, right=-Infinity, bottom=-Infinity;

  for (const {occurrence:{lines},project} of sources) {
    for (let offset=0;offset<lines.length;offset+=6) {
      const first=project(lines,offset),second=project(lines,offset+3);
      if(hideOccluded&&first[0]===second[0]&&first[1]===second[1])continue;
      for(const [low,high] of visible(first,second)){
        const start=paperPoint(first,second,low),end=paperPoint(first,second,high);
        const a=start.join(','),b=end.join(',');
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
