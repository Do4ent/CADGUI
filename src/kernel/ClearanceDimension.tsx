import {useMemo,useSyncExternalStore} from 'react';
import {Html} from '@react-three/drei';
import {createPortal,useThree} from '@react-three/fiber';
import {MeshBVH,type HitPointInfo} from 'three-mesh-bvh';
import {BufferAttribute,BufferGeometry,Euler,Matrix4,Quaternion,Vector3,type Plane} from 'three';
import type {AssemblyInstance} from '../documents/assemblyInstances';
import type {ExactSelectionRuntime} from './selection';
import type {ExactBody,KernelBodyResult} from './types';

export type ClearanceSelection={ids:readonly [string,string];distance:number;violation:boolean};

type InspectionMesh=KernelBodyResult['mesh'];
type PlacedInspection={mesh:InspectionMesh;instance:AssemblyInstance};
const inspectionTrees=new WeakMap<InspectionMesh,MeshBVH>();

function inspectionTree(mesh:InspectionMesh):MeshBVH {
 let tree=inspectionTrees.get(mesh);
 if(!tree){
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new BufferAttribute(mesh.positions,3));
  geometry.setIndex(new BufferAttribute(mesh.indices,1));
  // Preserve inspection triangle order. Both trees are CPU-only and scoped to the immutable mesh.
  tree=new MeshBVH(geometry,{indirect:true});
  // Drei carries its own BVH typings. This geometry is only queried by our BVH version.
  Object.assign(geometry,{boundsTree:tree});
  inspectionTrees.set(mesh,tree);
 }
 return tree;
}

function occurrenceMatrix({position,rotation}:AssemblyInstance):Matrix4 {
 const [x,y,z]=rotation.map(angle=>angle*Math.PI/180);
 return new Matrix4().compose(new Vector3(...position),
  new Quaternion().setFromEuler(new Euler(x,y,z,'XYZ')),new Vector3(1,1,1));
}

/** The tessellation locates the annotation. Its separation never determines the displayed distance. */
export function clearanceWitness(first:PlacedInspection,second:PlacedInspection,distance:number){
 const firstPlacement=occurrenceMatrix(first.instance);
 const secondPlacement=occurrenceMatrix(second.instance);
 const secondToFirst=firstPlacement.clone().invert().multiply(secondPlacement);
 const nearestSecond={} as HitPointInfo;
 const nearestFirst=inspectionTree(first.mesh).closestPointToGeometry(
  inspectionTree(second.mesh).geometry,secondToFirst,undefined,nearestSecond);
 if(!nearestFirst)return null;
 const start=nearestFirst.point.applyMatrix4(firstPlacement);
 const end=nearestSecond.point.applyMatrix4(secondPlacement);
 const anchor=start.clone().lerp(end,.5);
 // Containment can have separated mesh surfaces even when the exact solid distance is zero.
 const span=distance>0&&nearestFirst.distance>0;
 return {anchor,points:span?[start,end]:[anchor]};
}

const noRaycast=()=>{};

export function ClearanceDimension({clearance,instances,bodies,runtime,planes}:{
 clearance:ClearanceSelection;instances:readonly AssemblyInstance[];bodies:readonly ExactBody[];
 runtime:ExactSelectionRuntime;planes:Plane[];
}){
 const scene=useThree(state=>state.scene);
 useSyncExternalStore(runtime.subscribe,runtime.getSnapshot,runtime.getSnapshot);
 const [first,second]=clearance.ids.map(id=>instances.find(instance=>instance.id===id));
 const getMesh=(instance:AssemblyInstance|undefined)=>{
  const body=bodies.find(source=>source.id===instance?.sourceBodyId);
  return body?runtime.inspection(body)?.result?.mesh:undefined;
 };
 const firstMesh=getMesh(first),secondMesh=getMesh(second);
 const {distance,violation}=clearance;
 const witness=useMemo(()=>first&&second&&firstMesh?.indices.length&&secondMesh?.indices.length
  ? clearanceWitness({mesh:firstMesh,instance:first},{mesh:secondMesh,instance:second},distance)
  : null,[first,second,firstMesh,secondMesh,distance]);
 const positions=useMemo(()=>witness?new Float32Array(witness.points.flatMap(point=>point.clone().sub(witness.anchor).toArray())):null,[witness]);
 if(!witness||!positions)return null;
 const color=violation?'#fff39a':'#77e6ff';
 const labelVisible=planes.every(plane=>plane.distanceToPoint(witness.anchor)>=0);
 // Place the overlay outside the Bounds subtree so its geometry never affects a scene fit.
 return createPortal(<group position={witness.anchor}>
  {witness.points.length===2&&<lineSegments raycast={noRaycast} renderOrder={5}>
   <bufferGeometry><bufferAttribute attach="attributes-position" args={[positions,3]}/></bufferGeometry>
   <lineBasicMaterial transparent toneMapped={false} color={color} clippingPlanes={planes} depthTest={false} depthWrite={false}/>
  </lineSegments>}
  <points raycast={noRaycast} renderOrder={6}>
   <bufferGeometry><bufferAttribute attach="attributes-position" args={[positions,3]}/></bufferGeometry>
   <pointsMaterial transparent toneMapped={false} color={color} size={6} sizeAttenuation={false} clippingPlanes={planes} depthTest={false} depthWrite={false}/>
  </points>
  {labelVisible&&<Html center style={{pointerEvents:'none'}}>
   <span data-clearance-distance={distance} data-clearance-violation={violation?'true':undefined}
    style={{display:'block',transform:'translateY(-22px)',whiteSpace:'nowrap',fontSize:12,
     padding:'3px 6px',background:'#172334',color:'#fff',fontWeight:600,
     border:`1px solid ${violation?'#ff838d':color}`}}>
    {distance.toLocaleString('ru-RU',{maximumSignificantDigits:15})} мм
   </span>
  </Html>}
 </group>,scene);
}
