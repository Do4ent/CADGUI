import type {ExactBody, InterferenceOperand} from '../kernel/types';
import type {AssemblyWorldPose} from './assemblyMates';
import type {AssemblyInstance} from './assemblyInstances';

export type PatternPair = readonly [AssemblyInstance, AssemblyInstance];
export type PatternCheck = {
  status: 'running' | 'done' | 'error';
  checked: number;
  total: number;
  hits: number;
  example?: {names: readonly [string, string]; volume: number};
  error?: string;
};

interface VolumeClient {
  interferenceVolume(a: InterferenceOperand, b: InterferenceOperand): Promise<number>;
  reset(): void;
}

// One dedicated worker per check. Cancelling a large pattern must never
// reset an unrelated document rebuild or report results for another draft.
export function checkPatternPairs(
  pairs: readonly PatternPair[],
  world: ReadonlyMap<string, AssemblyWorldPose>,
  bodies: ReadonlyMap<string, ExactBody>,
  client: VolumeClient,
  publish: (state: PatternCheck) => void,
) {
  let stopped = false;
  let state: PatternCheck = {status: 'running', total: pairs.length, checked: 0, hits: 0};
  function operand(item: AssemblyInstance): InterferenceOperand {
    const body = bodies.get(item.sourceBodyId);
    const pose = world.get(item.id);
    if (!body || body.surface || !pose) throw Error('Для проверки нужны объёмные тела и их положения в сборке.');
    return {brep: body.brep, position: [...pose.position], quaternion: [...pose.quaternion]};
  }
  async function run() {
    publish(state);
    try {
      for (const [a,b] of pairs) {
        if (stopped) return;
        const volume = await client.interferenceVolume(operand(a), operand(b));
        if (stopped) return;
        if (!Number.isFinite(volume) || volume < 0) throw Error('Некорректный объём пересечения.');
        state = {...state, checked: state.checked + 1};
        if (volume > 0) {
          state.hits++;
          state.example ??= {names: [a.name, b.name], volume};
        }
        publish(state);
      }
      publish({...state, status: 'done'});
    } catch (error) {
      if (!stopped) publish({...state, status: 'error', error: error instanceof Error ? error.message : String(error)});
    } finally {
      if (!stopped) client.reset();
      stopped = true;
    }
  }
  void run();
  return (showPartial = false) => {
    if (stopped) return;
    stopped = true;
    client.reset();
    if (showPartial) publish({...state, status: 'done'});
  };
}
