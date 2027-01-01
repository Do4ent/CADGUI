import {useLayoutEffect,useRef} from 'react';
import {Html,useBounds} from '@react-three/drei';
import {useFrame,useThree} from '@react-three/fiber';
import {OrthographicCamera,PerspectiveCamera,Vector3} from 'three';
import type {OrbitControls} from 'three-stdlib';
import type {KernelBodyResult} from './types';

const margin=1.2;

/** Frame the world-space bounds while retaining the current view direction. */
export function frameInterference(camera:OrthographicCamera|PerspectiveCamera,bounds:KernelBodyResult['bounds']):Vector3 {
 const [min,max]=bounds;
 const center=new Vector3(...min).lerp(new Vector3(...max),.5);
 const inverseRotation=camera.quaternion.clone().invert();
 let width=0,height=0,depth=0,distance=0;
 const verticalSlope=camera instanceof PerspectiveCamera?Math.tan(camera.getEffectiveFOV()*Math.PI/360):1;
 const horizontalSlope=camera instanceof PerspectiveCamera?verticalSlope*camera.aspect:1;
 for(const x of [min[0],max[0]])for(const y of [min[1],max[1]])for(const z of [min[2],max[2]]){
  const corner=new Vector3(x,y,z).sub(center).applyQuaternion(inverseRotation);
  width=Math.max(width,Math.abs(corner.x));
  height=Math.max(height,Math.abs(corner.y));
  depth=Math.max(depth,Math.abs(corner.z));
  const clearance=margin*Math.max(Math.abs(corner.x)/horizontalSlope,Math.abs(corner.y)/verticalSlope);
  distance=Math.max(distance,corner.z+clearance);
 }
 const minExtent=Math.max(width,height,depth,1e-6)*.01;
 if(camera instanceof OrthographicCamera){
  camera.zoom=Math.min((camera.right-camera.left)/(2*Math.max(width,minExtent)),
   (camera.top-camera.bottom)/(2*Math.max(height,minExtent)))/margin;
 }
 distance=Math.max(depth+2*minExtent,distance);
 camera.near=Math.min(camera.near,minExtent);
 camera.far=Math.max(camera.far,distance+depth+minExtent);
 camera.position.copy(center).add(new Vector3(0,0,distance).applyQuaternion(camera.quaternion));
 camera.updateProjectionMatrix();
 camera.updateMatrixWorld();
 return center;
}

export function InterferenceZoom({result}:{result:KernelBodyResult}){
 const camera=useThree(state=>state.camera);
 const controls=useThree(state=>state.controls) as OrbitControls|null;
 const invalidate=useThree(state=>state.invalidate);
 const bounds=useBounds();
 const framedSize=useRef<{width:number;height:number}|null>(null);
 useFrame(({size})=>{
  if(!(camera instanceof OrthographicCamera||camera instanceof PerspectiveCamera))return;
  if(framedSize.current?.width===size.width&&framedSize.current?.height===size.height)return;
  // Bounds schedules its scene fit in a layout effect when the viewport mounts or resizes.
  bounds.refresh();
  const center=frameInterference(camera,result.bounds);
  controls?.target.copy(center);
  framedSize.current=size;
 },-.5);
 useLayoutEffect(()=>{
  if(!(camera instanceof OrthographicCamera||camera instanceof PerspectiveCamera))return;
  const {near,far,zoom}=camera;
  const position=camera.position.clone();
  const orientation=camera.quaternion.clone();
  const target=controls?.target.clone();
  framedSize.current=null;
  invalidate();
  return ()=>{
   bounds.refresh();
   if(target)controls?.target.copy(target);
   camera.position.copy(position);
   camera.quaternion.copy(orientation);
   camera.near=near;
   camera.far=far;
   camera.zoom=zoom;
   camera.updateProjectionMatrix();
   camera.updateMatrixWorld();
   invalidate();
  };
 },[bounds,camera,controls,invalidate,result]);
 return <Html style={{pointerEvents:'none'}}><span hidden data-interference-zoom="true"/></Html>;
}
