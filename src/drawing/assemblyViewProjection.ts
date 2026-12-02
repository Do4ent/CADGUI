import {Quaternion, Vector3} from 'three';
import type {Point2} from './types';
import {createAssemblyEdgeOccluder,MAX_OCCLUSION_TRIANGLES,type ProjectedVertex} from './assemblyHiddenEdges';

export type AssemblyViewEdgeMode = 'all' | 'hide' | 'dashed';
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

type Segment = [Point2,Point2];
type Interval = [number,number];

function mergeIntervals(intervals:Interval[]):Interval[] {
  const merged:Interval[]=[];
  for(const [low,high] of intervals.sort((a,b)=>a[0]-b[0])){
    const last=merged.at(-1);
    if(last&&low<=last[1])last[1]=Math.max(last[1],high);
    else merged.push([low,high]);
  }
  return merged;
}

// Use the original projected support, since clipping and rounding can change a fragment's slope.
function projectedSupport(first:ProjectedVertex,second:ProjectedVertex) {
  const dx=second[0]-first[0],dy=second[1]-first[1];
  const axis=Math.abs(dx)>=Math.abs(dy)?0:1;
  const slope=axis===0?dy/dx:dx/dy;
  const intercept=first[1-axis]-slope*first[axis];
  return {axis,slope,origin:first,key:`${axis}:${Math.round(slope*1e12)}:${Math.round(intercept*projectedPrecision)}`};
}

type ProjectedSupport = ReturnType<typeof projectedSupport>;

function removeVisibleOverlap(
  visible:Map<string,Interval[]>,hidden:Iterable<{segment:Segment;support:ProjectedSupport}>,
):Segment[]{
  const groups=new Map<string,{support:ProjectedSupport;intervals:Interval[]}>();
  for(const {segment:[a,b],support} of hidden){
    const group=groups.get(support.key)??{support,intervals:[]};
    group.intervals.push([Math.min(a[support.axis],b[support.axis]),Math.max(a[support.axis],b[support.axis])]);
    groups.set(support.key,group);
  }
  const result:Segment[]=[];
  for(const [key,{support:{axis,slope,origin},intervals}] of groups){
    const solid=mergeIntervals(visible.get(key)??[]);
    const point=(along:number):Point2=>{
      const across=Math.round((origin[1-axis]+slope*(along-origin[axis]))*projectedPrecision)/projectedPrecision;
      return axis===0?[along,across]:[across,along];
    };
    let index=0;
    for(const [low,high] of mergeIntervals(intervals)){
      let start=low;
      while(index<solid.length&&solid[index][1]<=start)index++;
      while(index<solid.length&&solid[index][0]<high){
        const [solidStart,solidEnd]=solid[index];
        if(solidStart>start)result.push([point(start),point(solidStart)]);
        start=Math.max(start,solidEnd);
        if(start>=high)break;
        index++;
      }
      if(start<high)result.push([point(start),point(high)]);
    }
  }
  return result;
}

/** Transform edge tessellation to paper axes; optionally clip against nearer mesh surfaces. */
export function projectAssemblyDrawingEdges(
  occurrences: readonly OccurrenceEdges[], orientation: AssemblyViewOrientation, scale: number, hideOccluded:boolean|'dashed'=false,
): {paths: Point2[][]; hiddenPaths?: Point2[][]; width: number; height: number} {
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
  const pendingHidden=new Map<string,{segment:Segment;support:ProjectedSupport}>();
  const visibleIntervals=new Map<string,Interval[]>();
  const seen = new Set<string>();
  const add=(start:Point2,end:Point2,support?:ProjectedSupport,hidden=false)=>{
    const a=start.join(','),b=end.join(',');
    if(a===b)return;
    const key=a<b?a+';'+b:b+';'+a;
    if(seen.has(key))return;
    if(hidden&&support){
      if(pendingHidden.has(key))return;
      pendingHidden.set(key,{segment:[start,end],support});
    }else{
      pendingHidden.delete(key);
      seen.add(key);
      paths.push([start,end]);
      if(support){
        const intervals=visibleIntervals.get(support.key)??[];
        intervals.push([Math.min(start[support.axis],end[support.axis]),Math.max(start[support.axis],end[support.axis])]);
        visibleIntervals.set(support.key,intervals);
      }
    }
    if(seen.size+pendingHidden.size>MAX_ASSEMBLY_VIEW_PATHS)throw Error('Слишком много линий для вида сборки');
  };

  for (const {occurrence:{lines},project} of sources) {
    for (let offset=0;offset<lines.length;offset+=6) {
      const first=project(lines,offset),second=project(lines,offset+3);
      if(hideOccluded&&first[0]===second[0]&&first[1]===second[1])continue;
      const support=hideOccluded==='dashed'?projectedSupport(first,second):undefined;
      const intervals=visible(first,second);
      let t=0;
      for(const [low,high] of intervals){
        if(hideOccluded==='dashed'&&low>t)add(paperPoint(first,second,t),paperPoint(first,second,low),support,true);
        add(paperPoint(first,second,low),paperPoint(first,second,high),support);
        t=high;
      }
      if(hideOccluded==='dashed'&&t<1)add(paperPoint(first,second,t),paperPoint(first,second,1),support,true);
    }
  }
  const hiddenPaths=removeVisibleOverlap(visibleIntervals,pendingHidden.values());
  if(paths.length+hiddenPaths.length>MAX_ASSEMBLY_VIEW_PATHS)throw Error('Слишком много линий для вида сборки');
  if(!paths.length&&!hiddenPaths.length)throw Error('Нет рёбер для построения вида сборки');
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(const [start,end] of [...paths,...hiddenPaths]){
    left=Math.min(left,start[0],end[0]);
    top=Math.min(top,start[1],end[1]);
    right=Math.max(right,start[0],end[0]);
    bottom=Math.max(bottom,start[1],end[1]);
  }
  const width=(right-left)*scale;
  const height=(bottom-top)*scale;
  if (!Number.isFinite(width) || !Number.isFinite(height) || (width===0 && height===0)) {
    throw Error('Превышен диапазон размеров вида');
  }
  const normalize=(path:Point2[]):Point2[]=>path.map(([x,y])=>[(x-left)*scale,(y-top)*scale]);
  return {
    paths:paths.map(normalize),
    ...(hideOccluded==='dashed'?{hiddenPaths:hiddenPaths.map(normalize)}:{}),
    width,height,
  };
}
