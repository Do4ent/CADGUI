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

export function interferenceOperand(
  item: AssemblyInstance,
  world: ReadonlyMap<string, AssemblyWorldPose>,
  bodies: ReadonlyMap<string, ExactBody>,
): InterferenceOperand | undefined {
  const body = bodies.get(item.sourceBodyId);
  const pose = world.get(item.id);
  if (!body || body.surface || !pose) return undefined;
  return {brep: body.brep, position: [...pose.position], quaternion: [...pose.quaternion]};
}

// One dedicated worker per check keeps cancellation isolated from document rebuilds.
export function checkPatternPairs(
  pairs: readonly PatternPair[],
  world: ReadonlyMap<string, AssemblyWorldPose>,
  bodies: ReadonlyMap<string, ExactBody>,
  client: VolumeClient,
  publish: (state: PatternCheck) => void,
  onHit?: (pair: PatternPair, volume: number) => void,
) {
  let stopped = false;
  let state: PatternCheck = {status: 'running', total: pairs.length, checked: 0, hits: 0};
  async function run() {
    publish(state);
    try {
      for (const pair of pairs) {
        if (stopped) return;
        const [a,b] = pair;
        const first = interferenceOperand(a, world, bodies), second = interferenceOperand(b, world, bodies);
        if (!first || !second) continue;
        const volume = await client.interferenceVolume(first, second);
        if (stopped) return;
        if (!Number.isFinite(volume) || volume < 0) throw Error('Некорректный объём пересечения.');
        state = {...state, checked: state.checked + 1};
        if (volume > 0) {
          state.hits++;
          state.example ??= {names: [a.name, b.name], volume};
          onHit?.(pair, volume);
          if (stopped) return;
        }
        publish(state);
      }
      if (stopped) return;
      publish(state.checked === state.total ? {...state, status: 'done'} : {
        ...state, status: 'error',
        error: `Пропущено пар без двух объёмных тел или их положений: ${state.total - state.checked}.`,
      });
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
