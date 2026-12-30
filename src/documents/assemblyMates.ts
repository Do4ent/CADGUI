import {validateAssemblyPlanarFaceReference,type AssemblyPlanarFaceReference} from './assemblyFaceReferences';
import {Euler, Matrix4, Quaternion, Vector3} from 'three';

type Triple = readonly [number, number, number];
type Rotation = readonly [number, number, number, number];
export interface AssemblyPlacement {
  id: string;
  position: Triple;
  rotation: Triple;
}
export interface FixedAssemblyMate {
  leaderId: string;
  followerId: string;
  translation: Triple;
  quaternion: Rotation;
}
export interface DistanceAssemblyMate {
  leaderId: string;
  followerId: string;
  direction: Triple;
  distance: number;
  quaternion: Rotation;
}
export interface AngularAssemblyMate extends FixedAssemblyMate {
  angle: number;
}
export type HingeAxis = 'X' | 'Y' | 'Z' | Triple;
export interface HingeAssemblyMate extends FixedAssemblyMate {
  hingeAngle: number;
  hingeAxis: HingeAxis;
  hingePivot?: Triple;
  angularLimits?: AngularLimits;
}
export type AxialLimits = readonly [number, number];
export type AngularLimits = readonly [number, number];
export interface SliderAssemblyMate extends FixedAssemblyMate {
  sliderAxis: HingeAxis;
  sliderOffset: number;
  axialLimits?: AxialLimits;
}
// The aligned zero pose and optional drives along and around the original leader cylinder axis.
export interface CoaxialAssemblyMate extends FixedAssemblyMate {
  coaxial: true;
  coaxialAxis?: Triple;
  axialOffset?: number;
  axialLimits?: AxialLimits;
  coaxialPivot?: Triple;
  coaxialAngle?: number;
  angularLimits?: AngularLimits;
  cylinderFaces?: {leader: AssemblyPlanarFaceReference; follower: AssemblyPlanarFaceReference};
}
export interface PlanarAssemblyMate extends FixedAssemblyMate {
  leaderFace: AssemblyPlanarFaceReference;
  followerFace: AssemblyPlanarFaceReference;
}
export type AssemblyMate = FixedAssemblyMate | DistanceAssemblyMate | AngularAssemblyMate | HingeAssemblyMate | PlanarAssemblyMate | CoaxialAssemblyMate | SliderAssemblyMate;
export type MateParameter = {
  kind: 'distance' | 'angular' | 'hinge' | 'coaxial' | 'slider';
  value: number;
  axis?: HingeAxis;
  pivot?: Triple;
  coaxialAngle?: number;
  // Omit to preserve existing limits on edit, or pass null to remove them.
  axialLimits?: AxialLimits | null;
  angularLimits?: AngularLimits | null;
};
export const MAX_AXIAL_OFFSET = 1e6;
export const validAxialOffset = (offset: unknown): offset is number =>
  typeof offset === 'number' && Number.isFinite(offset) && Math.abs(offset) <= MAX_AXIAL_OFFSET;
function validDriveLimits(
  limits: unknown, value: unknown, validValue: (input: unknown) => input is number,
): limits is readonly [number, number] {
  if (!Array.isArray(limits) || limits.length !== 2 || !Object.hasOwn(limits, 0) || !Object.hasOwn(limits, 1)) {
    return false;
  }
  const min = limits[0];
  const max = limits[1];
  return validValue(min) && validValue(max) && validValue(value) && min <= value && value <= max;
}
export function validAxialLimits(limits: unknown, offset: unknown): limits is AxialLimits {
  return validDriveLimits(limits, offset, validAxialOffset);
}
export const MAX_MATE_ANGLE = 180;
export const validMateAngle = (angle: unknown): angle is number => typeof angle === 'number' && Number.isFinite(angle) && Math.abs(angle) <= MAX_MATE_ANGLE;
export function validAngularLimits(limits: unknown, angle: unknown): limits is AngularLimits {
  return validDriveLimits(limits, angle, validMateAngle);
}
export const MAX_MATE_DISTANCE = Math.hypot(2e6, 2e6, 2e6);
export const validMateDistance = (distance: number) =>
  Number.isFinite(distance) && distance >= 0 && distance <= MAX_MATE_DISTANCE;

export interface AssemblyWorldPose {
  position: Triple;
  quaternion: Rotation;
}
const radians = Math.PI / 180;
const hingeAxes = {
  X: new Vector3(1, 0, 0),
  Y: new Vector3(0, 1, 0),
  Z: new Vector3(0, 0, 1),
};
const axisComponentMagnitude = ([x, y, z]: Triple) => Math.max(Math.abs(x), Math.abs(y), Math.abs(z));
export const MAX_HINGE_AXIS_COMPONENT = 1e6;
export function validHingeAxis(axis: unknown): axis is HingeAxis {
  if (axis === 'X' || axis === 'Y' || axis === 'Z') return true;
  if (!Array.isArray(axis) || !finite(axis, 3)) return false;
  const magnitude = axisComponentMagnitude([axis[0], axis[1], axis[2]]);
  return magnitude > 0 && magnitude <= MAX_HINGE_AXIS_COMPONENT;
}
/** Reverse a hinge or slider direction without mutating shared axes or rescaling custom input. */
export function reverseMateAxis(axis: HingeAxis): HingeAxis {
  if (!validHingeAxis(axis)) throw new Error('Некорректное направление оси сопряжения');
  const direction = typeof axis === 'string' ? hingeAxes[axis].clone() : new Vector3(...axis);
  const {x, y, z} = direction.negate();
  return [x || 0, y || 0, z || 0];
}

const unitAxis = (axis: HingeAxis) => {
  if (typeof axis === 'string') return hingeAxes[axis];
  const [x, y, z] = axis;
  // Scale first so subnormal components retain their direction during normalization.
  const magnitude = axisComponentMagnitude(axis);
  return new Vector3(x / magnitude, y / magnitude, z / magnitude).normalize();
};
const axisRotation = (axis: HingeAxis, degrees: number) =>
  new Quaternion().setFromAxisAngle(unitAxis(axis), degrees * radians);
const heading = (orientation: Quaternion) => {
  const axis = new Vector3(1, 0, 0).applyQuaternion(orientation);
  return Math.hypot(axis.x, axis.y) < 1e-9 ? undefined : Math.atan2(axis.y, axis.x) / radians;
};
const finite = (values: readonly number[], size: number) =>
  Array.isArray(values) && values.length === size && Array.from(values).every(Number.isFinite);
const validCoaxialAxis = (axis: unknown): axis is Triple =>
  Array.isArray(axis) && finite(axis, 3) && Math.abs(Math.hypot(...axis) - 1) <= 1e-9;
export const MAX_HINGE_PIVOT_COORDINATE = 1e6;
export const validHingePivot = (pivot: unknown): pivot is Triple =>
  Array.isArray(pivot) && pivot.length === 3 && Array.from(pivot).every(coordinate =>
    typeof coordinate === 'number' && Math.abs(coordinate) <= MAX_HINGE_PIVOT_COORDINATE);

function validateCylinderFaces(value: unknown, leaderId: string, followerId: string): NonNullable<CoaxialAssemblyMate['cylinderFaces']> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 2 ||
      !Object.hasOwn(value, 'leader') || !Object.hasOwn(value, 'follower')) {
    throw Error('Некорректные ссылки на цилиндрические грани');
  }
  const pair = value as Record<string, unknown>;
  const leader = validateAssemblyPlanarFaceReference(pair.leader);
  const follower = validateAssemblyPlanarFaceReference(pair.follower);
  if (leader.occurrenceId !== leaderId || follower.occurrenceId !== followerId) {
    throw Error('Ссылки на цилиндрические грани не соответствуют вхождениям сопряжения');
  }
  return {leader, follower};
}

/** Evaluate a validated mate in its leader frame without modifying its zero pose. */
export function drivenLocalPose(mate: AssemblyMate) {
  const offset = 'distance' in mate
    ? new Vector3(...mate.direction).setLength(mate.distance)
    : new Vector3(...mate.translation);
  const relative = new Quaternion(...mate.quaternion);
  if ('coaxial' in mate && mate.coaxialAxis && mate.axialOffset !== undefined) {
    if (mate.coaxialPivot && mate.coaxialAngle !== undefined && mate.coaxialAngle !== 0) {
      const pivot = new Vector3(...mate.coaxialPivot);
      const drive = axisRotation(mate.coaxialAxis, mate.coaxialAngle);
      offset.sub(pivot).applyQuaternion(drive).add(pivot);
      relative.premultiply(drive);
    }
    offset.addScaledVector(new Vector3(...mate.coaxialAxis), mate.axialOffset);
  }
  if ('hingeAngle' in mate && mate.hingeAngle !== 0) {
    const drive = axisRotation(mate.hingeAxis, mate.hingeAngle);
    if (mate.hingePivot) {
      const pivot = new Vector3(...mate.hingePivot);
      offset.sub(pivot).applyQuaternion(drive).add(pivot);
    } else {
      offset.applyQuaternion(drive);
    }
    relative.premultiply(drive);
  }
  if ('sliderOffset' in mate && mate.sliderOffset !== 0) offset.addScaledVector(unitAxis(mate.sliderAxis), mate.sliderOffset);
  if ('angle' in mate) relative.premultiply(axisRotation('Z', mate.angle));
  return {offset, relative};
}

/** Apply assembly constraints in dependency order without altering stored poses. */
export function resolveAssemblyPoses(
  placements: readonly AssemblyPlacement[],
  mates: readonly AssemblyMate[],
): Map<string, AssemblyWorldPose> {
  const base = new Map<string, AssemblyWorldPose>();
  for (const {id, position, rotation} of placements) {
    if (!id || base.has(id) || !finite(position, 3) || !finite(rotation, 3)) {
      throw new Error('Invalid assembly placement');
    }
    const euler = new Euler(rotation[0] * radians, rotation[1] * radians, rotation[2] * radians, 'XYZ');
    base.set(id, {position: [...position], quaternion: new Quaternion().setFromEuler(euler).toArray()});
  }

  const incoming = new Map<string, AssemblyMate>();
  const children = new Map<string, AssemblyMate[]>();
  for (const mate of mates) {
    const {leaderId, followerId, quaternion} = mate;
    if (leaderId === followerId || !base.has(leaderId) || !base.has(followerId) || incoming.has(followerId)) {
      throw new Error('Invalid mate endpoints or multiple leaders');
    }
    const validOffset = 'distance' in mate
      ? validMateDistance(mate.distance) && finite(mate.direction, 3) && Math.abs(Math.hypot(...mate.direction) - 1) <= 1e-9
      : finite(mate.translation, 3);
    if (!validOffset || !finite(quaternion, 4) || Math.abs(Math.hypot(...quaternion) - 1) > 1e-9) {
      throw new Error('Invalid relative pose');
    }
    const hasAxialDrive = 'coaxialAxis' in mate || 'axialOffset' in mate;
    const hasAxialLimits = 'axialLimits' in mate;
    const hasSpin = 'coaxialPivot' in mate || 'coaxialAngle' in mate;
    const hasAngularLimits = 'angularLimits' in mate;
    const hasHinge = 'hingeAngle' in mate || 'hingeAxis' in mate || 'hingePivot' in mate;
    const hasSlider = 'sliderAxis' in mate || 'sliderOffset' in mate;
    const hasCylinderFaces = 'cylinderFaces' in mate;
    if (hasSlider) {
      if (!('sliderAxis' in mate) || !('sliderOffset' in mate) ||
          'coaxial' in mate || 'distance' in mate || 'direction' in mate || 'angle' in mate ||
          'leaderFace' in mate || 'followerFace' in mate || hasHinge || hasAxialDrive || hasSpin || hasCylinderFaces ||
          hasAngularLimits || !validHingeAxis(mate.sliderAxis) || !validAxialOffset(mate.sliderOffset) ||
          (hasAxialLimits && !validAxialLimits(mate.axialLimits, mate.sliderOffset))) {
        throw new Error('Некорректное поступательное сопряжение');
      }
    } else if ('coaxial' in mate || hasAxialDrive || hasAxialLimits || hasSpin || hasCylinderFaces || (hasAngularLimits && !hasHinge)) {
      if (!('coaxial' in mate) || mate.coaxial !== true || 'distance' in mate || 'direction' in mate ||
          'angle' in mate || 'leaderFace' in mate || 'followerFace' in mate || hasHinge ||
          (hasAxialDrive && (!validCoaxialAxis(mate.coaxialAxis) || !validAxialOffset(mate.axialOffset))) ||
          (hasAxialLimits && (!hasAxialDrive || !validAxialLimits(mate.axialLimits, mate.axialOffset))) ||
          (hasSpin && (!hasAxialDrive || !validHingePivot(mate.coaxialPivot) ||
            !validMateAngle(mate.coaxialAngle))) ||
          (hasCylinderFaces && (!hasAxialDrive || !hasSpin)) ||
          (hasAngularLimits && (!hasSpin || !validAngularLimits(mate.angularLimits, mate.coaxialAngle)))) {
        throw new Error('Некорректное сопряжение соосности');
      }
      if (hasCylinderFaces) validateCylinderFaces(mate.cylinderFaces, leaderId, followerId);
    }
    if (hasHinge) {
      if (!('hingeAngle' in mate) || !('hingeAxis' in mate) ||
          'distance' in mate || 'direction' in mate || 'angle' in mate || 'leaderFace' in mate || 'followerFace' in mate ||
          !validMateAngle(mate.hingeAngle) || !validHingeAxis(mate.hingeAxis) ||
          ('hingePivot' in mate && !validHingePivot(mate.hingePivot)) ||
          (hasAngularLimits && !validAngularLimits(mate.angularLimits, mate.hingeAngle))) {
        throw new Error('Некорректное шарнирное сопряжение');
      }
    }
    if ('angle' in mate) {
      const capturedHeading = heading(new Quaternion(...quaternion).normalize());
      if (!validMateAngle(mate.angle) || capturedHeading === undefined || Math.abs(capturedHeading) > 1e-4) {
        throw new Error('Некорректный угол сопряжения');
      }
    }
    incoming.set(followerId, mate);
    const siblings = children.get(leaderId) ?? [];
    siblings.push(mate);
    children.set(leaderId, siblings);
  }

  const resolved = new Map([...base].filter(([id]) => !incoming.has(id)));
  const order = [...resolved.keys()];
  for (const id of order) {
    const leader = resolved.get(id)!;
    const orientation = new Quaternion(...leader.quaternion);
    for (const mate of children.get(id) ?? []) {
      const {offset, relative} = drivenLocalPose(mate);
      const position = offset.applyQuaternion(orientation)
        .add(new Vector3(...leader.position)).toArray();
      if (!finite(position, 3)) throw new Error('Invalid resolved position');
      const quaternion = orientation.clone().multiply(relative).normalize().toArray();
      resolved.set(mate.followerId, {position, quaternion});
      order.push(mate.followerId);
    }
  }
  if (resolved.size !== base.size) throw new Error('Assembly mate cycle');
  return resolved;
}

/** Express a world pose in another rigid frame. */
export function assemblyPoseRelativeTo(pose: AssemblyWorldPose, frame: AssemblyWorldPose): AssemblyWorldPose {
  const inverse = new Quaternion(...frame.quaternion).invert();
  const position = new Vector3(...pose.position).sub(new Vector3(...frame.position)).applyQuaternion(inverse).toArray();
  const quaternion = inverse.multiply(new Quaternion(...pose.quaternion)).normalize().toArray();
  return {position, quaternion};
}

/** Capture the current world poses so attaching a mate causes no movement. */
export function fixedAssemblyMateFromPoses(
  world: ReadonlyMap<string, AssemblyWorldPose>, leaderId: string, followerId: string,
): FixedAssemblyMate {
  const leader = world.get(leaderId);
  const follower = world.get(followerId);
  if (!leader || !follower) throw new Error('Missing assembly occurrence');
  const relative = assemblyPoseRelativeTo(follower, leader);
  return {leaderId, followerId, translation: relative.position, quaternion: relative.quaternion};
}

/** Capture the bearing and orientation in the leader frame. Coincident origins use leader +X. */
export function distanceAssemblyMateFromPoses(
  world: ReadonlyMap<string, AssemblyWorldPose>, leaderId: string, followerId: string, distance: number,
): DistanceAssemblyMate {
  const {translation, quaternion} = fixedAssemblyMateFromPoses(world, leaderId, followerId);
  const position = new Vector3(...translation);
  const direction = position.lengthSq() === 0 ? [1, 0, 0] as const : position.normalize().toArray();
  return {leaderId, followerId, direction, distance, quaternion};
}

/** Capture relative position and remove the heading while preserving tilt and roll. */
export function angularAssemblyMateFromPoses(
  world: ReadonlyMap<string, AssemblyWorldPose>, leaderId: string, followerId: string, angle: number,
): AngularAssemblyMate {
  const fixed = fixedAssemblyMateFromPoses(world, leaderId, followerId);
  const orientation = new Quaternion(...fixed.quaternion);
  const capturedHeading = heading(orientation);
  if (capturedHeading === undefined) {
    throw Error('Ось +X ведомого вхождения параллельна оси Z ведущего. Задайте исходное направление.');
  }
  return {...fixed, angle, quaternion: orientation.premultiply(axisRotation('Z', -capturedHeading)).normalize().toArray()};
}

/** Capture the current relative pose as zero about a leader-local axis and pivot. */
export function hingeAssemblyMateFromPoses(
  world: ReadonlyMap<string, AssemblyWorldPose>, leaderId: string, followerId: string,
  angle: number, axis: HingeAxis = 'Z', pivot?: Triple, angularLimits?: AngularLimits,
): HingeAssemblyMate {
  if (!validMateAngle(angle) || !validHingeAxis(axis) || (pivot !== undefined && !validHingePivot(pivot)) ||
      (angularLimits !== undefined && !validAngularLimits(angularLimits, angle))) {
    throw new Error('Некорректное шарнирное сопряжение');
  }
  const mate: HingeAssemblyMate = {
    ...fixedAssemblyMateFromPoses(world, leaderId, followerId), hingeAngle: angle,
    hingeAxis: typeof axis === 'string' ? axis : [...axis],
  };
  if (pivot !== undefined) mate.hingePivot = [...pivot];
  if (angularLimits !== undefined) mate.angularLimits = [angularLimits[0], angularLimits[1]];
  return mate;
}

/** Capture the current relative pose as zero for travel along a leader-local axis. */
export function sliderAssemblyMateFromPoses(
  world: ReadonlyMap<string, AssemblyWorldPose>, leaderId: string, followerId: string,
  offset: number, axis: HingeAxis = 'X', axialLimits?: AxialLimits,
): SliderAssemblyMate {
  if (!validHingeAxis(axis) || !validAxialOffset(offset) ||
      (axialLimits !== undefined && !validAxialLimits(axialLimits, offset))) {
    throw new Error('Некорректное поступательное сопряжение');
  }
  const mate: SliderAssemblyMate = {
    ...fixedAssemblyMateFromPoses(world, leaderId, followerId), sliderOffset: offset,
    sliderAxis: typeof axis === 'string' ? axis : [...axis],
  };
  if (axialLimits !== undefined) mate.axialLimits = [...axialLimits];
  return mate;
}

export function createFixedAssemblyMate(
  placements: readonly AssemblyPlacement[],
  mates: readonly AssemblyMate[],
  leaderId: string,
  followerId: string,
): FixedAssemblyMate {
  const mate = fixedAssemblyMateFromPoses(resolveAssemblyPoses(placements, mates), leaderId, followerId);
  resolveAssemblyPoses(placements, [...mates, mate]);
  return mate;
}

/** Materialize the solved pose in the existing placement format for detach. */
export function materializeAssemblyPlacement(id: string, pose: AssemblyWorldPose): {id: string; position: [number, number, number]; rotation: [number, number, number]} {
  const matrix = new Matrix4().makeRotationFromQuaternion(new Quaternion(...pose.quaternion));
  const [m11, m21, , , m12, m22, , , m13, m23, m33] = matrix.elements;
  const cosY = Math.hypot(m11, m12);
  const y = Math.atan2(m13, cosY);
  // Only use the singular solution at the singularity. Early rounding here
  // would change the solved orientation on detach near a 90 degree Y angle.
  const x = cosY > 1e-12 ? Math.atan2(-m23, m33) : Math.atan2(Math.sign(m13) * m21, m22);
  const z = cosY > 1e-12 ? Math.atan2(-m12, m11) : 0;
  return {
    id,
    position: [...pose.position],
    rotation: [x / radians, y / radians, z / radians],
  };
}

/** Strict native document validation and detached storage values. */
export function validateAssemblyMates(value: unknown): AssemblyMate[] {
  if (!Array.isArray(value) || value.length > 99) throw Error('Некорректные сопряжения');
  return Array.from(value, raw => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Некорректное сопряжение');
    const isDistance = Object.hasOwn(raw, 'distance');
    const isAngular = Object.hasOwn(raw, 'angle');
    const isHinge = Object.hasOwn(raw, 'hingeAngle') || Object.hasOwn(raw, 'hingeAxis');
    const isSlider = Object.hasOwn(raw, 'sliderAxis') || Object.hasOwn(raw, 'sliderOffset');
    const hasPivot = Object.hasOwn(raw, 'hingePivot');
    const keys = ['leaderId', 'followerId', 'quaternion', ...(isDistance ? ['direction', 'distance'] : ['translation'])];
    if (isAngular) keys.push('angle');
    if (isHinge) keys.push('hingeAngle', 'hingeAxis');
    if (isHinge && hasPivot) keys.push('hingePivot');
    if (isSlider) keys.push('sliderAxis', 'sliderOffset');
    const isPlanar = Object.hasOwn(raw, 'leaderFace') || Object.hasOwn(raw, 'followerFace');
    if (isPlanar) keys.push('leaderFace','followerFace');
    const isCoaxial = Object.hasOwn(raw,'coaxial');
    if (isCoaxial) keys.push('coaxial');
    const hasAxialDrive = Object.hasOwn(raw, 'coaxialAxis') || Object.hasOwn(raw, 'axialOffset');
    if (isCoaxial && hasAxialDrive) keys.push('coaxialAxis', 'axialOffset');
    const hasAxialLimits = Object.hasOwn(raw, 'axialLimits');
    if ((isCoaxial || isSlider) && hasAxialLimits) keys.push('axialLimits');
    const hasSpin = Object.hasOwn(raw, 'coaxialPivot') || Object.hasOwn(raw, 'coaxialAngle');
    if (isCoaxial && hasSpin) keys.push('coaxialPivot', 'coaxialAngle');
    const hasCylinderFaces = Object.hasOwn(raw, 'cylinderFaces');
    if (isCoaxial && hasCylinderFaces) keys.push('cylinderFaces');
    const hasAngularLimits = Object.hasOwn(raw, 'angularLimits');
    if ((isCoaxial || isHinge) && hasAngularLimits) keys.push('angularLimits');
    if ((isCoaxial && raw.coaxial !== true) ||
        Number(isCoaxial) + Number(isDistance) + Number(isAngular) + Number(isHinge) + Number(isPlanar) + Number(isSlider) > 1 ||
        Object.keys(raw).length !== keys.length || !keys.every(key => Object.hasOwn(raw, key)) ||
        typeof raw.leaderId !== 'string' || typeof raw.followerId !== 'string' || !finite(raw.quaternion, 4)) {
      throw Error('Некорректное сопряжение');
    }
    if ((hasAxialDrive && (!isCoaxial || !validCoaxialAxis(raw.coaxialAxis) || !validAxialOffset(raw.axialOffset))) ||
        (isCoaxial && hasAxialLimits && (!hasAxialDrive || !validAxialLimits(raw.axialLimits, raw.axialOffset))) ||
        (hasSpin && (!hasAxialDrive || !validHingePivot(raw.coaxialPivot) || !validMateAngle(raw.coaxialAngle))) ||
        (hasCylinderFaces && (!hasAxialDrive || !hasSpin)) ||
        (isCoaxial && hasAngularLimits && (!hasSpin || !validAngularLimits(raw.angularLimits, raw.coaxialAngle)))) {
      throw Error('Некорректное сопряжение соосности');
    }
    if (isDistance) {
      if (!validMateDistance(raw.distance) || !finite(raw.direction, 3)) throw Error('Некорректное расстояние сопряжения');
      return {...raw, direction: [...raw.direction], quaternion: [...raw.quaternion]};
    }
    if (isAngular && !validMateAngle(raw.angle)) throw Error('Некорректный угол сопряжения');
    if (isHinge && (!validMateAngle(raw.hingeAngle) || !validHingeAxis(raw.hingeAxis) ||
        (hasPivot && !validHingePivot(raw.hingePivot)) ||
        (hasAngularLimits && !validAngularLimits(raw.angularLimits, raw.hingeAngle)))) {
      throw Error('Некорректное шарнирное сопряжение');
    }
    if (isSlider && (!validHingeAxis(raw.sliderAxis) || !validAxialOffset(raw.sliderOffset) ||
        (hasAxialLimits && !validAxialLimits(raw.axialLimits, raw.sliderOffset)))) {
      throw Error('Некорректное поступательное сопряжение');
    }
    if (!finite(raw.translation, 3)) throw Error('Некорректное фиксированное сопряжение');
    if (isPlanar) {
      const leaderFace = validateAssemblyPlanarFaceReference(raw.leaderFace);
      const followerFace = validateAssemblyPlanarFaceReference(raw.followerFace);
      if (leaderFace.occurrenceId !== raw.leaderId || followerFace.occurrenceId !== raw.followerId) {
        throw Error('Ссылки на грани не соответствуют вхождениям сопряжения');
      }
      return {...raw, leaderFace, followerFace, translation: [...raw.translation], quaternion: [...raw.quaternion]};
    }
    return {
      ...raw, translation: [...raw.translation], quaternion: [...raw.quaternion],
      ...(isHinge && Array.isArray(raw.hingeAxis) ? {hingeAxis: [...raw.hingeAxis]} : {}),
      ...(isSlider && Array.isArray(raw.sliderAxis) ? {sliderAxis: [...raw.sliderAxis]} : {}),
      ...(hasPivot ? {hingePivot: [...raw.hingePivot]} : {}),
      ...(hasAxialDrive ? {coaxialAxis: [...raw.coaxialAxis]} : {}),
      ...(hasAxialLimits ? {axialLimits: [raw.axialLimits[0], raw.axialLimits[1]]} : {}),
      ...(hasSpin ? {coaxialPivot: [...raw.coaxialPivot]} : {}),
      ...(hasCylinderFaces ? {cylinderFaces: validateCylinderFaces(raw.cylinderFaces, raw.leaderId, raw.followerId)} : {}),
      ...(hasAngularLimits ? {angularLimits: [raw.angularLimits[0], raw.angularLimits[1]]} : {}),
    };
  });
}
