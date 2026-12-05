import {Euler,Vector3} from 'three';

export type PrototypeRotation = [number,number,number];
export const PROTOTYPE_ROTATION_LIMIT = 360;
const radiansPerDegree = Math.PI / 180;

export function isPrototypeRotation(value: unknown): value is PrototypeRotation {
 return Array.isArray(value) && value.length === 3 && Array.from(value).every(
  angle => typeof angle === 'number' && Number.isFinite(angle) && Math.abs(angle) <= PROTOTYPE_ROTATION_LIMIT,
 );
}

export function prototypeRotationRadians(rotation: PrototypeRotation = [0,0,0]): PrototypeRotation {
 return [rotation[0]*radiansPerDegree,rotation[1]*radiansPerDegree,rotation[2]*radiansPerDegree];
}

export function rotatePrototypePoint(point: PrototypeRotation,rotation?: PrototypeRotation): PrototypeRotation {
 if(!rotation || rotation.every(angle=>angle===0))return point;
 return new Vector3(...point).applyEuler(new Euler(...prototypeRotationRadians(rotation),'XYZ')).toArray();
}
