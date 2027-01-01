import {validateCounterbore, validateCountersink} from '../kernel/countersink';
import {resolveMirrors} from './mirrorGeometry';
import type {MirrorLink} from './types';
import {suppressionFeatures,suppressedOutputIds,validateSuppressedFeatureRecords} from './suppressionValidation';
import {BODY_BOOLEAN_LIMIT,validateBodyBooleanFeatures} from './bodyBooleanValidation';
import {revolutionAxis} from './revolution';
export {revolutionAxis} from './revolution';
import {featureInputs,orderedRebuildFeatures,orderedSketchCuts,orderedSketchBodyFeatures,ownedSketchBodyIds,pruneDerivedCuts} from './cutGraph';
export {orderedSketchCuts,orderedSketchBodyFeatures,ownedSketchBodyIds} from './cutGraph';
import {sketchRegion} from './region';
export {sketchRegion,validateSketchRegion,boundarySignedArea} from './region';
import {parseMixedGeometry,mixedEdges} from './mixed';
import {constraintAxes, projectedTerms, solveNonlinearSketch} from './nonlinear';
import {metricThreads, type HoleThread} from './thread';
import type {DraftFeature,EdgeModifierFeature,ShellFeature,Sketch,SketchConstraint,SketchCut,SketchExtrusion,SketchModelState,SketchPlane,SketchSolveResult} from './types';
export type {DraftFeature,EdgeModifierFeature,ShellFeature,Sketch,SketchConstraint,SketchModelState,SketchPlane,SketchSolveResult} from './types';
const LIMIT=1e6,EPS=1e-8;
const fail=(message:string):never=>{throw Error('Эскиз: '+message);};
function obj(v:unknown,keys:string[]):Record<string,unknown>{if(!v||typeof v!=='object'||Array.isArray(v))return fail('ожидается объект');const r=v as Record<string,unknown>;if(Object.keys(r).some(k=>!keys.includes(k))||keys.some(k=>!Object.hasOwn(r,k)))fail('неподдерживаемые или отсутствующие поля');return r;}
export const SKETCH_TEXT_LIMIT = 256;
function text(v:unknown):string{if(typeof v!=='string'||!v.trim()||v.length>SKETCH_TEXT_LIMIT||/[\u0000-\u001f\u007f]/.test(v))return fail('некорректное имя/ID');return v;}
function num(v:unknown):number{if(typeof v!=='number'||!Number.isFinite(v)||Math.abs(v)>LIMIT)return fail('координата должна быть конечной в пределах ±1000000');return v;}
function list(v:unknown,max:number):unknown[]{if(!Array.isArray(v)||v.length>max||Array.from(v).some(x=>x===undefined))return fail('некорректный размер массива');return v;}
function unique(ids:string[]){if(new Set(ids).size!==ids.length)fail('повторяющийся ID');}
function parseMirrorLink(value:unknown):MirrorLink {
  const line = (value as MirrorLink | null)?.axis === 'line';
  const inner = !!value && typeof value === 'object' && Object.hasOwn(value,'ownerId');
  const r = obj(value,['sourceId','axis','offset',...(line?['angle']:[]),...(inner?['ownerId']:[])]);
  const axis = r.axis;
  if (axis !== 'u' && axis !== 'v' && axis !== 'line') return fail('неверная ось зеркальной связи');
  if (line && Math.abs(num(r.angle)) > 180) fail('неверный угол зеркальной связи');
  return {sourceId:text(r.sourceId),axis,offset:num(r.offset),
    ...(line?{angle:num(r.angle)}:{}),...(inner?{ownerId:text(r.ownerId)}:{})};
}

function parseSketch(v:unknown):Sketch{
 const linked=!!v&&typeof v==='object'&&Object.hasOwn(v,'mirrorLink');
 const rotated=!!v&&typeof v==='object'&&Object.hasOwn(v,'constraintAngle');
 const hasHoles=!!v&&typeof v==='object'&&Object.hasOwn(v,'holes');const hasGeometry=!!v&&typeof v==='object'&&Object.hasOwn(v,'geometry');const r=obj(v,['id','name','plane','origin','points','closed','constraints',...(linked?['mirrorLink']:[]),...(rotated?['constraintAngle']:[]),...(hasGeometry?['geometry']:[]),...(hasHoles?['holes']:[])]);const constraintAngle=rotated?num(r.constraintAngle):0;
 if(constraintAngle<=-180||constraintAngle>180)fail('неверный угол осей ограничений');
 if(!['XY','XZ','YZ'].includes(r.plane as string)||typeof r.closed!=='boolean')fail('неверная плоскость/замкнутость');const origin=list(r.origin,3).map(num);if(origin.length!==3)fail('нужно XYZ');const points=list(r.points,32).map(v=>{const p=obj(v,['id','x','y']);return{id:text(p.id),x:num(p.x),y:num(p.y)};});unique(points.map(p=>p.id));const ids=new Set(points.map(p=>p.id));const constraints=list(r.constraints,128).map(v=>{const k=(v as {kind?:string})?.kind,r=obj(v,k==='fixed'?['id','kind','pointId','x','y']:k==='dx'||k==='dy'||k==='distance'?['id','kind','a','b','value']:k==='equal-length'?['id','kind','a','b','c','d']:k==='angle'?['id','kind','a','b','c','d','value']:k==='tangent'?['id','kind','center','point','other']:['id','kind','a','b']);const id=text(r.id);if(k==='tangent'){const center=text(r.center),point=text(r.point),other=text(r.other);if(![center,point,other].every(id=>ids.has(id))||new Set([center,point,other]).size!==3)fail('неверные опоры касания');return{id,kind:k,center,point,other};}if(k==='fixed'){const pointId=text(r.pointId);if(!ids.has(pointId))fail('опора ограничения отсутствует');return{id,kind:k,pointId,x:num(r.x),y:num(r.y)};}if(!['horizontal','vertical','coincident','dx','dy','distance','equal-length','angle'].includes(k||''))return fail('неизвестное ограничение');const a=text(r.a),b=text(r.b);if(!ids.has(a)||!ids.has(b))fail('опора ограничения отсутствует');if(k==='equal-length'||k==='angle'){const c=text(r.c),d=text(r.d);if(!ids.has(c)||!ids.has(d))fail('опора ограничения отсутствует');if(k==='angle'){const value=num(r.value);if(value< -180||value>180)fail('угол от −180 до 180 градусов');return{id,kind:k,a,b,c,d,value};}return{id,kind:k,a,b,c,d};}if(k==='distance'&&num(r.value)<1e-5)fail('положительное расстояние от 0.00001');return k==='dx'||k==='dy'||k==='distance'?{id,kind:k,a,b,value:num(r.value)}:{id,kind:k,a,b};}) as SketchConstraint[];unique(constraints.map(c=>c.id));let geometry:Sketch['geometry'];if(hasGeometry){if((r.geometry as {kind?:string})?.kind==='mixed')geometry=parseMixedGeometry(r.geometry,ids,r.closed as boolean);else{const g=obj(r.geometry,(r.geometry as {kind?:string})?.kind==='circle'?['kind','center','rim']:['kind','center','start','end','ccw']);if(g.kind==='circle'){const center=text(g.center),rim=text(g.rim);if(points.length!==2||center===rim||!ids.has(center)||!ids.has(rim)||!r.closed)fail('окружность требует две разные точки и замкнутость');geometry={kind:'circle',center,rim};}else if(g.kind==='arc'){const center=text(g.center),start=text(g.start),end=text(g.end);if(points.length!==3||new Set([center,start,end]).size!==3||![center,start,end].every(id=>ids.has(id))||typeof g.ccw!=='boolean')fail('дуга требует центр, начало, конец и направление');geometry={kind:'arc',center,start,end,ccw:g.ccw as boolean};}else fail('неизвестная геометрия');}}for(const c of constraints)if(c.kind==='tangent'){if(geometry?.kind!=='mixed')fail('касание требует смешанный контур');const segments=(geometry as Extract<NonNullable<Sketch['geometry']>,{kind:'mixed'}>).segments;let valid=false;for(let i=0;i<segments.length;i++){const a=segments[i],b=segments[(i+1)%segments.length];const arc=a.kind==='arc'?a:b.kind==='arc'?b:null,line=a.kind==='line'?a:b.kind==='line'?b:null;if(arc&&line&&a.end===b.start&&c.point===a.end&&arc.center===c.center&&((line.start===c.point&&line.end===c.other)||(line.end===c.point&&line.start===c.other)))valid=true;}if(!valid)fail('касание требует соседние прямую и дугу с общей точкой');}return{id:text(r.id),name:text(r.name),plane:r.plane as SketchPlane,origin:origin as [number,number,number],closed:r.closed as boolean,points,constraints,...(linked?{mirrorLink:parseMirrorLink(r.mirrorLink)}:{}),...(constraintAngle?{constraintAngle}:{}),...(geometry?{geometry}:{}),...(hasHoles?{holes:list(r.holes,8).map(text)}:{})};}
export function solveSketch(source:Sketch):SketchSolveResult{const s=parseSketch(source);if(s.geometry||s.constraints.some(c=>c.kind==='distance'||c.kind==='equal-length'||c.kind==='angle'||c.kind==='tangent')){const result=solveNonlinearSketch(s);if(s.geometry&&s.geometry.kind!=='mixed'&&result.status!=='inconsistent'){const g=s.geometry,p=(id:string)=>result.points.find(p=>p.id===id)!,c=p(g.center),a=p(g.kind==='circle'?g.rim:g.start);if(Math.hypot(a.x-c.x,a.y-c.y)<1e-5||(g.kind==='arc'&&Math.hypot(a.x-p(g.end).x,a.y-p(g.end).y)<1e-5))return{...result,status:'inconsistent',message:'Вырожденная окружность или дуга'};}return result;}
 const frame=constraintAxes(s.constraintAngle);
 const n=s.points.length*2,x=s.points.flatMap(p=>[p.x,p.y]),rows:{a:number[];b:number}[]=[],index=new Map(s.points.map((p,i)=>[p.id,i*2]));const add=(terms:[string,number,number][],b:number)=>{const a=Array(n).fill(0);for(const[id,axis,value]of terms)a[index.get(id)!+axis]+=value;rows.push({a,b});};for(const c of s.constraints){if(c.kind==='fixed'){add([[c.pointId,0,1]],c.x);add([[c.pointId,1,1]],c.y);}else{if(c.kind==='tangent')continue;const axes=c.kind==='coincident'?[0,1]:[c.kind==='horizontal'||c.kind==='dy'?1:0];for(const axis of axes)add(projectedTerms(c.a,c.b,frame[axis]),c.kind==='dx'||c.kind==='dy'?c.value:0);}}
 const basis:{a:number[];b:number}[]=[],dot=(a:number[],b:number[])=>a.reduce((v,x,i)=>v+x*b[i],0);let redundant=0,inconsistent=false;for(const row of rows){const a=[...row.a];let b=row.b;for(let pass=0;pass<2;pass++)for(const q of basis){const d=dot(a,q.a);for(let i=0;i<n;i++)a[i]-=d*q.a[i];b-=d*q.b;}const norm=Math.hypot(...a);if(norm<1e-10){if(Math.abs(b)>EPS)inconsistent=true;else redundant++;}else basis.push({a:a.map(v=>v/norm),b:b/norm});}
 const initialResidual=Math.max(0,...rows.map(r=>Math.abs(dot(r.a,x)-r.b)));const solved=[...x];if(initialResidual>EPS)for(const q of basis){const delta=q.b-dot(q.a,x);for(let i=0;i<n;i++)solved[i]+=delta*q.a[i];}const residual=Math.max(0,...rows.map(r=>Math.abs(dot(r.a,solved)-r.b)));if(solved.some(v=>!Number.isFinite(v)||Math.abs(v)>LIMIT)||residual>EPS*10)inconsistent=true;const rank=basis.length,dof=n-rank;return{status:inconsistent?'inconsistent':dof?'under-constrained':'fully-constrained',dof,rank,redundant,residual,points:s.points.map((p,i)=>({id:p.id,x:solved[i*2],y:solved[i*2+1]})),...(inconsistent?{message:'Противоречивые ограничения или выход за допустимые координаты'}:{})};}
export function createSketchModelState():SketchModelState{return{version:1,units:'mm',sketches:[],extrusions:[]};}
export function createRectangleSketch(id:string,width=20,height=10):Sketch{num(width);num(height);if(width<1e-5||height<1e-5)fail('положительные размеры от 0.00001');const points=[{id:'p1',x:0,y:0},{id:'p2',x:width,y:0},{id:'p3',x:width,y:height},{id:'p4',x:0,y:height}];return parseSketch({id,name:'Прямоугольник',plane:'XY',origin:[0,0,0],closed:true,points,constraints:[{id:'h1',kind:'horizontal',a:'p1',b:'p2'},{id:'v1',kind:'vertical',a:'p2',b:'p3'},{id:'h2',kind:'horizontal',a:'p3',b:'p4'},{id:'v2',kind:'vertical',a:'p4',b:'p1'},{id:'fix',kind:'fixed',pointId:'p1',x:0,y:0},{id:'width',kind:'dx',a:'p1',b:'p2',value:width},{id:'height',kind:'dy',a:'p1',b:'p4',value:height}]});}
type Point = [number, number];

const MIN_RADIUS = 1e-5;
export const MIN_HOLE_DEPTH = 1e-5;
const RIGHT_ANGLE_TOLERANCE = 1e-9;

function rectangleEdges(points: Point[]) {
  const edges = points.map(([x, y], i) => {
    const [nextX, nextY] = points[(i + 1) % points.length];
    const length = Math.hypot(nextX - x, nextY - y);
    return {start: [x, y] as Point, ux: (nextX - x) / length, uy: (nextY - y) / length};
  });
  if (!edges.every(({ux, uy}, i) => {
    const next = edges[(i + 1) % edges.length];
    return Math.abs(ux * next.ux + uy * next.uy) <= RIGHT_ANGLE_TOLERANCE;
  })) return undefined;
  const winding = Math.sign(edges[0].ux * edges[1].uy - edges[0].uy * edges[1].ux);
  return {edges, winding};
}

type HoleEntry = Pick<SketchCut, 'countersink' | 'counterbore' | 'thread'>;

function parseHoleThread(value: unknown): HoleThread {
  const {size, depth, hand} = obj(value, ['size', 'depth', 'hand']);
  if (typeof size !== 'string' || (hand !== 'left' && hand !== 'right')) {
    return fail('некорректный размер или направление резьбы');
  }
  return {size, depth: num(depth), hand};
}

export function resolveHolePlacementDepth(
  profile: ReturnType<typeof rectangleEdges>, origin: [number, number, number],
  thickness: number, x: number, y: number, radius: number, depth: number, through: boolean,
  {countersink, counterbore, thread}: HoleEntry,
): number {
  if (!profile) throw Error('Отверстие требует исходное прямоугольное выдавливание в плоскости XY.');
  if (!Number.isFinite(radius) || radius < MIN_RADIUS) throw Error('Диаметр отверстия должен быть от 0.00002 мм.');
  if (through) {
    if (!Number.isFinite(thickness) || Math.abs(thickness) < MIN_HOLE_DEPTH) {
      throw Error('Недопустимая глубина выдавливания для сквозного отверстия.');
    }
  } else if (!Number.isFinite(depth) || depth < MIN_HOLE_DEPTH || depth >= Math.abs(thickness)) {
    throw Error('Глубина отверстия должна быть от 0.00001 мм и меньше глубины выдавливания.');
  }
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw Error('Укажите координаты центра отверстия.');

  const length = through ? Math.abs(thickness) : depth;
  const boreDiameter = 2 * radius;
  if (counterbore !== undefined) {
    if (countersink !== undefined) throw Error('Выберите зенковку или цековку.');
    validateCounterbore(boreDiameter, counterbore, length);
  }
  const recessDepth = countersink !== undefined
    ? validateCountersink(boreDiameter, countersink, length)
    : counterbore?.depth ?? 0;
  let threadRadius = 0;
  if (thread !== undefined) {
    const annotation = parseHoleThread(thread);
    const metric = metricThreads.find(item => item.size === annotation.size);
    if (!metric) throw Error('Выберите стандартный размер резьбы.');
    if (Math.abs(boreDiameter - metric.drill) > EPS) {
      throw Error(`Диаметр отверстия для резьбы ${metric.size} должен быть ${metric.drill} мм.`);
    }
    // Allow roundoff when the thread reaches the end of the cylinder.
    if (annotation.depth <= 0 || annotation.depth + recessDepth - length > 4 * Number.EPSILON * length) {
      throw Error('Глубина резьбы должна быть положительной и не превышать глубину цилиндрической части отверстия.');
    }
    threadRadius = Number(metric.size.slice(1)) / 2;
  }
  const entryRadius = (counterbore?.diameter ?? countersink?.diameter ?? boreDiameter) / 2;
  const {edges, winding} = profile;
  const [originX, originY] = origin;
  const localX = x - originX;
  const localY = y - originY;
  const clearance = Math.min(...edges.map(({start: [edgeX, edgeY], ux, uy}) =>
    winding * (ux * (localY - edgeY) - uy * (localX - edgeX)),
  ));
  const fits = clearance > entryRadius;
  if (!fits && counterbore) throw Error('Цековка должна быть полностью внутри грани выдавливания.');
  if (!fits && countersink) throw Error('Зенковка должна быть полностью внутри грани выдавливания.');
  if (!fits) throw Error('Вся окружность отверстия должна быть внутри грани выдавливания.');
  if (clearance <= threadRadius) throw Error('Наружный диаметр резьбы должен быть полностью внутри грани выдавливания.');
  return length;
}

export function holeRectangle(sketch: Sketch | undefined) {
 if (!sketch || sketch.plane !== 'XY' || !sketch.closed || sketch.geometry ||
     sketch.holes?.length || sketch.points.length !== 4) return undefined;
 try {
  return rectangleEdges(profilePoints(sketch));
 } catch {
  return undefined;
 }
}
function holeProfileDepth(source: Sketch, extrusion: SketchExtrusion, sketch: Sketch, depth: number, through: boolean, entry: HoleEntry): number {
 if (sketch.plane !== 'XY' || sketch.holes?.length || sketch.geometry?.kind !== 'circle') {
  throw Error('Отверстие требует один круглый профиль в плоскости XY.');
 }
 const circle = curvedProfile(sketch);
 if (circle?.kind !== 'circle') return fail('некорректный круглый профиль отверстия');
 const [x, y] = sketchPointToWorld(sketch.plane, sketch.origin, circle.center);
 return resolveHolePlacementDepth(holeRectangle(source), source.origin, extrusion.depth, x, y, circle.radius, depth, through, entry);
}
function parseSketchCut(value: unknown, sketches: readonly Sketch[], extrusions: readonly SketchExtrusion[]): SketchCut {
 const hasTargetCap=!!value&&typeof value==='object'&&Object.hasOwn(value,'targetCap');
 const hasBlindHole=!!value&&typeof value==='object'&&Object.hasOwn(value,'blindHole');
 const hasThroughHole=!!value&&typeof value==='object'&&Object.hasOwn(value,'throughHole');
 const hasCounterbore=!!value&&typeof value==='object'&&Object.hasOwn(value,'counterbore');
 const hasCountersink=!!value&&typeof value==='object'&&Object.hasOwn(value,'countersink');
 const hasThread=!!value&&typeof value==='object'&&Object.hasOwn(value,'thread');
 const cut=obj(value,['id','sketchId','bodyId','targetBodyId','depth',...(hasTargetCap?['targetCap']:[]),...(hasBlindHole?['blindHole']:[]),...(hasThroughHole?['throughHole']:[]),...(hasCountersink?['countersink']:[]),...(hasCounterbore?['counterbore']:[]),...(hasThread?['thread']:[])]);
 if(hasThread&&!hasBlindHole&&!hasThroughHole)return fail('резьба требует глухое или сквозное отверстие');
 const thread=hasThread?parseHoleThread(cut.thread):undefined;
 if(hasCounterbore&&!hasBlindHole&&!hasThroughHole)return fail('цековка требует глухое или сквозное отверстие');
 const step=hasCounterbore?obj(cut.counterbore,['diameter','depth']):undefined;
 const counterbore=step?{diameter:num(step.diameter),depth:num(step.depth)}:undefined;
 if(hasCountersink&&!hasBlindHole&&!hasThroughHole)return fail('зенковка требует глухое или сквозное отверстие');
 const sink=hasCountersink?obj(cut.countersink,['diameter','angle']):undefined;
 const countersink=sink?{diameter:num(sink.diameter),angle:num(sink.angle)}:undefined;
 if(hasBlindHole&&(cut.blindHole!==true||!hasTargetCap))return fail('глухое отверстие требует опору на грань выдавливания');
 if(hasThroughHole&&(cut.throughHole!==true||!hasTargetCap||hasBlindHole))return fail('сквозное отверстие требует опору на грань выдавливания и исключает глухое отверстие');
 const id=text(cut.id),sketchId=text(cut.sketchId),bodyId=text(cut.bodyId),targetBodyId=text(cut.targetBodyId),depth=num(cut.depth);
 const sketch=sketches.find(source=>source.id===sketchId);
 if(!sketch||bodyId===targetBodyId||Math.abs(depth)<1e-5)return fail('неверные опоры/глубина выреза');
 if(!hasTargetCap)return{id,sketchId,bodyId,targetBodyId,depth};

 const cap=obj(cut.targetCap,['featureId','role']);
 const featureId=text(cap.featureId),role=cap.role;
 if(role!=='start-cap'&&role!=='end-cap')return fail('неверная грань выдавливания');
 const extrusion=extrusions.find(feature=>feature.id===featureId&&feature.bodyId===targetBodyId);
 const source=extrusion&&sketches.find(item=>item.id===extrusion.sketchId);
 if(!extrusion||!source||source.plane!==sketch.plane)return fail('неверная опора на грань выдавливания');
 if(depth<1e-5)return fail('глубина выреза от грани должна быть положительной');
 const resolvedDepth=hasBlindHole||hasThroughHole?holeProfileDepth(source,extrusion,sketch,depth,hasThroughHole,{countersink,counterbore,thread}):depth;
 return {id,sketchId,bodyId,targetBodyId,depth:resolvedDepth,targetCap:{featureId,role},
  ...(hasThroughHole?{throughHole:true}:hasBlindHole?{blindHole:true}:{}),
  ...(countersink?{countersink}:{}),
  ...(counterbore?{counterbore}:{}),
  ...(thread?{thread}:{}),
 };
}
function parseEdgeModifier(value: unknown): EdgeModifierFeature {
 const raw=obj(value,['id','bodyId','sourceBodyId','edgeKey','kind','size']);
 const {kind,edgeKey}=raw;
 const size=num(raw.size);
 if(kind!=='fillet'&&kind!=='chamfer')return fail('неизвестная операция над ребром');
 // Named edges encode a pair of face keys, each of which can contain several IDs.
 if(typeof edgeKey!=='string'||!edgeKey.trim()||edgeKey.length>16384||/[\u0000-\u001f\u007f]/.test(edgeKey)){
  return fail('некорректный ключ ребра');
 }
 if(size<1e-5)return fail('размер обработки ребра должен быть не меньше 0.00001 мм');
 return {id:text(raw.id),bodyId:text(raw.bodyId),sourceBodyId:text(raw.sourceBodyId),edgeKey,kind,size};
}
function matchesExtrusionEdge(key: string, extrusion: SketchExtrusion, sketch: Sketch): boolean {
 if(sketch.geometry||!sketch.closed)return false;
 const faceKey=(...parts:string[])=>JSON.stringify([extrusion.id,sketch.id,...parts]);
 const start=faceKey('start-cap'),end=faceKey('end-cap');
 const sides=sketch.points.map(({id},index)=>faceKey(
  'side',...[id,sketch.points[(index+1)%sketch.points.length].id].sort(),
 ));
 const matchesPair=(a:string,b:string)=>key==='edge:'+JSON.stringify([a,b].sort());
 return sides.some((side,index)=>
  matchesPair(start,side)||matchesPair(end,side)||matchesPair(side,sides[(index+1)%sides.length]),
 );
}
function parseShellFeature(value: unknown): ShellFeature {
 const raw=obj(value,['id','bodyId','sourceBodyId','role','thickness','direction']);
 const {role,direction}=raw;
 const thickness=num(raw.thickness);
 if(role!=='start-cap'&&role!=='end-cap')return fail('неверная грань выдавливания');
 if(direction!=='inward'&&direction!=='outward')return fail('неверное направление оболочки');
 if(thickness<1e-5)return fail('толщина оболочки должна быть не меньше 0.00001 мм');
 return {id:text(raw.id),bodyId:text(raw.bodyId),sourceBodyId:text(raw.sourceBodyId),role,thickness,direction};
}
function parseDraftFeature(value: unknown): DraftFeature {
 const raw=obj(value,['id','bodyId','sourceBodyId','sketchId','startId','endId','neutralRole','angle']);
 const {neutralRole}=raw;
 const angle=num(raw.angle);
 if(neutralRole!=='start-cap'&&neutralRole!=='end-cap')return fail('неверная нейтральная грань уклона');
 if(angle===0||Math.abs(angle)>=90)return fail('модуль угла уклона должен быть больше 0 и меньше 90 градусов');
 return {
  id:text(raw.id),bodyId:text(raw.bodyId),sourceBodyId:text(raw.sourceBodyId),
  sketchId:text(raw.sketchId),startId:text(raw.startId),endId:text(raw.endId),neutralRole,angle,
 };
}
function solvedSketch(value:unknown):Sketch {
  const sketch=parseSketch(value);
  const solved=solveSketch(sketch);
  if(solved.status==='inconsistent') fail(solved.message!);
  return {...sketch,points:solved.points};
}

export function validateSketchModelState(v:unknown):SketchModelState{
const hasDraftFeatures=!!v&&typeof v==='object'&&Object.hasOwn(v,'draftFeatures');
const hasShellFeatures=!!v&&typeof v==='object'&&Object.hasOwn(v,'shellFeatures');
const hasEdgeModifiers=!!v&&typeof v==='object'&&Object.hasOwn(v,'edgeModifiers');
const hasRebuildOrder=!!v&&typeof v==='object'&&Object.hasOwn(v,'featureRebuildOrder');
const hasRootOrder=!!v&&typeof v==='object'&&Object.hasOwn(v,'rootFeatureOrder');
const hasDerivedOrder=!!v&&typeof v==='object'&&Object.hasOwn(v,'derivedFeatureOrder');const hasBodyBooleans=!!v&&typeof v==='object'&&Object.hasOwn(v,'bodyBooleans');const hasFusions=!!v&&typeof v==='object'&&Object.hasOwn(v,'fusions');const hasRevolutions=!!v&&typeof v==='object'&&Object.hasOwn(v,'revolutions');const hasSuppression=!!v&&typeof v==='object'&&Object.hasOwn(v,'suppressedFeatures');const hasCuts=!!v&&typeof v==='object'&&Object.hasOwn(v,'cuts');const r=obj(v,['version','units','sketches','extrusions',...(hasCuts?['cuts']:[]),...(hasRevolutions?['revolutions']:[]),...(hasFusions?['fusions']:[]),...(hasBodyBooleans?['bodyBooleans']:[]),...(hasEdgeModifiers?['edgeModifiers']:[]),...(hasShellFeatures?['shellFeatures']:[]),...(hasDraftFeatures?['draftFeatures']:[]),...(hasSuppression?['suppressedFeatures']:[]),...(hasDerivedOrder?['derivedFeatureOrder']:[]),...(hasRootOrder?['rootFeatureOrder']:[]),...(hasRebuildOrder?['featureRebuildOrder']:[])]);if(r.version!==1||r.units!=='mm')fail('неподдерживаемая версия или единицы');const sketches=list(r.sketches,20).map(solvedSketch);unique(sketches.map(s=>s.id));
if (sketches.some(s=>s.mirrorLink)) {
  const expected=resolveMirrors(sketches,solvedSketch);
  for(const [index,sketch] of sketches.entries()) {
    if(sketch.mirrorLink && !sameSnapshot(sketch,expected[index]))
      fail('зеркальная копия не соответствует исходному эскизу');
  }
}
const ids=new Set(sketches.map(s=>s.id));const extrusions=list(r.extrusions,50).map(v=>{const e=obj(v,['id','sketchId','bodyId','depth']),depth=num(e.depth),sketchId=text(e.sketchId);if(Math.abs(depth)<1e-5||!ids.has(sketchId))fail('неверная глубина или отсутствующий эскиз');return{id:text(e.id),sketchId,bodyId:text(e.bodyId),depth};});for(const e of extrusions){const source=sketches.find(s=>s.id===e.sketchId)!;if(source.geometry?.kind==='mixed')mixedProfile(source);else if(source.geometry)curvedProfile(source);else profilePoints(source);}const cuts=hasCuts?list(r.cuts,50).map(cut=>parseSketchCut(cut,sketches,extrusions)):undefined;const revolutions=hasRevolutions?list(r.revolutions,50).map(v=>{const f=obj(v,['id','sketchId','bodyId','axis','offset','angle']),axis=f.axis,offset=num(f.offset),angle=num(f.angle),sketchId=text(f.sketchId);if((axis!=='u'&&axis!=='v')||Math.abs(angle)<.0001||Math.abs(angle)>360||!ids.has(sketchId))return fail('неверные параметры вращения');return{id:text(f.id),sketchId,bodyId:text(f.bodyId),axis:axis as 'u'|'v',offset,angle};}):undefined;const fusions=hasFusions?list(r.fusions,50).map(v=>{const f=obj(v,['id','bodyId','aBodyId','bBodyId']),id=text(f.id),bodyId=text(f.bodyId),aBodyId=text(f.aBodyId),bBodyId=text(f.bBodyId);if(new Set([bodyId,aBodyId,bBodyId]).size!==3)fail('объединение требует разные входы и новый выход');return{id,bodyId,aBodyId,bBodyId};}):undefined;const bodyBooleans=hasBodyBooleans?validateBodyBooleanFeatures(r.bodyBooleans):undefined;
const edgeModifiers=hasEdgeModifiers?list(r.edgeModifiers,50).map(parseEdgeModifier):undefined;
const shellFeatures=hasShellFeatures?list(r.shellFeatures,50).map(parseShellFeature):undefined;
const draftFeatures=hasDraftFeatures?list(r.draftFeatures,50).map(parseDraftFeature):undefined;
const derivedFeatures=[...(cuts??[]),...(fusions??[]),...(bodyBooleans??[])];
const features=[...extrusions,...(revolutions??[]),...derivedFeatures,...(edgeModifiers??[]),...(shellFeatures??[]),...(draftFeatures??[])];
unique(features.map(feature=>feature.id));
unique(features.map(feature=>feature.bodyId));
const state:SketchModelState={
 version:1,units:'mm',sketches,extrusions,
 ...(hasCuts?{cuts}:{}),
 ...(hasRevolutions?{revolutions}:{}),
 ...(hasFusions?{fusions}:{}),
 ...(hasBodyBooleans?{bodyBooleans}:{}),
 ...(hasEdgeModifiers?{edgeModifiers}:{}),
 ...(hasShellFeatures?{shellFeatures}:{}),
 ...(hasDraftFeatures?{draftFeatures}:{}),
 ...(hasSuppression?{suppressedFeatures:validateSuppressedFeatureRecords(r.suppressedFeatures)}:{}),
 ...(hasDerivedOrder?{derivedFeatureOrder:list(r.derivedFeatureOrder,100+BODY_BOOLEAN_LIMIT).map(text)}:{}),
};
if(hasRootOrder){
 const rootIds=new Set([...extrusions,...(revolutions??[])].map(feature=>feature.id));
 const rootOrder=list(r.rootFeatureOrder,100).map(text);
 if(rootOrder.length!==rootIds.size||new Set(rootOrder).size!==rootIds.size||rootOrder.some(id=>!rootIds.has(id))){
  fail('порядок корневых операций должен содержать все выдавливания и вращения без повторов');
 }
 state.rootFeatureOrder=rootOrder;
}
const resolvedOrder=orderedSketchBodyFeatures(state);
if(state.derivedFeatureOrder&&(state.derivedFeatureOrder.length!==resolvedOrder.length||resolvedOrder.some((node,index)=>node.feature.id!==state.derivedFeatureOrder![index])))fail('порядок перестроения должен содержать все производные операции и учитывать их зависимости');
if(hasRebuildOrder){
 const rebuildOrder=list(r.featureRebuildOrder,200+BODY_BOOLEAN_LIMIT).map(text);
 state.featureRebuildOrder=rebuildOrder;
 const resolved=orderedRebuildFeatures(state);
 if(rebuildOrder.length!==resolved.length||resolved.some((node,index)=>node.feature.id!==rebuildOrder[index])){
  fail('единый порядок перестроения должен содержать все операции без повторов и учитывать их зависимости');
 }
}
if(edgeModifiers?.length){
 const eligibleSources=new Set(derivedFeatures.map(feature=>feature.bodyId));
 const modifierOutputs=new Set(edgeModifiers.map(feature=>feature.bodyId));
 for(const feature of edgeModifiers){
  if(eligibleSources.has(feature.sourceBodyId))continue;
  const extrusion=extrusions.find(item=>item.bodyId===feature.sourceBodyId);
  if(!extrusion)return fail('обработка ребра требует связанного выдавливания или булевой операции');
  const sketch=sketches.find(item=>item.id===extrusion.sketchId)!;
  if(!matchesExtrusionEdge(feature.edgeKey,extrusion,sketch)){
   fail('некорректный ключ ребра многоугольного выдавливания');
  }
 }
 if(resolvedOrder.some(node=>featureInputs(node).some(id=>modifierOutputs.has(id)))){
  fail('результат обработки ребра нельзя использовать в другой операции');
 }
}
if(shellFeatures?.length){
 const eligibleSources=new Set(extrusions.map(feature=>feature.bodyId));
 const shellOutputs=new Set(shellFeatures.map(feature=>feature.bodyId));
 if(shellFeatures.some(feature=>!eligibleSources.has(feature.sourceBodyId))){
  fail('оболочка требует результата связанного выдавливания');
 }
 if(resolvedOrder.some(node=>featureInputs(node).some(id=>shellOutputs.has(id)))){
  fail('результат оболочки нельзя использовать в другой операции');
 }
}
if(draftFeatures?.length){
 const draftOutputs=new Set(draftFeatures.map(feature=>feature.bodyId));
 for(const feature of draftFeatures){
  const extrusion=extrusions.find(item=>item.bodyId===feature.sourceBodyId);
  const sketch=sketches.find(item=>item.id===feature.sketchId);
  if(!sketch||extrusion?.sketchId!==sketch.id||sketch.geometry||!sketch.closed){
   return fail('уклон требует замкнутого многоугольного эскиза связанного выдавливания');
  }
  const points=sketch.points;
  const {startId,endId}=feature;
  if(!points.some(({id},index)=>{
   const next=points[(index+1)%points.length].id;
   return (id===startId&&next===endId)||(id===endId&&next===startId);
  })){
   fail('уклон требует двух соседних точек внешнего контура эскиза');
  }
 }
 if(resolvedOrder.some(node=>featureInputs(node).some(id=>draftOutputs.has(id)))){
  fail('результат уклона нельзя использовать в другой операции');
 }
}
if(hasSuppression){
 const suppressed=suppressedOutputIds(state);
 if(draftFeatures?.some(feature=>suppressed.has(feature.sourceBodyId))){
  fail('нельзя подавить исходное тело для уклона');
 }
 if(shellFeatures?.some(feature=>suppressed.has(feature.sourceBodyId))){
  fail('нельзя подавить исходное тело для оболочки');
 }
 if(edgeModifiers?.some(feature=>suppressed.has(feature.sourceBodyId))){
  fail('нельзя подавить исходное тело для обработки ребра');
 }
}
for(const c of cuts??[])sketchRegion(state,c.sketchId);
for(const f of revolutions??[])revolutionAxis(sketchRegion(state,f.sketchId),f.axis,f.offset,f.angle);
for(const s of sketches)if(s.holes){unique(s.holes);if(s.holes.length)sketchRegion(state,s.id);}
return state;
}
// Compare normalized snapshots, allowing only solver-scale roundoff across runtimes.
function sameSnapshot(a:unknown,b:unknown):boolean {
  if(a===b) return true;
  if(typeof a==='number' && typeof b==='number') return Math.abs(a-b)<=EPS;
  if(!a || !b || typeof a!=='object' || typeof b!=='object') return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length && keys.every(key=>Object.hasOwn(b,key)
    && sameSnapshot((a as Record<string,unknown>)[key],(b as Record<string,unknown>)[key]));
}

export function upsertSketch(state:SketchModelState,sketch:Sketch):SketchModelState {
  const s=validateSketchModelState(state), next=parseSketch(sketch);
  const index=s.sketches.findIndex(v=>v.id===next.id);
  if(next.mirrorLink || s.sketches[index]?.mirrorLink) fail('сначала разорвите зеркальную связь');
  const drivesCopies=s.sketches.some(v=>v.mirrorLink?.sourceId===next.id);
  if(drivesCopies && !sameSnapshot(s.sketches[index].holes??[],next.holes??[]))
    fail('перед изменением состава контуров разорвите зеркальную связь');
  if(index<0) s.sketches.push(next);
  else s.sketches[index]=drivesCopies?solvedSketch(next):next;
  if(drivesCopies) s.sketches=resolveMirrors(s.sketches,solvedSketch);
  return validateSketchModelState(s);
}

function releaseCopies(sketches:Sketch[], roots:Set<string>):Sketch[] {
  return sketches.map(item=>{
    if(!item.mirrorLink || !roots.has(item.mirrorLink.ownerId??item.id)) return item;
    const {mirrorLink, ...snapshot}=item;
    return snapshot;
  });
}

export function detachMirror(state:SketchModelState,sketchId:string):SketchModelState {
  const s=validateSketchModelState(state);
  const link=s.sketches.find(item=>item.id===sketchId)?.mirrorLink;
  if(!link || link.ownerId) fail('выберите связанную внешнюю копию');
  return validateSketchModelState({...s,sketches:releaseCopies(s.sketches,new Set([sketchId]))});
}

export function removeSketch(state:SketchModelState,id:string):SketchModelState {
  const s=validateSketchModelState(state);
  text(id);
  if(s.sketches.find(item=>item.id===id)?.mirrorLink?.ownerId)
    fail('перед удалением внутреннего контура разорвите зеркальную связь');
  // Freeze each directly affected family. Its consumers keep the same IDs and geometry.
  const roots=new Set([id]);
  for(const item of s.sketches) {
    if(item.mirrorLink?.sourceId===id) roots.add(item.mirrorLink.ownerId??item.id);
  }
  const removed=[...s.extrusions,...(s.cuts??[]),...(s.revolutions??[])]
    .filter(e=>e.sketchId===id).map(e=>e.bodyId);
  const next=pruneDerivedCuts(s,removed);
  const sketches=releaseCopies(next.sketches,roots).filter(v=>v.id!==id)
    .map(v=>v.holes?{...v,holes:v.holes.filter(h=>h!==id)}:v);
  return {...next,sketches};
}
export function removeSketchCut(state:SketchModelState,id:string):SketchModelState{const s=validateSketchModelState(state);text(id);return pruneDerivedCuts(s,(s.cuts??[]).filter(c=>c.id===id).map(c=>c.bodyId));}
export function removeSketchRevolution(state:SketchModelState,id:string):SketchModelState{const s=validateSketchModelState(state);text(id);return pruneDerivedCuts(s,(s.revolutions??[]).filter(f=>f.id===id).map(f=>f.bodyId));}
export function removeSketchFusion(state:SketchModelState,id:string):SketchModelState{const s=validateSketchModelState(state);text(id);return pruneDerivedCuts(s,(s.fusions??[]).filter(f=>f.id===id).map(f=>f.bodyId));}
export function removeSketchBodyBoolean(state:SketchModelState,id:string):SketchModelState{const s=validateSketchModelState(state);text(id);return pruneDerivedCuts(s,(s.bodyBooleans??[]).filter(f=>f.id===id).map(f=>f.bodyId));}
export function removeSketchEdgeModifier(state: SketchModelState, id: string): SketchModelState {
 const source=validateSketchModelState(state);
 text(id);
 return pruneDerivedCuts(source,(source.edgeModifiers??[]).filter(feature=>feature.id===id).map(feature=>feature.bodyId));
}
export function removeSketchShell(state: SketchModelState, id: string): SketchModelState {
 const source=validateSketchModelState(state);
 text(id);
 return pruneDerivedCuts(source,(source.shellFeatures??[]).filter(feature=>feature.id===id).map(feature=>feature.bodyId));
}
export function removeSketchDraft(state: SketchModelState, id: string): SketchModelState {
 const source=validateSketchModelState(state);
 text(id);
 return pruneDerivedCuts(source,(source.draftFeatures??[]).filter(feature=>feature.id===id).map(feature=>feature.bodyId));
}
export function moveSketchPoint(source:Sketch,pointId:string,x:number,y:number):Sketch{const s=parseSketch(source);num(x);num(y);if(!s.points.some(p=>p.id===pointId))fail('точка отсутствует');let id='__drag';while(s.constraints.some(c=>c.id===id))id+='_';if(s.constraints.length===128)fail('слишком много ограничений для перемещения');const solved=solveSketch({...s,constraints:[...s.constraints,{id,kind:'fixed',pointId,x,y}]});if(solved.status==='inconsistent')fail('точка закреплена ограничениями');return{...s,points:solved.points};}
export function validateSketchReferences(state:SketchModelState,exactModel:{bodies:readonly {id:string}[]}):void{const s=validateSketchModelState(state);const ids=new Set(exactModel.bodies.map(b=>b.id));const suppressed=suppressedOutputIds(s);if(ownedSketchBodyIds(s).some(id=>ids.has(id)===suppressed.has(id))||suppressionFeatures(s).some(f=>f.inputs.some(input=>!ids.has(input)&&!(suppressed.has(f.bodyId)&&suppressed.has(input)))))fail('тело операции или цель выреза отсутствует');}
export function pruneSketchExtrusions(state:SketchModelState,bodyIds:string[]):SketchModelState{const s=validateSketchModelState(state);return pruneDerivedCuts(s,bodyIds.map(text));}
export function sketchNormal(plane:SketchPlane):[number,number,number]{if(plane==='XY')return[0,0,1];if(plane==='XZ')return[0,-1,0];if(plane==='YZ')return[1,0,0];return fail('неверная плоскость');}
export function sketchPointToWorld(plane:SketchPlane,origin:[number,number,number],point:[number,number]):[number,number,number]{sketchNormal(plane);if(origin.length!==3||point.length!==2)fail('неверные координаты');origin.forEach(num);point.forEach(num);const[u,v]=point,p=plane==='XY'?[u,v,0]:plane==='XZ'?[u,0,v]:[0,u,v];return p.map((v,i)=>num(v+origin[i])) as [number,number,number];}
export function profilePoints(source:Sketch):[number,number][]{const s=parseSketch(source),solved=solveSketch(s);if(s.geometry)fail('криволинейный профиль нельзя аппроксимировать полилинией');if(!s.closed||s.points.length<3||solved.status==='inconsistent')return fail('нужен замкнутый согласованный профиль с тремя точками');const p=solved.points.map(p=>[p.x,p.y] as [number,number]),n=p.length;for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(Math.hypot(p[i][0]-p[j][0],p[i][1]-p[j][1])<1e-5)fail('повторяющиеся точки или нулевое ребро');const cross=(a:number[],b:number[],c:number[])=>((b[0]-a[0])/LIMIT)*((c[1]-a[1])/LIMIT)-((b[1]-a[1])/LIMIT)*((c[0]-a[0])/LIMIT);const on=(a:number[],b:number[],c:number[])=>Math.abs(cross(a,b,c))<1e-24&&c[0]>=Math.min(a[0],b[0])&&c[0]<=Math.max(a[0],b[0])&&c[1]>=Math.min(a[1],b[1])&&c[1]<=Math.max(a[1],b[1]);for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){if(j===i+1||(i===0&&j===n-1))continue;const a=p[i],b=p[(i+1)%n],c=p[j],d=p[(j+1)%n],c1=cross(a,b,c),c2=cross(a,b,d),c3=cross(c,d,a),c4=cross(c,d,b);if((c1*c2<0&&c3*c4<0)||on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b))fail('самопересечение профиля');}let area=0;for(let i=1;i<n-1;i++)area+=cross(p[0],p[i],p[i+1]);if(Math.abs(area)<1e-24)fail('нулевая площадь');return p;}

export function createCircleSketch(id:string,radius=10):Sketch{num(radius);if(radius<1e-5)fail('радиус от 0.00001');return parseSketch({id,name:'Окружность',plane:'XY',origin:[0,0,0],closed:true,points:[{id:'center',x:0,y:0},{id:'rim',x:radius,y:0}],geometry:{kind:'circle',center:'center',rim:'rim'},constraints:[{id:'fix',kind:'fixed',pointId:'center',x:0,y:0},{id:'radius',kind:'distance',a:'center',b:'rim',value:radius},{id:'direction',kind:'horizontal',a:'center',b:'rim'}]});}
export function createArcSketch(id:string,radius=10):Sketch{const circle=createCircleSketch(id,radius);return parseSketch({...circle,name:'Дуга / сектор',points:[{id:'center',x:0,y:0},{id:'start',x:radius,y:0},{id:'end',x:-radius,y:0}],geometry:{kind:'arc',center:'center',start:'start',end:'end',ccw:true},constraints:[{id:'fix',kind:'fixed',pointId:'center',x:0,y:0},{id:'radius',kind:'distance',a:'center',b:'start',value:radius},{id:'direction',kind:'horizontal',a:'center',b:'start'},{id:'end-direction',kind:'horizontal',a:'center',b:'end'}]});}
export type CurvedProfile={kind:'circle';center:[number,number];radius:number}|{kind:'arc';center:[number,number];radius:number;startAngle:number;sweep:number};
export function curvedProfile(source:Sketch):CurvedProfile|null{const s=parseSketch(source);if(!s.geometry||s.geometry.kind==='mixed')return null;const result=solveSketch(s);if(result.status==='inconsistent'||!s.closed)fail('нужен согласованный замкнутый круг или сектор');const point=(id:string)=>result.points.find(p=>p.id===id)!;const g=s.geometry,c=point(g.center),a=point(g.kind==='circle'?g.rim:g.start),radius=Math.hypot(a.x-c.x,a.y-c.y),center:[number,number]=[c.x,c.y];if(radius<1e-5)fail('слишком малый радиус');if(g.kind==='circle')return{kind:'circle',center,radius};const b=point(g.end);if(Math.hypot(a.x-b.x,a.y-b.y)<1e-5)fail('концы дуги совпадают');const startAngle=Math.atan2(a.y-c.y,a.x-c.x),end=Math.atan2(b.y-c.y,b.x-c.x),tau=2*Math.PI;let sweep=((end-startAngle)%tau+tau)%tau;if(!g.ccw)sweep-=tau;if(Math.abs(sweep)<=1e-7||Math.abs(sweep)>=tau-1e-7)fail('вырожденная дуга');return{kind:'arc',center,radius,startAngle,sweep};}

export function mixedProfile(source:Sketch):import('./types').SketchMixedEdge[]|null{const s=parseSketch(source);if(s.geometry?.kind!=='mixed')return null;const solved=solveSketch(s);if(solved.status==='inconsistent')fail(solved.message!);return mixedEdges({...s,points:solved.points});}
export function createMixedSketch(id:string,length=10,radius=5):Sketch{num(length);num(radius);if(length<1e-5||radius<1e-5)fail('положительные длина/радиус');return parseSketch({id,name:'Капсула',plane:'XY',origin:[0,0,0],closed:true,points:[{id:'cl',x:0,y:0},{id:'cr',x:length,y:0},{id:'bl',x:0,y:-radius},{id:'br',x:length,y:-radius},{id:'tr',x:length,y:radius},{id:'tl',x:0,y:radius}],geometry:{kind:'mixed',segments:[{id:'bottom',kind:'line',start:'bl',end:'br'},{id:'right',kind:'arc',center:'cr',start:'br',end:'tr',ccw:true},{id:'top',kind:'line',start:'tr',end:'tl'},{id:'left',kind:'arc',center:'cl',start:'tl',end:'bl',ccw:true}]},constraints:[{id:'fix',kind:'fixed',pointId:'cl',x:0,y:0},{id:'axis',kind:'horizontal',a:'cl',b:'cr'},{id:'width',kind:'dx',a:'cl',b:'cr',value:length},{id:'radius',kind:'distance',a:'cl',b:'bl',value:radius},{id:'hbottom',kind:'horizontal',a:'bl',b:'br'},{id:'htop',kind:'horizontal',a:'tr',b:'tl'},{id:'t1',kind:'tangent',center:'cl',point:'bl',other:'br'},{id:'t2',kind:'tangent',center:'cr',point:'br',other:'bl'},{id:'t3',kind:'tangent',center:'cr',point:'tr',other:'tl'},{id:'t4',kind:'tangent',center:'cl',point:'tl',other:'tr'}]});}
