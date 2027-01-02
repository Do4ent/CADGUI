import {Box3, Matrix4, Quaternion, Vector3} from 'three';
import type {KernelBodyResult} from '../kernel/types';
import type {AssemblyInstance} from './assemblyInstances';
import {validHingeAxis, validHingePivot, type AssemblyMate, type AssemblyWorldPose} from './assemblyMates';
import type {DriveMode} from './mechanism';

type BodyBounds = KernelBodyResult['bounds'];
type SweepRotation = {axis: Vector3; pivot: Vector3; angle: number};

const fullTurn = 2 * Math.PI;
const worldScale = (v: Vector3) => Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z));

function poseMatrix(pose: AssemblyWorldPose | undefined) {
  if (!pose || !pose.position.every(Number.isFinite) ||
      Math.abs(Math.hypot(...pose.quaternion) - 1) > 1e-9 ||
      !pose.quaternion.every(Number.isFinite)) return undefined;
  return new Matrix4().compose(
    new Vector3(...pose.position), new Quaternion(...pose.quaternion), new Vector3(1, 1, 1),
  );
}

function sweepRotation(driver: AssemblyMate, leader: AssemblyWorldPose | undefined, span: number): SweepRotation | undefined {
  const frame = poseMatrix(leader);
  if (!frame) return undefined;
  const direction = 'hingeAxis' in driver ? driver.hingeAxis : 'coaxial' in driver ? driver.coaxialAxis : undefined;
  if (!validHingeAxis(direction)) return undefined;
  const point = 'hingeAxis' in driver ? driver.hingePivot : 'coaxial' in driver ? driver.coaxialPivot : undefined;
  if (point !== undefined && !validHingePivot(point)) return undefined;
  if ('coaxial' in driver && (!point || driver.coaxialAngle === undefined || driver.axialOffset === undefined)) return undefined;

  const axis = typeof direction === 'string'
    ? new Vector3(Number(direction === 'X'), Number(direction === 'Y'), Number(direction === 'Z'))
    : new Vector3(...direction);
  // Divide components individually to preserve subnormal custom axes.
  const scale = worldScale(axis);
  axis.set(axis.x / scale, axis.y / scale, axis.z / scale).transformDirection(frame);
  return {axis, pivot: new Vector3(...(point ?? [0, 0, 0])).applyMatrix4(frame), angle: span * (Math.PI / 180)};
}

function expandArc(box: Box3, corner: Vector3, {axis, pivot, angle}: SweepRotation) {
  const offset = corner.sub(pivot);
  const axial = axis.clone().multiplyScalar(offset.dot(axis));
  const center = axial.clone().add(pivot);
  const radial = offset.sub(axial);
  // Reverse the sine term for a negative sweep so the interval always starts at zero.
  const tangent = new Vector3().crossVectors(axis, radial).multiplyScalar(Math.sign(angle));
  const length = Math.abs(angle);

  for (const component of ['x', 'y', 'z'] as const) {
    // Each component is center + radial * cos(t) + tangent * sin(t).
    const maximum = Math.atan2(tangent[component], radial[component]);
    const peak = maximum < 0 ? maximum + fullTurn : maximum;
    const trough = peak < Math.PI ? peak + Math.PI : peak - Math.PI;
    const amplitude = Math.hypot(radial[component], tangent[component]);
    if (peak <= length) box.max[component] = Math.max(box.max[component], center[component] + amplitude);
    if (trough <= length) box.min[component] = Math.min(box.min[component], center[component] - amplitude);
  }
}

function sweptBox(
  local: BodyBounds | undefined, start: AssemblyWorldPose | undefined, end: AssemblyWorldPose | undefined,
  rotation?: SweepRotation,
) {
  if (!local?.every(point => point.every(Number.isFinite))) return undefined;
  const from = poseMatrix(start);
  const to = poseMatrix(end);
  if (!from || !to) return undefined;
  const {min, max} = new Box3(new Vector3(...local[0]), new Vector3(...local[1]));
  if (min.x > max.x || min.y > max.y || min.z > max.z) return undefined;

  const box = new Box3();
  const corner = new Vector3();
  for (const x of [min.x, max.x]) {
    for (const y of [min.y, max.y]) {
      for (const z of [min.z, max.z]) {
        box.expandByPoint(corner.set(x, y, z).applyMatrix4(to));
        corner.set(x, y, z).applyMatrix4(from);
        box.expandByPoint(corner);
        if (rotation) expandArc(box, corner, rotation);
      }
    }
  }

  // Account for world transforms and cancellation near an extremum or a grazing contact.
  const scale = Math.max(1, worldScale(min), worldScale(max), worldScale(box.min), worldScale(box.max),
    rotation ? worldScale(rotation.pivot) : 0);
  return Number.isFinite(scale) ? box.expandByScalar(1e-6 + 256 * Number.EPSILON * scale) : undefined;
}

/** Prune an interval only when every driven solid's swept box misses every stationary solid. */
export function mayCollideBetween(
  driven: readonly AssemblyInstance[], stationary: readonly AssemblyInstance[],
  bounds: ReadonlyMap<string, BodyBounds>, start: ReadonlyMap<string, AssemblyWorldPose>,
  end: ReadonlyMap<string, AssemblyWorldPose>, driver: AssemblyMate, mode: DriveMode, span: number,
): boolean {
  if (!driven.length || !stationary.length) return false;
  if (!Number.isFinite(span)) return true;

  let rotation: SweepRotation | undefined;
  if (mode === 'rotate') {
    rotation = sweepRotation(driver, start.get(driver.leaderId), span);
    if (!rotation || !end.has(driver.leaderId)) return true;
  }

  const fixedBoxes = [];
  for (const item of stationary) {
    const box = sweptBox(bounds.get(item.sourceBodyId), start.get(item.id), end.get(item.id));
    if (!box) return true;
    fixedBoxes.push(box);
  }
  for (const item of driven) {
    const box = sweptBox(bounds.get(item.sourceBodyId), start.get(item.id), end.get(item.id), rotation);
    if (!box || fixedBoxes.some(fixed => box.intersectsBox(fixed))) return true;
  }
  return false;
}
