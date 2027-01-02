import type {ExactBody, InterferenceOperand} from '../kernel/types';
import type {AssemblyWorldPose} from './assemblyMates';
import type {AssemblyInstance} from './assemblyInstances';
import {interferenceOperand, type PatternPair} from './patternInterference';

export type ClearanceOptions = {mode: 'pair' | 'all' | 'limit'; a: string; b: string; limit: number};
export type ClearanceResult = {
  ids: readonly [string, string];
  names: readonly [string, string];
  distance: number;
  violation: boolean;
};
export type ClearanceProgress = {
  checked: number;
  total: number;
  status: 'running' | 'done' | 'stopped' | 'error';
  error?: string;
};

interface ClearanceClient {
  clearance(a: InterferenceOperand, b: InterferenceOperand): Promise<number>;
  reset(): void;
}

function clearancePairs(instances: readonly AssemblyInstance[], options: ClearanceOptions): PatternPair[] {
  if (options.mode === 'pair') {
    const a = instances.find(item => item.id === options.a);
    const b = instances.find(item => item.id === options.b);
    if (!a || !b || a === b) throw Error('Выберите два разных вхождения.');
    return [[a, b]];
  }
  if (options.mode === 'limit' && (!Number.isFinite(options.limit) || options.limit <= 0))
    throw Error('Минимальный зазор должен быть больше нуля.');
  const pairs: PatternPair[] = [];
  for (let i = 0; i < instances.length; i++) {
    for (let j = i + 1; j < instances.length; j++) pairs.push([instances[i], instances[j]]);
  }
  return pairs;
}

// Publish a sorted snapshot only on completion or interruption. Re-sorting
// after every worker response would also move the selected row mid-scan.
export function checkClearances(
  instances: readonly AssemblyInstance[],
  world: ReadonlyMap<string, AssemblyWorldPose>,
  bodies: ReadonlyMap<string, ExactBody>,
  options: ClearanceOptions,
  client: ClearanceClient,
  publish: (progress: ClearanceProgress, results: ClearanceResult[]) => void,
) {
  let finished = false, checked = 0, total = 0;
  const results: ClearanceResult[] = [];
  function finish(status: 'done' | 'stopped' | 'error', error?: string, notify = true) {
    if (finished) return;
    finished = true;
    client.reset();
    if (notify) publish({checked, total, status, error}, results.sort((a, b) => a.distance - b.distance));
  }
  async function run() {
    try {
      const pairs = clearancePairs(instances, options);
      total = pairs.length;
      if (!total) throw Error('Нет доступных пар объёмных тел.');
      publish({status: 'running', checked, total}, []);
      for (const [a, b] of pairs) {
        const first = interferenceOperand(a, world, bodies);
        const second = interferenceOperand(b, world, bodies);
        if (!first || !second) throw Error('Не удалось определить положение объёмных тел.');
        const distance = await client.clearance(first, second);
        if (finished) return;
        if (!Number.isFinite(distance) || distance < 0) throw Error('Некорректное расстояние между телами.');
        checked++;
        const violation = options.mode === 'limit' && distance < options.limit;
        if (options.mode !== 'limit' || violation)
          results.push({ids: [a.id, b.id], names: [a.name, b.name], distance, violation});
        if (checked < total) publish({status: 'running', checked, total}, []);
      }
      finish('done');
    } catch (error) {
      finish('error', error instanceof Error ? error.message : String(error));
    }
  }
  void run();
  return (notify = false) => finish('stopped', undefined, notify);
}
