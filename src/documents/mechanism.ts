import {Quaternion, Vector3} from 'three';
import {resolveAssemblyHierarchy, type AssemblyGroup} from './assemblyHierarchy';
import type {AssemblyInstance} from './assemblyInstances';
import {
  assemblyPoseRelativeTo, drivenLocalPose, MAX_AXIAL_OFFSET, MAX_MATE_ANGLE,
  type AssemblyMate, type AssemblyWorldPose, type HingeAxis,
} from './assemblyMates';

export type DriveMode = 'rotate' | 'slide';
const radians = Math.PI / 180;
const positionTolerance = 1e-6; // mm
const angleTolerance = 1e-6; // degrees
const limitTolerance = 1e-8;

export function driveValue(mate: AssemblyMate, mode: DriveMode): number | undefined {
  if (mode === 'rotate' && 'hingeAngle' in mate) return mate.hingeAngle;
  if (mode === 'slide' && 'sliderOffset' in mate) return mate.sliderOffset;
  if ('coaxial' in mate && mate.coaxialAxis && mate.axialOffset !== undefined) {
    return mode === 'rotate' ? mate.coaxialAngle : mate.axialOffset;
  }
}

/** Stored stops narrow the model bounds of ±180° or ±1 000 000 mm. */
export function driveLimits(mate: AssemblyMate, mode: DriveMode): readonly [number, number] {
  const max = mode === 'rotate' ? MAX_MATE_ANGLE : MAX_AXIAL_OFFSET;
  const limits = mode === 'rotate'
    ? ('angularLimits' in mate ? mate.angularLimits : undefined)
    : ('axialLimits' in mate ? mate.axialLimits : undefined);
  return limits ? [Math.max(-max, limits[0]), Math.min(max, limits[1])] : [-max, max];
}

function setDrive(mate: AssemblyMate, mode: DriveMode, value: number): AssemblyMate {
  if (mode === 'rotate' && 'hingeAngle' in mate) return {...mate, hingeAngle:value};
  if (mode === 'slide' && 'sliderOffset' in mate) return {...mate, sliderOffset:value};
  if ('coaxial' in mate) return mode === 'rotate' ? {...mate, coaxialAngle:value} : {...mate, axialOffset:value};
  throw Error('У сопряжения нет привода выбранного типа');
}

function driveAxis(mate: AssemblyMate, mode: DriveMode): Vector3 {
  if ('coaxial' in mate && mate.coaxialAxis) return new Vector3(...mate.coaxialAxis);
  let axis: HingeAxis;
  if (mode === 'rotate' && 'hingeAxis' in mate) axis = mate.hingeAxis;
  else if (mode === 'slide' && 'sliderAxis' in mate) axis = mate.sliderAxis;
  else throw Error('У сопряжения нет оси привода выбранного типа');

  if (typeof axis === 'string') return new Vector3(Number(axis === 'X'), Number(axis === 'Y'), Number(axis === 'Z'));
  const [x, y, z] = axis;
  // Match drivenLocalPose for custom directions, including subnormal components.
  const scale = Math.max(Math.abs(x), Math.abs(y), Math.abs(z));
  return new Vector3(x / scale, y / scale, z / scale).normalize();
}

function compensationValue(mate: AssemblyMate, mode: DriveMode, target: AssemblyWorldPose, previous: number) {
  const axis = driveAxis(mate, mode);
  const zero = drivenLocalPose(setDrive(mate, mode, 0));
  const [min, max] = driveLimits(mate, mode);
  let candidates: number[];
  if (mode === 'slide') {
    candidates = [new Vector3(...target.position).sub(zero.offset).dot(axis) / axis.lengthSq()];
  } else {
    const rotation = new Quaternion(...target.quaternion).multiply(zero.relative.invert());
    const component = new Vector3(rotation.x, rotation.y, rotation.z).dot(axis);
    const angle = 2 * Math.atan2(component, rotation.w) / radians;
    candidates = [angle, angle - 360, angle + 360];
  }
  const inRange = candidates.filter(value => min - limitTolerance <= value && value <= max + limitTolerance);
  inRange.sort((first, second) => Math.abs(first - previous) - Math.abs(second - previous));
  if (!inRange.length) throw Error('Компенсация выходит за пределы хода ведомого сопряжения');
  return Math.min(max, Math.max(min, inRange[0]));
}

/**
 * Preview a single bounded drive and optionally hold one directly mated child in its original
 * world pose with a same-mode drive. Residuals are measured in mm and degrees.
 */
export function previewDrive(
  instances: readonly AssemblyInstance[], groups: readonly AssemblyGroup[],
  mates: readonly AssemblyMate[], followerId: string, mode: DriveMode, value: number, close: boolean,
): {mates: AssemblyMate[]; value: number; positionError: number; angleError: number} {
  const driver = mates.find(mate => mate.followerId === followerId);
  if (!driver || driveValue(driver, mode) === undefined) throw Error('У выбранного сопряжения нет привода этого типа');
  if (!Number.isFinite(value)) throw Error('Введите конечное значение привода');
  const [min, max] = driveLimits(driver, mode);
  const applied = Math.min(max, Math.max(min, value));
  const updatedDriver = setDrive(driver, mode, applied);
  const next = mates.map(mate => mate === driver ? updatedDriver : mate);
  if (!close) {
    resolveAssemblyHierarchy(instances, groups, next);
    return {mates:next, value:applied, positionError:0, angleError:0};
  }

  const children = mates.filter(mate => mate.leaderId === followerId && driveValue(mate, mode) !== undefined);
  if (children.length === 0) throw Error('Для замыкания требуется непосредственно ведомое сопряжение с приводом этого типа');
  if (children.length > 1) throw Error('Замыкание неоднозначно: найдено несколько подходящих ведомых сопряжений');
  const [child] = children;
  const {world:before} = resolveAssemblyHierarchy(instances, groups, mates);
  const originalChild = before.get(child.followerId)!;
  const leader = before.get(driver.leaderId)!;
  const leaderRotation = new Quaternion(...leader.quaternion);
  const moved = drivenLocalPose(updatedDriver);
  const movedParent = {
    position:moved.offset.applyQuaternion(leaderRotation).add(new Vector3(...leader.position)).toArray(),
    quaternion:moved.relative.premultiply(leaderRotation).normalize().toArray(),
  };
  const target = assemblyPoseRelativeTo(originalChild, movedParent);
  const compensation = compensationValue(child, mode, target, driveValue(child, mode)!);
  next[mates.indexOf(child)] = setDrive(child, mode, compensation);

  const actualChild = resolveAssemblyHierarchy(instances, groups, next).world.get(child.followerId)!;
  const positionError = new Vector3(...actualChild.position).distanceTo(new Vector3(...originalChild.position));
  const rotation = new Quaternion(...actualChild.quaternion).multiply(new Quaternion(...originalChild.quaternion).invert());
  const angleError = 2 * Math.atan2(Math.hypot(rotation.x, rotation.y, rotation.z), Math.abs(rotation.w)) / radians;
  if (angleError > angleTolerance) throw Error(`Замыкание не сохраняет ориентацию: отклонение ${angleError.toPrecision(4)}°`);
  if (positionError > positionTolerance) throw Error(`Замыкание не сохраняет положение: отклонение ${positionError.toPrecision(4)} мм`);
  return {mates:next, value:applied, positionError, angleError};
}
