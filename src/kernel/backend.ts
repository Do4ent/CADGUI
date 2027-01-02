import {surfaceShape,surfaceArea,validateSurface} from './surface';
import {stripMetrics,stripSolid} from './sheetStrip';
import {sheetMetrics,validateSheet} from './sheetParameters';
import {zSheetMetrics,zSheetSolid} from './sheetZ';
import {sheetSolid} from './sheetSolid';
import {tubeMetrics,validateTube} from './tubeParameters';
import {planarTubeSweep,tubeSweep} from './tubeSweep';
import {reducerSurface,tubeLoft} from './tubeLoft';
import {booleanTopology} from './booleanTopology';
import {validateCounterbore, validateCountersink} from './countersink';
import type {BooleanTopologyInspection, BooleanTopologyRequest} from './types';
import {revolutionAxis} from '../sketch/revolution';
import {validateSketchRegion,boundarySignedArea} from '../sketch/region';
import type {SketchRegionBoundary} from '../sketch/types';
import {validateMixedEdges} from '../sketch/mixed';
import {profilePoints,sketchPointToWorld,sketchNormal} from '../sketch/model';
import {JoinType,OcctKernel,type ShapeHandle} from 'occt-wasm';
import {MAX_BREP_LENGTH} from './model';
import type {CylinderFaceDescriptor,InterferenceOperand,KernelBodyResult,KernelOutput,KernelRequest,PlanarFaceDescriptor,PlanarFaceInspection,Vec3} from './types';
const MAX_TRIANGLES=200_000,MAX_COORDINATE=1_000_000;
const OCCT_LINEAR_CONFUSION_MM=1e-7;
function number(value:unknown,positive=false):number{if(typeof value!=='number'||!Number.isFinite(value)||Math.abs(value)>MAX_COORDINATE||(positive&&value<1e-5))throw Error('Координаты должны быть конечными в пределах ±1000000 мм; размеры от 0.00001 до 1000000 мм');return value;}
function vector(value:unknown):Vec3{if(!Array.isArray(value)||value.length!==3)throw Error('Требуются координаты XYZ');return value.map(v=>number(v)) as Vec3;}
function brep(value:unknown):string{if(typeof value!=='string'||!value.trim()||value.length>MAX_BREP_LENGTH||!/^\s*(?:DBRep_DrawableShape\s*)?CASCADE Topology V[0-9]+/.test(value))throw Error('Неподдерживаемый или слишком большой BREP');return value;}
/** Every request owns a kernel arena checkpoint. Only copied mesh arrays and
 * serialized native geometry leave this adapter; WASM handles never persist. */
export class ExactKernelBackend{
 constructor(private kernel:OcctKernel){}
 private solidOnly(shape:ShapeHandle,depth=0):number{
  if(depth>30)throw Error('Слишком глубокая структура геометрии');
  const k=this.kernel,type=k.getShapeType(shape);
  if(type==='solid')return 1;
  if(type!=='compound'&&type!=='compsolid')throw Error('Поддерживаются только замкнутые объёмные тела; свободные поверхности и кривые не импортируются');
  const children=k.iterShapes(shape);if(children.length>1000)throw Error('Слишком много объектов в геометрии');
  return children.reduce((total,child)=>total+this.solidOnly(child,depth+1),0);
 }
 private read(data:string):ShapeHandle{return this.kernel.fromBREP(brep(data));}

 /** Minimum distance in mm between occupied solids in occurrence world coordinates. */
 clearance(a:InterferenceOperand,b:InterferenceOperand):number{
  const k=this.kernel,mark=k.checkpoint();
  try{
   const solidsA=k.getSubShapes(this.placeInterferenceOperand(a),'solid');
   const solidsB=k.getSubShapes(this.placeInterferenceOperand(b),'solid');
   let minimum=Infinity;
   // OCCT detects solid containment for individual solids. A compound can
   // return the distance between boundaries even when its material contains a solid.
   for(const solidA of solidsA){
    for(const solidB of solidsB){
     const distance=k.distanceBetween(solidA,solidB);
     if(!Number.isFinite(distance)||distance<0) throw Error('Некорректное значение зазора');
     if(distance<=OCCT_LINEAR_CONFUSION_MM) return 0;
     minimum=Math.min(minimum,distance);
    }
   }
   if(!Number.isFinite(minimum)) throw Error('Некорректное значение зазора');
   return minimum;
  }finally{k.releaseSince(mark);}
 }

 /** Exact common solid volume in mm³ in occurrence world coordinates. */
 interferenceVolume(a:InterferenceOperand,b:InterferenceOperand):number{
  const k=this.kernel,mark=k.checkpoint();
  try{return this.interferenceSolids(a,b).volume;}
  finally{k.releaseSince(mark);}
 }

 /** Mesh the common solid in the same world coordinates as the occurrences. */
 interferencePreview(a:InterferenceOperand,b:InterferenceOperand):KernelBodyResult{
  const k=this.kernel,mark=k.checkpoint();
  try{
   const {solids}=this.interferenceSolids(a,b);
   if(!solids.length) throw Error('Тела не имеют общего объёмного материала');
   const shape=solids.length===1?solids[0]:k.makeCompound(solids);
   return this.bodyResult(shape);
  }finally{k.releaseSince(mark);}
 }

 private interferenceSolids(a:InterferenceOperand,b:InterferenceOperand){
  const k=this.kernel;
  const overlap=k.common(this.placeInterferenceOperand(a),this.placeInterferenceOperand(b));
  if(k.isNull(overlap)||!k.isValid(overlap)) throw Error('Некорректный результат проверки пересечений');
  const solids=k.getSubShapes(overlap,'solid');
  let volume=0;
  for(const solid of solids){
   const solidVolume=k.getVolume(solid);
   if(!Number.isFinite(solidVolume)||solidVolume<=0) throw Error('Некорректный объём пересечения');
   volume+=solidVolume;
  }
  if(!Number.isFinite(volume)) throw Error('Некорректный объём пересечения');
  return {solids,volume};
 }

 private placeInterferenceOperand(operand:InterferenceOperand):ShapeHandle{
  const k=this.kernel;
  const {position,quaternion}=operand;
  if(!Array.isArray(position)||position.length!==3||!Array.from(position).every(Number.isFinite)||
     !Array.isArray(quaternion)||quaternion.length!==4||
     !Array.from(quaternion).every(Number.isFinite)) throw Error('Некорректное положение тела');
  const [tx,ty,tz]=position;
  const norm=Math.hypot(...quaternion);
  if(Math.abs(norm-1)>1e-9) throw Error('Для поворота тела требуется единичный кватернион');
  const [x,y,z,w]=quaternion.map(value=>value/norm);

  const shape=this.read(operand.brep);
  if(k.isNull(shape)||!k.isValid(shape)||this.solidOnly(shape)===0) throw Error('Требуется корректное объёмное тело');
  for(const solid of k.getSubShapes(shape,'solid')){
   const volume=k.getVolume(solid);
   if(!Number.isFinite(volume)||volume<=0) throw Error('Некорректный объём тела');
  }

  return k.transform(shape,[
   1-2*(y*y+z*z), 2*(x*y-z*w),   2*(x*z+y*w),   tx,
   2*(x*y+z*w),   1-2*(x*x+z*z), 2*(y*z-x*w),   ty,
   2*(x*z-y*w),   2*(y*z+x*w),   1-2*(x*x+y*y), tz,
  ]);
 }

 private modifyEdge(request: Extract<KernelRequest, {op: 'edge-modifier'}>): ShapeHandle {
  const k = this.kernel;
  const {kind, edgeIndex} = request;
  if (kind !== 'fillet' && kind !== 'chamfer') throw Error('Неизвестная операция над ребром');
  const size = number(request.size, true);
  const shape = this.read(request.brep);
  if (k.isNull(shape) || !k.isValid(shape) || this.solidOnly(shape) !== 1) {
   throw Error('Операция над ребром требует одного корректного объёмного тела');
  }
  const edgeCount = k.subShapeCount(shape, 'edge');
  if (!Number.isInteger(edgeIndex) || edgeIndex < 0 || edgeIndex >= edgeCount || edgeCount > MAX_TRIANGLES) {
   throw Error('Недопустимый индекс ребра или слишком много рёбер в теле');
  }
  // Resolve the ordinal on the exact snapshot. OCCT's modifier requires
  // the solid itself, and its edge shares identity with the compound edge.
  const edge = k.getSubShapes(shape, 'edge')[edgeIndex];
  const solid = k.getShapeType(shape) === 'solid' ? shape : k.getSubShapes(shape, 'solid')[0];
  const sourceVolume = k.getVolume(solid);
  if (!Number.isFinite(sourceVolume) || sourceVolume <= 0) throw Error('Некорректный объём исходного тела');
  const source = k.toBREP(solid);
  const result = k[kind](solid, [edge], size);
  if (k.isNull(result) || !k.isValid(result) || this.solidOnly(result) !== 1) {
   throw Error('Операция над ребром не создала корректное объёмное тело');
  }
  const resultSolid = k.getShapeType(result) === 'solid' ? result : k.getSubShapes(result, 'solid')[0];
  if (k.isSame(solid, resultSolid) || k.toBREP(resultSolid) === source) {
   throw Error('Операция над ребром не изменила тело');
  }
  return result;
 }

 private draft(request: Extract<KernelRequest, {op: 'draft'}>): ShapeHandle {
  const k = this.kernel;
  const {faceIndex, neutralFaceIndex} = request;
  const angle = number(request.angle);
  if (angle === 0 || Math.abs(angle) >= 90) throw Error('Модуль угла уклона должен быть больше 0° и меньше 90°');

  const shape = this.read(request.brep);
  if (k.isNull(shape) || !k.isValid(shape) || this.solidOnly(shape) !== 1) {
   throw Error('Уклон требует одного корректного объёмного тела');
  }
  const faceCount = k.subShapeCount(shape, 'face');
  if (faceCount > MAX_TRIANGLES || faceIndex === neutralFaceIndex ||
      ![faceIndex, neutralFaceIndex].every(index => Number.isInteger(index) && index >= 0 && index < faceCount)) {
   throw Error('Для уклона требуются две разные грани исходного тела');
  }
  const faces = k.getSubShapes(shape, 'face');
  const face = faces[faceIndex], neutral = faces[neutralFaceIndex];
  if (k.surfaceType(face) !== 'plane' || k.surfaceType(neutral) !== 'plane') {
   throw Error('Для уклона требуются плоские грани');
  }
  const {normal: sideNormal} = this.describePlanarFace(face, faceIndex);
  const {origin: [x, y, z], normal: [nx, ny, nz]} = this.describePlanarFace(neutral, neutralFaceIndex);
  if (Math.abs(sideNormal[0]*nx + sideNormal[1]*ny + sideNormal[2]*nz) > 1e-9) {
   throw Error('Боковая грань и нейтральное основание должны быть перпендикулярны');
  }

  const solid = k.getShapeType(shape) === 'solid' ? shape : k.getSubShapes(shape, 'solid')[0];
  const sourceVolume = k.getVolume(solid);
  if (!Number.isFinite(sourceVolume) || sourceVolume <= 0) throw Error('Некорректный объём исходного тела');
  // Pull inward from either cap so positive angles always remove material.
  const pull = {x: -nx, y: -ny, z: -nz};
  const result = k.draft(solid, face, angle * Math.PI / 180, pull, {origin: {x, y, z}, normal: pull});
  if (k.isNull(result) || !k.isValid(result) || this.solidOnly(result) !== 1) {
   throw Error('Ядро не смогло построить корректный уклон');
  }
  const resultVolume = k.getVolume(result);
  if (!Number.isFinite(resultVolume) || resultVolume <= 0 || (sourceVolume - resultVolume) * Math.sign(angle) <= 0) {
   throw Error('Уклон не изменил объём тела в заданном направлении');
  }
  return result;
 }

 private shell(request: Extract<KernelRequest, {op: 'shell'}>): ShapeHandle {
  const k = this.kernel;
  const {faceIndex, direction} = request;
  if (direction !== 'inward' && direction !== 'outward') throw Error('Неизвестное направление оболочки');
  const thickness = number(request.thickness, true);
  const shape = this.read(request.brep);
  if (k.isNull(shape) || !k.isValid(shape) || this.solidOnly(shape) !== 1) {
   throw Error('Оболочка требует одного корректного объёмного тела');
  }
  const faceCount = k.subShapeCount(shape, 'face');
  if (!Number.isInteger(faceIndex) || faceIndex < 0 || faceIndex >= faceCount || faceCount > MAX_TRIANGLES) {
   throw Error('Недопустимый индекс грани или слишком много граней в теле');
  }
  // Match inspectPlanarFaces on the request snapshot before unwrapping its solid.
  const face = k.getSubShapes(shape, 'face')[faceIndex];
  if (k.surfaceType(face) !== 'plane') throw Error('Для отверстия оболочки требуется плоская грань');
  const solid = k.getShapeType(shape) === 'solid' ? shape : k.getSubShapes(shape, 'solid')[0];
  const sourceVolume = k.getVolume(solid);
  if (!Number.isFinite(sourceVolume) || sourceVolume <= 0) throw Error('Некорректный объём исходного тела');

  const offset = direction === 'inward' ? thickness : -thickness;
  const result = k.shell(solid, [face], offset, 1e-6, JoinType.Intersection);
  if (k.isNull(result) || !k.isValid(result) || this.solidOnly(result) !== 1) {
   throw Error('Ядро не смогло построить корректную оболочку');
  }
  const resultSolid = k.getShapeType(result) === 'solid' ? result : k.getSubShapes(result, 'solid')[0];
  if (k.isSame(resultSolid, solid) || k.toBREP(resultSolid) === k.toBREP(solid) ||
      (direction === 'inward' && k.getVolume(resultSolid) >= sourceVolume)) {
   throw Error('Ядро не смогло построить отверстие оболочки');
  }
  return result;
 }

 /** Each group carries its exact face position on the live render shape.
  * A shared face may occur in multiple groups. Never infer identity from
  * the group order, a hash or a previous BREP snapshot. */
 private meshFaceIndices(shape: ShapeHandle, count: number, indices?: Int32Array) {
  const result = {
   planarFaceIndices:new Int32Array(count).fill(-1),
   cylinderFaceIndices:new Int32Array(count).fill(-1),
  };
  const k = this.kernel;
  if (!count || indices?.length !== count || k.subShapeCount(shape, 'face') > MAX_TRIANGLES) return result;
  const faces = k.getSubShapes(shape, 'face');
  for (const [group, index] of indices.entries()) {
   if (index < 0 || index >= faces.length) continue;
   const surface = k.surfaceType(faces[index]);
   if (surface === 'plane') result.planarFaceIndices[group] = index;
   if (surface === 'cylinder') result.cylinderFaceIndices[group] = index;
  }
  return result;
 }

 inspectPlanarFaces(brep:string,includeEdges=false):PlanarFaceInspection{
  const k=this.kernel,mark=k.checkpoint();
  try{
   const shape=this.read(brep);
   if(k.isNull(shape)||!k.isValid(shape))throw Error('Ядро отклонило некорректное тело');
   const solids=this.solidOnly(shape);
   if(!solids||solids>100)throw Error('Операция должна содержать от 1 до 100 объёмных тел');
   const bounds=k.getBoundingBox(shape,{precise:true,useTriangulation:false});
   if(!Object.values(bounds).every(value=>Number.isFinite(value)&&Math.abs(value)<=MAX_COORDINATE))throw Error('Некорректные границы тела');
   const faceCount = k.subShapeCount(shape, 'face');
   if(faceCount>MAX_TRIANGLES)throw Error('Слишком много граней для инспекции');
   const faces: PlanarFaceDescriptor[] = [];
   const cylinders: CylinderFaceDescriptor[] = [];
   for (const [faceIndex, face] of k.getSubShapes(shape, 'face').entries()) {
    const type = k.surfaceType(face);
    if (type === 'plane') faces.push(this.describePlanarFace(face, faceIndex));
    if (type === 'cylinder') {
     const cylinder = this.describeCylinderFace(face, faceIndex);
     if (cylinder) cylinders.push(cylinder);
    }
   }
   for (const {origin} of faces) vector(origin);
   const inspection: PlanarFaceInspection = {kind:'planar-faces',brep,faces,cylinders};
   if (includeEdges) {
    const edgeCount = k.subShapeCount(shape, 'edge');
    if (faceCount + edgeCount > MAX_TRIANGLES) throw Error('Слишком много элементов для проверки связей');
    inspection.edgeFaces = this.inspectEdgeFaces(shape, edgeCount, faceCount, MAX_TRIANGLES);
   }
   return inspection;
  }finally{k.releaseSince(mark);}
 }

 private inspectEdgeFaces(shape: ShapeHandle, edgeCount: number, faceCount: number, maxLinks = Infinity): number[][] {
  const {offsets, values} = this.kernel.ancestorsIndexed(shape, 'edge', 'face');
  const invalid = () => new Error('Ядро вернуло некорректные связи элементов.');
  if (offsets.length !== edgeCount + 1 || offsets[0] !== 0 || offsets[edgeCount] !== values.length ||
      values.length > maxLinks || values.some(index => index < 0 || index >= faceCount)) throw invalid();
  const edgeFaces: number[][] = [];
  for (let index = 0; index < edgeCount; index++) {
   const start = offsets[index], end = offsets[index + 1];
   if (end < start || end > values.length) throw invalid();
   edgeFaces.push(Array.from(values.subarray(start, end)));
  }
  return edgeFaces;
 }

 private planarFaces(shape: ShapeHandle): PlanarFaceDescriptor[] {
  const k = this.kernel;
  const faces: PlanarFaceDescriptor[] = [];
  for (const [faceIndex, face] of k.getSubShapes(shape, 'face').entries()) {
   if (k.surfaceType(face) !== 'plane') continue;
   faces.push(this.describePlanarFace(face, faceIndex));
  }
  return faces;
 }

 private describePlanarFace(face: ShapeHandle, faceIndex: number): PlanarFaceDescriptor {
  const k = this.kernel;
  // Evaluate the analytic surface at its projected area center. OCCT's
  // surfaceNormal already includes the face orientation and location.
  const {u, v} = k.uvFromPoint(face, k.getSurfaceCenterOfMass(face));
  const {x, y, z} = k.pointOnSurface(face, u, v);
  const {x: nx, y: ny, z: nz} = k.surfaceNormal(face, u, v);
  if (![x, y, z].every(Number.isFinite)) throw Error('Некорректный центр плоской грани');
  if (![nx, ny, nz].every(Number.isFinite) || Math.abs(Math.hypot(nx, ny, nz) - 1) > 1e-9) {
   throw Error('Некорректная нормаль плоской грани');
  }
  return {faceIndex, origin: [x, y, z], normal: [nx || 0, ny || 0, nz || 0]};
 }

 private describeCylinderFace(face: ShapeHandle, faceIndex: number): CylinderFaceDescriptor | undefined {
  try {
   const surface = this.kernel.surfaceData(face);
   if (surface.kind !== 'cylinder') return;
   const {axis, location, radius} = surface;
   const {vMin, vMax} = this.kernel.uvBounds(face);
   const midV = vMin / 2 + vMax / 2;
   // The surface frame includes placement and is independent of face orientation.
   // Its V midpoint anchors the axis near the trimmed face.
   const origin: Vec3 = [location.x + midV * axis.x, location.y + midV * axis.y, location.z + midV * axis.z];
   const direction: Vec3 = [axis.x, axis.y, axis.z];
   if (!Number.isFinite(radius) || radius <= 0 || !direction.every(Number.isFinite) ||
       Math.abs(Math.hypot(...direction) - 1) > 1e-9) return;
   return {faceIndex, origin: vector(origin), direction: direction.map(value => value || 0) as Vec3, radius};
  } catch {
   // A cylinder with unusable analytic data cannot supply a hinge axis.
   return;
  }
 }

 private regionFace(request: Pick<Extract<KernelRequest, {op: 'cut-region'}>, 'region' | 'plane' | 'origin'>) {
  const k = this.kernel;
  const origin = vector(request.origin);
  const normal = sketchNormal(request.plane);
  const region = validateSketchRegion(request.region);
  const xyz = (point: [number, number]) => {
   const [x, y, z] = sketchPointToWorld(request.plane, origin, point);
   return {x, y, z};
  };
  const wire = (boundary: SketchRegionBoundary, inner = false) => {
   const edges = boundary.kind === 'circle'
    ? [k.makeCircleEdge(xyz(boundary.center), {x: normal[0], y: normal[1], z: normal[2]}, boundary.radius)]
    : boundary.edges.map(edge => {
     if (edge.kind === 'line') return k.makeLineEdge(xyz(edge.start), xyz(edge.end));
     const at = (angle: number) => xyz([
      edge.center[0] + edge.radius * Math.cos(angle),
      edge.center[1] + edge.radius * Math.sin(angle),
     ]);
     return k.makeArcEdge(at(edge.startAngle), at(edge.startAngle + edge.sweep / 2), at(edge.startAngle + edge.sweep));
    });
   const result = k.makeWire(edges);
   const positive = boundarySignedArea(boundary) > 0;
   return positive === inner ? k.reverseShape(result) : result;
  };
  const outer = k.makeFace(wire(region.outer));
  const face = region.holes.length ? k.addHolesInFace(outer, region.holes.map(boundary => wire(boundary, true))) : outer;
  return {face, normal, region, xyz};
 }

 private extrudeRegion(request: Omit<Extract<KernelRequest, {op: 'cut-region'}>, 'op' | 'target'>): ShapeHandle {
  const depth = number(request.depth);
  if (Math.abs(depth) < 1e-5) throw Error('Глубина выдавливания должна быть ненулевой');
  const {face, normal} = this.regionFace(request);
  return this.kernel.extrude(face, normal[0] * depth, normal[1] * depth, normal[2] * depth);
 }

 private cutRegionTool(request: Omit<Extract<KernelRequest, {op: 'cut-region'}>, 'target'>): ShapeHandle {
  const {countersink: sink, counterbore: step} = request;
  if (sink === undefined && step === undefined) return this.extrudeRegion(request);
  if (sink !== undefined && step !== undefined) throw Error('Зенковка и цековка несовместимы');

  const {outer, holes} = validateSketchRegion(request.region);
  if (request.plane !== 'XY' || outer.kind !== 'circle' || holes.length) {
   throw Error(step === undefined ? 'Зенковка требует одного круглого контура в плоскости XY'
     : 'Цековка требует одного круглого контура в плоскости XY');
  }
  const depth = number(request.depth);
  if (step !== undefined) validateCounterbore(outer.radius * 2, step, Math.abs(depth));
  const height = step?.depth ?? validateCountersink(outer.radius * 2, sink!, Math.abs(depth));
  const diameter = number((step ?? sink)!.diameter, true);

  const k = this.kernel;
  const [x, y, z] = sketchPointToWorld(request.plane, vector(request.origin), outer.center);
  const transitionZ = z + Math.sign(depth) * height;
  const profile = [
   {x, y, z},
   {x: x + diameter / 2, y, z},
   ...(step ? [{x: x + diameter / 2, y, z: transitionZ}] : []),
   {x: x + outer.radius, y, z: transitionZ},
   {x: x + outer.radius, y, z: z + depth},
   {x, y, z: z + depth},
  ];
  const edges = profile.map((point, index) => k.makeLineEdge(point, profile[(index + 1) % profile.length]));
  const face = k.makeFace(k.makeWire(edges));
  return k.revolve(face, {point: {x, y, z}, direction: {x: 0, y: 0, z: 1}}, 2 * Math.PI);
 }

 /** Replay on demand, without meshing or writing to the document. Ordinals
  * belong to this replay only. Never return them for a different snapshot. */
 inspectBooleanTopology(request: BooleanTopologyRequest): BooleanTopologyInspection {
  const k = this.kernel, mark = k.checkpoint();
  try {
   const expected = brep(request.result);
   const a = this.read(request.a);
   const operand = request.b;
   let b: ShapeHandle;
   if (typeof operand === 'string') {
    b = this.read(operand);
   } else {
    if (request.operation !== 'cut' || operand?.op !== 'cut-region') throw Error('Некорректные операнды');
    b = this.cutRegionTool(operand);
   }
   if (!k.isValid(a) || !k.isValid(b) || !this.solidOnly(a) || !this.solidOnly(b)) {
    throw Error('Некорректные операнды');
   }
   for (const input of [a, b]) {
    if (k.subShapeCount(input, 'face') + k.subShapeCount(input, 'edge') > MAX_TRIANGLES) {
     throw Error('Слишком много элементов для проверки связей');
    }
   }
   // Hashes only request all input faces from the wrapper. The decoder uses
   // collision-free indexed positions for both operands and the result.
   const bound = 2147483647;
   const hashes = [...k.subShapeHashes(a, 'face', bound), ...k.subShapeHashes(b, 'face', bound)];
   const history = request.operation === 'cut' ? k.cutWithHistory(a, b, hashes, bound)
    : request.operation === 'common' ? k.intersectWithHistory(a, b, hashes, bound)
    : request.operation === 'fuse' ? k.fuseWithHistory(a, b, hashes, bound) : null;
   if (!history) throw Error('Неизвестная булева операция');
   if (!k.isValid(history.result) || !this.solidOnly(history.result) || k.toBREP(history.result) !== expected) {
    throw Error('Результат операции изменился. Перестройте модель и повторите проверку.');
   }
   const inspection = booleanTopology(k, [a, b], history);
   if (typeof operand !== 'string') {
    const edgeCount = k.subShapeCount(history.result, 'edge');
    const faceCount = k.subShapeCount(history.result, 'face');
    inspection.resultEdgeFaces = this.inspectEdgeFaces(history.result, edgeCount, faceCount);
    // The temporary tool may extend beyond the supported bounds for saved bodies.
    const toolPlanes = this.planarFaces(b);
    inspection.cutToolPlanes = toolPlanes;
    // Identify the tool end on the same OCCT shape used by indexed history.
    // Its position in the subshape list can change as the profile changes.
    const [nx, ny, nz] = sketchNormal(operand.plane);
    const [x, y, z] = operand.origin;
    const entry = nx*x + ny*y + nz*z;
    const sign = Math.sign(operand.depth);
    const axialFaceAt = (offset: number) => {
     const matches = toolPlanes.filter(({origin: [cx, cy, cz], normal: [fx, fy, fz]}) =>
      Math.abs(nx*cx + ny*cy + nz*cz - offset) <= 1e-6 &&
      (nx*fx + ny*fy + nz*fz) * sign >= 1 - 1e-9);
     return matches.length === 1 ? matches[0].faceIndex : undefined;
    };
    const end = axialFaceAt(entry + operand.depth);
    if (end !== undefined) inspection.cutEndFace = end;
    if (operand.counterbore) {
     const shoulder = axialFaceAt(entry + sign * operand.counterbore.depth);
     if (shoulder !== undefined) inspection.cutShoulderFace = shoulder;
    }
   }
   return inspection;
  } finally {
   k.releaseSince(mark);
  }
 }

 execute(request:KernelRequest):KernelOutput{
  const k=this.kernel,mark=k.checkpoint();
  try{
   if(!request||typeof request!=='object')throw Error('Некорректный запрос ядра');
   let shape:ShapeHandle;
   switch(request.op){
    case 'revolve-region': {
     const {face, region, xyz} = this.regionFace(request);
     const axis = revolutionAxis(region, request.axis, request.offset, request.angle);
     const point = xyz(axis.point);
     const [x, y, z] = sketchPointToWorld(request.plane, [0, 0, 0], axis.direction);
     shape = k.revolve(face, {point, direction: {x, y, z}}, axis.radians);
     break;
    }
    case 'extrude-region':
     shape = this.extrudeRegion(request);
     break;
    case 'cut-region': {
     const tool = this.cutRegionTool(request);
     const target=this.read(request.target);if(!k.isValid(target)||!this.solidOnly(target))throw Error('Нужно корректное исходное объёмное тело');
     const common=k.common(target,tool),kind=k.getShapeType(common),hasSolid=kind==='solid'||((kind==='compound'||kind==='compsolid')&&k.subShapeCount(common,'solid')>0);
     if(!hasSolid||!(k.getVolume(common)>0))throw Error('Профиль вырезания не удаляет материал исходного тела');
     shape=k.cut(target,tool);if(k.isNull(shape)||!k.isValid(shape)||!this.solidOnly(shape)||!(k.getVolume(shape)>0))throw Error('Вырезание полностью удаляет тело или создаёт некорректный результат');
     break;
    }
    case 'extrude-mixed':{
     const origin=vector(request.origin),normal=sketchNormal(request.plane),depth=number(request.depth);if(Math.abs(depth)<1e-5)throw Error('Глубина выдавливания должна быть ненулевой');
     const edges=validateMixedEdges(request.edges),xyz=(p:[number,number])=>{const w=sketchPointToWorld(request.plane,origin,p);return{x:w[0],y:w[1],z:w[2]}};
     const native=edges.map(edge=>{if(edge.kind==='line')return k.makeLineEdge(xyz(edge.start),xyz(edge.end));const at=(a:number)=>xyz([edge.center[0]+edge.radius*Math.cos(a),edge.center[1]+edge.radius*Math.sin(a)]);return k.makeArcEdge(at(edge.startAngle),at(edge.startAngle+edge.sweep/2),at(edge.startAngle+edge.sweep));});
     const face=k.makeFace(k.makeWire(native));shape=k.extrude(face,normal[0]*depth,normal[1]*depth,normal[2]*depth);break;
    }
    case 'extrude-curve':{
     const origin=vector(request.origin),normal=sketchNormal(request.plane),depth=number(request.depth),p=request.profile;
     if(Math.abs(depth)<1e-5||!p||!['circle','arc'].includes(p.kind)||!Array.isArray(p.center)||p.center.length!==2)throw Error('Нужен корректный круговой профиль и ненулевая глубина');
     const radius=number(p.radius,true),center=p.center.map(v=>number(v)) as [number,number];
     const xyz=(point:[number,number])=>{const w=sketchPointToWorld(request.plane,origin,point);return{x:w[0],y:w[1],z:w[2]}};
     const c=xyz(center),n={x:normal[0],y:normal[1],z:normal[2]};let edges:ShapeHandle[];
     if(p.kind==='circle')edges=[k.makeCircleEdge(c,n,radius)];
     else{
      const start=number(p.startAngle),sweep=number(p.sweep);if(Math.abs(sweep)<=1e-7||Math.abs(sweep)>=2*Math.PI-1e-7)throw Error('Угол дуги должен быть больше нуля и меньше полного оборота');
      const at=(a:number)=>xyz([center[0]+radius*Math.cos(a),center[1]+radius*Math.sin(a)]),a=at(start),b=at(start+sweep),mid=at(start+sweep/2);
      edges=[k.makeArcEdge(a,mid,b),k.makeLineEdge(b,c),k.makeLineEdge(c,a)];
     }
     const face=k.makeFace(k.makeWire(edges));shape=k.extrude(face,normal[0]*depth,normal[1]*depth,normal[2]*depth);break;
    }
    case 'extrude-sketch':{
     const origin=vector(request.origin),depth=number(request.depth);if(Math.abs(depth)<1e-5)throw Error('Глубина выдавливания должна быть ненулевой');
     if(!Array.isArray(request.points)||request.points.length>32)throw Error('Поддерживается один замкнутый профиль до 32 точек');
     const profile=profilePoints({id:'profile',name:'Профиль',plane:request.plane,origin,closed:true,constraints:[],points:request.points.map((p,i)=>({id:'p'+i,x:p?.[0],y:p?.[1]}))});
     const world=profile.map(point=>sketchPointToWorld(request.plane,origin,point));
     const edges=world.map((p,i)=>{const q=world[(i+1)%world.length];return k.makeLineEdge({x:p[0],y:p[1],z:p[2]},{x:q[0],y:q[1],z:q[2]});});
     const face=k.makeFace(k.makeWire(edges)),normal=sketchNormal(request.plane);shape=k.extrude(face,normal[0]*depth,normal[1]*depth,normal[2]*depth);break;
    }
    case 'export-reducer-surface':{
     const p=validateTube(request.parameters);
     if(p.kind!=='reducer')throw Error('Выберите конический переход');
     const surface=reducerSurface(k,p);
     const area=Math.PI*(p.diameter+p.endDiameter)/2*Math.hypot(p.length,(p.endDiameter-p.diameter)/2);
     if(!k.isValid(surface)||k.subShapeCount(surface,'face')!==1||k.subShapeCount(surface,'solid')!==0||
        !(Math.abs(k.getSurfaceArea(surface)-area)<=area*1e-6))throw Error('Не удалось проверить наружную поверхность перехода');
     return k.exportStep(surface,{unit:'mm',schema:'AP214'});
    }
    case 'surface':shape=surfaceShape(k,validateSurface(request.parameters));break;
    case 'inspect-surface':shape=this.read(request.brep);break;
    case 'export-surface':{
     const skin=this.read(request.brep);
     if(!k.isValid(skin)||(!k.isShell(skin)&&!k.isFace(skin)))throw Error('Нужна корректная поверхность');
     return k.exportStep(skin,{unit:'mm',schema:'AP214'});
    }
    case 'sheet-strip':shape=stripSolid(k,request.parameters);break;
    case 'sheet-z':shape=zSheetSolid(k,request.parameters);break;
    case 'sheet-metal':shape=sheetSolid(k,validateSheet(request.parameters));break;
    case 'tube-route':shape=planarTubeSweep(k,request.parameters);break;
    case 'tube':{
     const parameters=validateTube(request.parameters);
     shape=parameters.kind==='bend'?tubeSweep(k,parameters):tubeLoft(k,parameters);
     break;
    }
    case 'box':{const size=vector(request.size);size.forEach(v=>number(v,true));const origin=vector(request.origin);shape=k.makeBox(...size);if(origin.some(Boolean))shape=k.translate(shape,...origin);break;}
    case 'cylinder':{const radius=number(request.radius,true),height=number(request.height,true),origin=vector(request.origin);shape=k.makeCylinder(radius,height);if(origin.some(Boolean))shape=k.translate(shape,...origin);break;}
    case 'draft':shape=this.draft(request);break;
    case 'shell':shape=this.shell(request);break;
    case 'edge-modifier':shape=this.modifyEdge(request);break;
    case 'body-boolean':{const a=this.read(request.a),b=this.read(request.b);if(!k.isValid(a)||!k.isValid(b)||!this.solidOnly(a)||!this.solidOnly(b))throw Error('Некорректные операнды');if(request.kind!=='cut'&&request.kind!=='common')throw Error('Неизвестная булева операция');const overlap=k.common(a,b),solids=k.getSubShapes(overlap,'solid');if(!solids.some(s=>k.isValid(s)&&Number.isFinite(k.getVolume(s))&&k.getVolume(s)>0))throw Error('Операнды не имеют общего объёмного материала; документ не изменён');shape=request.kind==='common'?overlap:k.cut(a,b);break;}
    case 'boolean':{const a=this.read(request.a),b=this.read(request.b);if(!k.isValid(a)||!k.isValid(b))throw Error('Некорректный источник булевой операции');this.solidOnly(a);this.solidOnly(b);if(!['fuse','cut','common'].includes(request.kind))throw Error('Неизвестная булева операция');shape=k[request.kind](a,b);break;}
    case 'inspect':shape=this.read(request.brep);break;
    case 'import-surface':
    case 'import-step':{if(typeof request.text!=='string'||request.text.length>MAX_BREP_LENGTH||!/^\s*ISO-10303-21\s*;/i.test(request.text))throw Error('Нужен STEP-файл ISO-10303-21 размером до 10 МБ');shape=k.importStep(request.text);break;}
    case 'export-step':{shape=this.read(request.brep);if(!k.isValid(shape)||!this.solidOnly(shape))throw Error('Некорректная геометрия STEP');return k.exportStep(shape,{unit:'mm',schema:'AP214'});}
    default:throw Error('Неизвестная операция геометрического ядра');
   }
   return this.bodyResult(shape,request);
  }finally{k.releaseSince(mark);}
 }

 private bodyResult(shape:ShapeHandle,request?:KernelRequest):KernelBodyResult{
   const k=this.kernel;
   if(k.isNull(shape)||!k.isValid(shape))throw Error('Ядро отклонило некорректное тело');
   const surface=request?.op==='surface'||request?.op==='inspect-surface'||request?.op==='import-surface';
   if(surface&&!k.isShell(shape)&&!k.isFace(shape))throw Error('Ожидалась грань или оболочка');
   const solids=surface?0:this.solidOnly(shape);if(!surface&&(!solids||solids>100))throw Error('Операция должна содержать от 1 до 100 объёмных тел');
   const volume=surface?0:k.getVolume(shape),area=k.getSurfaceArea(shape),bounds=k.getBoundingBox(shape,{precise:true,useTriangulation:false}),center=surface?k.getSurfaceCenterOfMass(shape):k.getCenterOfMass(shape);
   if(request?.op==='surface'&&Math.abs(area-surfaceArea(request.parameters))>area*1e-5)
    throw Error('Не удалось подтвердить площадь поверхности');
   // Assembly placements use world coordinates and may exceed the local model limit.
   if(!Number.isFinite(volume)||(!surface&&volume<=0)||!Number.isFinite(area)||area<=0||!Object.values(bounds).every(v=>Number.isFinite(v)&&(!request||Math.abs(v)<=MAX_COORDINATE))||!Object.values(center).every(Number.isFinite))throw Error('Не удалось получить корректные свойства объёмной геометрии');
   if(request?.op==='sheet-metal'||request?.op==='sheet-z'||request?.op==='sheet-strip'){
    const expected=request.op==='sheet-strip'?stripMetrics(request.parameters).volume:
      request.op==='sheet-z'?zSheetMetrics(request.parameters).volume:sheetMetrics(request.parameters).volume;
    if(solids!==1||Math.abs(volume-expected)>expected*1e-5)throw Error('Не удалось подтвердить объём листовой детали');
   }
   if(request?.op==='tube'){
    const expected=tubeMetrics(request.parameters).volume;
    if(solids!==1||Math.abs(volume-expected)>expected*1e-5)throw Error('Не удалось подтвердить объём полой трубы');
   }
   const native=k.toBREP(shape);brep(native);
   // Creation replies are cached under the emitted BREP. Read that snapshot
   // back before meshing so its native ordinals are the ones the catalog uses.
   const renderShape=request?.op==='inspect'||request?.op==='inspect-surface'?shape:this.read(native);
   const mesh=k.meshShape(renderShape,{linearDeflection:.05,angularDeflection:.2,relative:false});
   if(!mesh.triangleCount||mesh.triangleCount>MAX_TRIANGLES||mesh.positions.length!==mesh.normals.length||mesh.positions.length%3||mesh.indices.length!==mesh.triangleCount*3||!mesh.positions.every(Number.isFinite)||!mesh.normals.every(Number.isFinite)||!mesh.indices.every(index=>index<mesh.positions.length/3))throw Error('Неподдерживаемая или слишком сложная сетка отображения');
   const groups=mesh.faceGroups??new Int32Array();
   if(groups.length%3)throw Error('Некорректные группы граней');
   for(let i=0;i<groups.length;i+=3)if(groups[i]<0||groups[i+1]<=0||groups[i]+groups[i+1]>mesh.indices.length||groups[i]%3||groups[i+1]%3)throw Error('Некорректные диапазоны граней');
   const faceIndices=this.meshFaceIndices(renderShape,groups.length/3,mesh.faceGroupsIndexed);
   const outline=k.wireframe(renderShape,{source:'triangulation',deflection:.05}),lines:number[]=[];
   for(let i=0;i<outline.edgeGroups.length;i+=3){const start=outline.edgeGroups[i],end=start+outline.edgeGroups[i+1];for(let j=start;j+5<end;j+=3){lines.push(...outline.points.slice(j,j+3),...outline.points.slice(j+3,j+6));if(lines.length>3_000_000)throw Error('Слишком много рёбер отображения');}}
   if(!lines.every(Number.isFinite))throw Error('Некорректные рёбра отображения');
   return {brep:native,mesh:{positions:mesh.positions,normals:mesh.normals,indices:mesh.indices,faceGroups:groups,...faceIndices},lines:new Float32Array(lines),volume,area,bounds:[[bounds.xmin,bounds.ymin,bounds.zmin],[bounds.xmax,bounds.ymax,bounds.zmax]],center:[center.x,center.y,center.z],topology:{solids,faces:k.subShapeCount(shape,'face'),edges:k.subShapeCount(shape,'edge'),vertices:k.subShapeCount(shape,'vertex')}} satisfies KernelBodyResult;
 }
}
