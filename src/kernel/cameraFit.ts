import {Box3, OrthographicCamera, PerspectiveCamera, Vector3, type Object3D} from 'three';
import type {KernelBodyResult} from './types';

export function visibleModelBounds(scene: Object3D): Box3 {
  const box = new Box3();
  scene.updateWorldMatrix(true, true);
  scene.traverseVisible(object => {
    if (object.userData.modelGeometry) box.expandByObject(object);
  });
  return box;
}

export function frameAssembly(camera: OrthographicCamera | PerspectiveCamera, box: Box3) {
  // Leave depth for an orbit around the full diagonal, including edge-on views.
  const radius = Math.max(box.getSize(new Vector3()).length() / 2, 1e-6);
  camera.near = radius * 0.01;
  camera.far = radius * 4;
  return frameWorldBounds(camera, [box.min.toArray(), box.max.toArray()], 1.5, radius);
}

/** Frame the world-space bounds while retaining the current view direction. */
export function frameWorldBounds(camera:OrthographicCamera|PerspectiveCamera,bounds:KernelBodyResult['bounds'],margin=1.2,orbitRadius=0):Vector3 {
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
 distance=Math.max(depth+2*minExtent,distance,orbitRadius*2);
 camera.near=Math.min(camera.near,minExtent);
 camera.far=Math.max(camera.far,distance+Math.max(depth,orbitRadius)+minExtent);
 camera.position.copy(center).add(new Vector3(0,0,distance).applyQuaternion(camera.quaternion));
 camera.updateProjectionMatrix();
 camera.updateMatrixWorld();
 return center;
}
