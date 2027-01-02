import type {KernelClient} from '../kernel/client';
import type {KernelBodyResult} from '../kernel/types';
import {resolveAssemblyHierarchy} from './assemblyHierarchy';
import {assemblySolids} from './assemblyInterference';
import type {AssemblyMate} from './assemblyMates';
import {assessPatternOverlap} from './assemblyPattern';
import type {CadDocument} from './documentModel';
import {driveLimits, driveValue, previewDrive} from './mechanism';
import type {MotionRequest, MotionStatus} from './motionCollisionTypes';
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

      for (let index = 0; index < total; index++) {
        const fraction = index / steps;
        const value = index === 0 ? from : index === steps ? to : (1 - fraction) * from + fraction * to;
        const preview = previewDrive(instances, groups, mates, request.id, request.mode, value, request.close);
        if (index === 0) {
          const missing = active.find(item => !bodies.get(item.sourceBodyId) && (moving.has(item.id) || driven.length));
          if (missing) throw Error(`Нет данных тела для вхождения «${missing.name}».`);
          if (!driven.length) throw Error('В движущейся цепи нет доступных объёмных тел.');
        }
        const {world} = resolveAssemblyHierarchy(instances, groups, preview.mates);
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
            finish({...state, status: 'hit', checked: index + 1,
              hit: {ids: [a.id, b.id], names: [a.name, b.name], value: preview.value, volume}});
            return;
          }
        }

        state = {...state, checked: index + 1, lastClear: preview.value};
        if (state.checked === total) {
          finish({...state, status: 'clear'});
          return;
        }
        publish(state);
        if (state.checked % 8 === 0) {
          // A sweep with no exact candidates still yields for cancellation and progress.
          await new Promise(resolve => setTimeout(resolve, 0));
        }
        if (stopped) return;
      }
    } catch (error) {
      if (!stopped) finish({...state, status: 'error', error: error instanceof Error ? error.message : String(error)});
    }
  }

  void run();
  return () => {
    if (!stopped) finish({...state, status: 'cancelled'});
  };
}
