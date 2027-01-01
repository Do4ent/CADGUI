import type {Counterbore, Countersink} from '../kernel/types';
import type {ExtrusionCapReference} from './extrusionCapReferences';
import type {HoleThread} from './thread';

export type SketchPlane='XY'|'XZ'|'YZ';
export type SketchPoint={id:string;x:number;y:number};
export type SketchConstraint=
 |{id:string;kind:'horizontal'|'vertical'|'coincident';a:string;b:string}
 |{id:string;kind:'dx'|'dy';a:string;b:string;value:number}
 |{id:string;kind:'distance';a:string;b:string;value:number}
 |{id:string;kind:'equal-length';a:string;b:string;c:string;d:string}
 |{id:string;kind:'angle';a:string;b:string;c:string;d:string;value:number}
 |{id:string;kind:'tangent';center:string;point:string;other:string}
 |{id:string;kind:'fixed';pointId:string;x:number;y:number};
export type SketchSegment={id:string;kind:'line';start:string;end:string}|{id:string;kind:'arc';center:string;start:string;end:string;ccw:boolean};
export type SketchGeometry={kind:'mixed';segments:SketchSegment[]}|{kind:'circle';center:string;rim:string}|{kind:'arc';center:string;start:string;end:string;ccw:boolean};
export type MirrorLink = {
  sourceId: string;
  axis: 'u' | 'v' | 'line';
  offset: number;
  angle?: number;
  /** A mirrored inner contour belongs to the mirrored outer profile. */
  ownerId?: string;
};
/** Horizontal/vertical and signed offsets use axes rotated in the sketch plane.
 * Fixed points and geometry remain in plane coordinates. */
export type Sketch={mirrorLink?:MirrorLink;constraintAngle?:number;id:string;name:string;plane:SketchPlane;origin:[number,number,number];points:SketchPoint[];closed:boolean;constraints:SketchConstraint[];geometry?:SketchGeometry;holes?:string[]};
export type SketchExtrusion={id:string;sketchId:string;bodyId:string;depth:number};
export type SketchCut={id:string;sketchId:string;bodyId:string;targetBodyId:string;depth:number;targetCap?:ExtrusionCapReference;blindHole?:true;throughHole?:true;countersink?:Countersink;counterbore?:Counterbore;thread?:HoleThread};
export type SketchRevolution={id:string;sketchId:string;bodyId:string;axis:'u'|'v';offset:number;angle:number};
export type SketchFusion={id:string;bodyId:string;aBodyId:string;bBodyId:string};
export type BodyBooleanFeature={id:string;bodyId:string;aBodyId:string;bBodyId:string;operation:'common'|'cut'};
export type ShellFeature={id:string;bodyId:string;sourceBodyId:string;role:'start-cap'|'end-cap';thickness:number;direction:'inward'|'outward'};
export type DraftFeature = {
  id: string;
  bodyId: string;
  sourceBodyId: string;
  sketchId: string;
  startId: string;
  endId: string;
  neutralRole: 'start-cap' | 'end-cap';
  angle: number;
};
export type EdgeModifierFeature={id:string;bodyId:string;sourceBodyId:string;edgeKey:string;kind:'fillet'|'chamfer';size:number};
export type SuppressedFeatureRecord={featureId:string;groupId?:string;output:{name:string;color:string;visible:boolean}};
export type SketchModelState={version:1;units:'mm';sketches:Sketch[];extrusions:SketchExtrusion[];cuts?:SketchCut[];revolutions?:SketchRevolution[];fusions?:SketchFusion[];bodyBooleans?:BodyBooleanFeature[];edgeModifiers?:EdgeModifierFeature[];shellFeatures?:ShellFeature[];draftFeatures?:DraftFeature[];suppressedFeatures?:SuppressedFeatureRecord[];derivedFeatureOrder?:string[];rootFeatureOrder?:string[];featureRebuildOrder?:string[]};
export type SketchSolveResult={status:'fully-constrained'|'under-constrained'|'inconsistent';dof:number;rank:number;points:SketchPoint[];residual:number;redundant:number;message?:string};

export type SketchCurveProfile={kind:'circle';center:[number,number];radius:number}|{kind:'arc';center:[number,number];radius:number;startAngle:number;sweep:number};

export type SketchMixedEdge={kind:'line';start:[number,number];end:[number,number]}|{kind:'arc';center:[number,number];radius:number;startAngle:number;sweep:number};

export type SketchRegionBoundary={kind:'circle';center:[number,number];radius:number}|{kind:'wire';edges:SketchMixedEdge[]};
export type SketchRegion={outer:SketchRegionBoundary;holes:SketchRegionBoundary[]};
