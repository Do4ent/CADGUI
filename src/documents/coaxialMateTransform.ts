import {Quaternion, Vector3} from 'three';
import {assemblyPoseRelativeTo, type AssemblyWorldPose, type FixedAssemblyMate} from './assemblyMates';
import type {CylinderFaceDescriptor} from '../kernel/types';

function cylinderDirection(face: CylinderFaceDescriptor): Vector3 {
  const length = Math.hypot(...face.direction);
  if (!face.origin.every(Number.isFinite) || !Number.isFinite(length) || length === 0 ||
      !Number.isFinite(face.radius) || face.radius <= 0) {
    throw Error('Некорректная геометрия цилиндрической грани');
  }
  const [x, y, z] = face.direction;
  return new Vector3(x / length, y / length, z / length);
}

/** Align cylinder centerlines and retain the follower midpoint's station along the leader axis. */
export function coaxialMateTransform(
  leader: AssemblyWorldPose,
  follower: AssemblyWorldPose,
  leaderFace: CylinderFaceDescriptor,
  followerFace: CylinderFaceDescriptor,
): Pick<FixedAssemblyMate, 'translation' | 'quaternion'> {
  for (const pose of [leader, follower]) {
    const length = Math.hypot(...pose.quaternion);
    if (!pose.position.every(Number.isFinite) || !Number.isFinite(length) || Math.abs(length - 1) > 1e-8) {
      throw Error('Некорректное положение вхождения для соосного сопряжения');
    }
  }

  const relative = assemblyPoseRelativeTo(follower, leader);
  const orientation = new Quaternion(...relative.quaternion);
  const leaderAxis = cylinderDirection(leaderFace);
  const followerAxis = cylinderDirection(followerFace).applyQuaternion(orientation);
  if (followerAxis.dot(leaderAxis) < 0) leaderAxis.negate();

  const followerMidpoint = new Vector3(...followerFace.origin);
  const currentMidpoint = followerMidpoint.clone().applyQuaternion(orientation)
    .add(new Vector3(...relative.position));
  const targetMidpoint = new Vector3(...leaderFace.origin);
  const station = currentMidpoint.sub(targetMidpoint).dot(leaderAxis);
  targetMidpoint.addScaledVector(leaderAxis, station);

  const correction = new Quaternion().setFromUnitVectors(followerAxis, leaderAxis);
  orientation.premultiply(correction).normalize();
  const translation = targetMidpoint.sub(followerMidpoint.applyQuaternion(orientation)).toArray();
  if (!translation.every(Number.isFinite)) {
    throw Error('Некорректное смещение соосного сопряжения');
  }
  return {translation, quaternion: orientation.toArray()};
}
