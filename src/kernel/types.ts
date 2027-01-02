import type {SurfaceParameters} from './surface';
import type {StripParameters} from './sheetStrip';
import type {ZSheetParameters} from './sheetZ';
import type {SheetParameters} from './sheetParameters';
import type {PlanarTubeRoute} from './tubeSweep';
import type {TubeParameters} from './tubeParameters';
import type {SketchPlane,SketchCurveProfile,SketchMixedEdge,SketchRegion} from '../sketch/types';
export type Vec3=[number,number,number];
export type ExactBody={id:string;name:string;brep:string;color:string;visible:boolean;tube?:TubeParameters;sheetMetal?:SheetParameters;surface?:SurfaceParameters|'snapshot';sheetStrip?:StripParameters;sheetZ?:ZSheetParameters;tubeRoute?:PlanarTubeRoute};
export type ExactModelState={version:1;kernel:'occt-wasm';kernelVersion:'5.27.0';units:'mm';bodies:ExactBody[]};
export type KernelMesh={positions:Float32Array;normals:Float32Array;indices:Uint32Array;faceGroups:Int32Array;planarFaceIndices?:Int32Array;cylinderFaceIndices?:Int32Array};
export type KernelBodyResult={brep:string;mesh:KernelMesh;lines:Float32Array;volume:number;area:number;bounds:[Vec3,Vec3];center:Vec3;topology:{solids:number;faces:number;edges:number;vertices:number}};
/** Index in the native face traversal of the exact BREP snapshot. */
export type PlanarFaceDescriptor={faceIndex:number;origin:Vec3;normal:Vec3};
/** Index in the native face traversal and axis pointing along increasing surface V. */
export type CylinderFaceDescriptor={faceIndex:number;origin:Vec3;direction:Vec3;radius:number};
export type PlanarFaceInspection={
 kind:'planar-faces';brep:string;faces:PlanarFaceDescriptor[];
 cylinders?:CylinderFaceDescriptor[];
 /** Indexed by native BREP edge ordinal. Adjacent face ordinals can include nonplanar faces. */
 edgeFaces?:number[][];
};
/** Entry diameter in mm and included cone angle in degrees. */
export type Counterbore={diameter:number;depth:number};
export type Countersink={diameter:number;angle:number};
export type KernelRequest=
 |{op:'tube-route';parameters:PlanarTubeRoute}
 |{op:'tube';parameters:TubeParameters}
 |{op:'surface';parameters:SurfaceParameters}
 |{op:'inspect-surface';brep:string}
 |{op:'export-surface';brep:string}
 |{op:'sheet-strip';parameters:StripParameters}
 |{op:'sheet-z';parameters:ZSheetParameters}
 |{op:'sheet-metal';parameters:SheetParameters}
 |{op:'export-reducer-surface';parameters:Extract<TubeParameters,{kind:'reducer'}>}
 |{op:'revolve-region';region:SketchRegion;plane:SketchPlane;origin:Vec3;axis:'u'|'v';offset:number;angle:number}
 |{op:'cut-region';target:string;region:SketchRegion;plane:SketchPlane;origin:Vec3;depth:number;countersink?:Countersink;counterbore?:Counterbore}
 |{op:'extrude-region';region:SketchRegion;plane:SketchPlane;origin:Vec3;depth:number}
 |{op:'extrude-mixed';edges:SketchMixedEdge[];plane:SketchPlane;origin:Vec3;depth:number}
 |{op:'extrude-curve';profile:SketchCurveProfile;plane:SketchPlane;origin:Vec3;depth:number}
 |{op:'extrude-sketch';points:[number,number][];plane:SketchPlane;origin:Vec3;depth:number}
 |{op:'box';size:Vec3;origin:Vec3}
 |{op:'cylinder';radius:number;height:number;origin:Vec3}
 /** Face indices share the source BREP. Angle is signed degrees, positive to remove material. */
 |{op:'draft';brep:string;faceIndex:number;neutralFaceIndex:number;angle:number}
 |{op:'shell';brep:string;faceIndex:number;thickness:number;direction:'inward'|'outward'}
 |{op:'edge-modifier';kind:'fillet'|'chamfer';brep:string;edgeIndex:number;size:number}
 |{op:'body-boolean';kind:'common'|'cut';a:string;b:string}
 |{op:'boolean';kind:'fuse'|'cut'|'common';a:string;b:string}
 |{op:'inspect';brep:string}
 |{op:'import-surface';text:string}
 |{op:'import-step';text:string}
 |{op:'export-step';brep:string};
export type KernelOutput=KernelBodyResult|string;
export type BooleanTopologyRequest = {
  op: 'boolean-topology';
  operation: 'fuse' | 'common' | 'cut';
  a: string;
  b: string;
  result: string;
} | {
  op: 'boolean-topology';
  operation: 'cut';
  a: string;
  b: Omit<Extract<KernelRequest, {op: 'cut-region'}>, 'target'>;
  result: string;
};
export type BooleanTopologyEntry = {
  operand: 'a' | 'b';
  kind: 'face' | 'edge';
  index: number;
  status: 'unchanged' | 'modified' | 'split' | 'merged' | 'deleted' | 'unknown';
  targets: number[];
  adjacentFaces?: number[];
};
export type BooleanTopologyInspection = {
  kind: 'boolean-topology';
  entries: BooleanTopologyEntry[];
  cutEndFace?: number;
  cutShoulderFace?: number;
  /** Planes indexed on operand b of a replayed sketch cut. */
  cutToolPlanes?: PlanarFaceDescriptor[];
  /** Adjacent result face indices for each result edge of a replayed sketch cut. */
  resultEdgeFaces?: number[][];
};
export type InterferenceOperand = {
  brep: string;
  position: Vec3;
  /** Unit world rotation in Three.js x, y, z, w order. */
  quaternion: [number, number, number, number];
};
export type KernelWorkerRequest=KernelRequest|BooleanTopologyRequest|{op:'planar-faces';brep:string;includeEdges?:boolean}|
 {op:'interference-volume';a:InterferenceOperand;b:InterferenceOperand}|
 {op:'interference-preview';a:InterferenceOperand;b:InterferenceOperand}|
 {op:'clearance';a:InterferenceOperand;b:InterferenceOperand};
export type KernelWorkerOutput=KernelOutput|PlanarFaceInspection|BooleanTopologyInspection|
 {kind:'interference-volume';volume:number}|{kind:'interference-preview';body:KernelBodyResult}|
 {kind:'clearance';distance:number};
export type KernelWorkerReply={id:number;result:KernelWorkerOutput}|{id:number;error:string};
/** Transient session-local reference, not persistent topology naming. */
export type ExactSelection={reference:import('./references').GeometryReference;renderScope:string|null};
