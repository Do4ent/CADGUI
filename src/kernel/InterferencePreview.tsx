import {useLayoutEffect,useRef} from 'react';
import {Html,useBounds} from '@react-three/drei';
import {useFrame,useThree} from '@react-three/fiber';
import {OrthographicCamera,PerspectiveCamera} from 'three';
import type {OrbitControls} from 'three-stdlib';
import type {KernelBodyResult} from './types';

import {frameWorldBounds as frameInterference} from './cameraFit';
export {frameInterference};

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
