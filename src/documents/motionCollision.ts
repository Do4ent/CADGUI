import type {KernelClient} from '../kernel/client';
import type {KernelBodyResult} from '../kernel/types';
import {resolveAssemblyHierarchy} from './assemblyHierarchy';
import {assemblySolids} from './assemblyInterference';
import type {AssemblyMate} from './assemblyMates';
import {assessPatternOverlap} from './assemblyPattern';
import type {CadDocument} from './documentModel';
import {driveLimits, driveValue, previewDrive} from './mechanism';
import {mayCollideBetween} from './motionSweepBounds';
import type {MotionHit, MotionRequest, MotionStatus} from './motionCollisionTypes';
import {interferenceOperand, type PatternPair} from './patternInterference';

function drivenChain(mates: readonly AssemblyMate[], request: MotionRequest) {
  const followers = new Map<string, string[]>();
  for (const mate of mates) {
    // Closure preserves the world pose of this follower and therefore its descendants.
    if (request.close && mate.leaderId === request.id && driveValue(mate, request.mode) !== undefined) continue;
    const children = followers.get(mate.leaderId);
    if (children) children.push(mate.followerId);
    else followers.set(mate.leaderId, [mate.followerId]);
  }
  const moving = new Set([request.id]);
  for (const leader of moving) {
    for (const follower of followers.get(leader) ?? []) moving.add(follower);
  }
  return moving;
}

/** Check sampled poses in drive order using a dedicated kernel client. */
export function checkMotion(
  doc: CadDocument,
  request: MotionRequest,
  bounds: ReadonlyMap<string, KernelBodyResult['bounds']>,
  client: Pick<KernelClient, 'interferenceVolume' | 'reset'>,
  publish: (state: MotionStatus) => void,
): () => void {
  const {from, to, steps} = request;
  const single = from === to;
  const valid = Number.isFinite(from) && Number.isFinite(to) &&
    (single || (Number.isInteger(steps) && steps >= 1 && steps <= 200));
  const total = valid ? (single ? 1 : steps + 1) : 0;
  let state: MotionStatus = {status: 'running', checked: 0, total};
  let stopped = false;

  function finish(result: MotionStatus) {
    stopped = true;
    client.reset();
    publish(result);
  }

  async function run() {
    publish(state);
    try {
      if (!valid) throw Error('Укажите конечные границы и от 1 до 200 интервалов проверки.');
      const instances = doc.assemblyInstances ?? [];
      const groups = doc.assemblyGroups ?? [];
      const mates = doc.assemblyFixedMates ?? [];
      const driver = mates.find(mate => mate.followerId === request.id);
      if (!driver) throw Error('Привод не найден.');
      const [min, max] = driveLimits(driver, request.mode);
      if (from < min || from > max || to < min || to > max)
        throw Error('Диапазон проверки выходит за пределы хода.');
      const moving = drivenChain(mates, request);
      const {active, bodies, solids} = assemblySolids(doc);
      const stationary = solids.filter(item => !moving.has(item.id));
      const driven = solids.filter(item => moving.has(item.id));
      const orderedSolids = [...stationary, ...driven];

      const missing = active.find(item => !bodies.has(item.sourceBodyId));
      if (missing) throw Error(`Нет данных тела для вхождения «${missing.name}».`);
      if (!driven.length) throw Error('В движущейся цепи нет доступных объёмных тел.');

      function pose(value: number) {
        const preview = previewDrive(instances, groups, mates, request.id, request.mode, value, request.close);
        const {world} = resolveAssemblyHierarchy(instances, groups, preview.mates);
        return {value: preview.value, world};
      }
      type Pose = ReturnType<typeof pose>;

      async function sample({value, world}: Pose): Promise<MotionHit | undefined> {
        const pairs: PatternPair[] = [];
        assessPatternOverlap(orderedSolids, stationary.length, world, bounds, (a, b) => {
          if (!moving.has(b.id)) pairs.push([a, b]);
        }, {overlapToleranceMm: 0, includeUnchecked: true});

        for (const [a, b] of pairs) {
          const first = interferenceOperand(a, world, bodies);
          const second = interferenceOperand(b, world, bodies);
          if (!first?.brep || !second?.brep) throw Error('Нет данных для точной проверки столкновений.');
          const volume = await client.interferenceVolume(first, second);
          if (stopped) return;
          if (!Number.isFinite(volume) || volume < 0) throw Error('Некорректный объём пересечения.');
          if (volume > 0) {
            return {ids: [a.id, b.id], names: [a.name, b.name], value, volume};
          }
        }
      }

      async function evaluate(point: Pose) {
        const hit = await sample(point);
        if (stopped) return;
        state = {...state, checked: state.checked + 1, ...(hit ? {} : {lastClear: point.value})};
        if (!hit && state.checked < state.total) publish(state);
        // Yield even when every sample was rejected by the broad phase.
        if (state.checked % 8 === 0) await new Promise(resolve => setTimeout(resolve, 0));
        return hit;
      }

      // Traverse left to right in drive order, also for decreasing travel. The
      // right endpoint cannot be recorded as safe before its interior is checked.
      async function interval(left: Pose, right: Pose, depth: number): Promise<MotionHit | undefined> {
        if (stopped) return;
        const middle = (left.value + right.value) / 2;
        if (request.adaptive && depth < 4 && middle !== left.value && middle !== right.value &&
            (request.close || mayCollideBetween(driven, stationary, bounds, left.world, right.world,
              driver!, request.mode, right.value - left.value))) {
          state = {...state, total: state.total + 1};
          const mid = pose(middle);
          const earlier = await interval(left, mid, depth + 1);
          if (earlier || stopped) return earlier;
          return interval(mid, right, depth + 1);
        }

        let hit = await evaluate(right);
        if (!request.adaptive || !hit || stopped) return hit;
        // Refine only a confirmed clear-to-overlap bracket. Every new sample
        // checks all candidate pairs, as a different pair may collide earlier.
        let safe = left.value;
        for (let level = depth; level < 12; level++) {
          const value = (safe + hit.value) / 2;
          if (value === safe || value === hit.value) break;
          state = {...state, total: state.total + 1};
          const candidate = await evaluate(pose(value));
          if (stopped) return;
          if (candidate) hit = candidate;
          else safe = value;
          if (candidate) publish(state);
        }
        return hit;
      }

      let previous = pose(from);
      let hit = await evaluate(previous);
      for (let index = 1; index < total && !hit && !stopped; index++) {
        const fraction = index / steps;
        const next = pose(index === steps ? to : (1 - fraction) * from + fraction * to);
        hit = await interval(previous, next, 0);
        previous = next;
      }
      if (!stopped) finish(hit ? {...state, status: 'hit', hit} : {...state, status: 'clear'});
    } catch (error) {
      if (!stopped) finish({...state, status: 'error', error: error instanceof Error ? error.message : String(error)});
    }
  }

  void run();
  return () => {
    if (!stopped) finish({...state, status: 'cancelled'});
  };
}
