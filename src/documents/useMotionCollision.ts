import {useLayoutEffect, useMemo, useRef, useState} from 'react';
import {KernelClient} from '../kernel/client';
import type {ExactSelectionRuntime} from '../kernel/selection';
import type {KernelBodyResult} from '../kernel/types';
import type {CadDocument} from './documentModel';
import type {DriveMode} from './mechanism';
import {checkMotion} from './motionCollision';
import type {CollisionMode, MotionRange, MotionRequest, MotionStatus} from './motionCollisionTypes';

interface Drive {
  id: string;
  mode: DriveMode;
  value: number;
  close: boolean;
  collision: CollisionMode;
  steps: number;
  adaptive: boolean;
  range?: MotionRange;
  draft?: string;
}

export function useMotionCollision(source: CadDocument, runtime: ExactSelectionRuntime,
  drive: Drive | null, initial: number | undefined) {
  const {id, mode, close, value, collision, steps, adaptive, range, draft} = drive ?? {};
  // Keep the request stable through unrelated inspection and UI updates. A new
  // request must invalidate the previous permission to apply before effects run.
  const request = useMemo<MotionRequest | undefined>(() => {
    if (!id || !mode || close === undefined || value === undefined || initial === undefined ||
        draft !== undefined || !collision || collision === 'off') return;
    if (collision === 'path') return range && {...range, id, mode, close, adaptive};
    if (collision === 'warn') return {from:value, to:value, steps:1, id, mode, close};
    if (!steps || !Number.isInteger(steps) || steps < 1 || steps > 200) return;
    return {from:initial, to:value, steps, id, mode, close, adaptive};
  }, [source, id, mode, close, value, collision, steps, adaptive, range, draft, initial]);
  const [scan, setScan] = useState<{request: MotionRequest; state: MotionStatus}>();
  const cancel = useRef<() => void>();
  useLayoutEffect(() => {
    if (!request) {
      setScan(undefined);
      return;
    }
    let live = true;
    let stop: (() => void) | undefined;
    const total = request.from === request.to ? 1 : request.steps + 1;
    const publish = (state: MotionStatus) => {
      if (live) setScan({request, state});
    };
    publish({status:'running', checked:0, total});
    // Coalesce pointer events before allocating a dedicated OCCT worker.
    const timer = window.setTimeout(() => {
      const bounds = new Map<string, KernelBodyResult['bounds']>();
      for (const body of source.exactModel.bodies) {
        const box = runtime.inspection(body)?.result?.bounds;
        if (box) bounds.set(body.id, box);
      }
      stop = checkMotion(source, request, bounds, new KernelClient(), publish);
    }, collision === 'path' ? 0 : 80);
    cancel.current = () => {
      window.clearTimeout(timer);
      if (stop) stop();
      else publish({status:'cancelled', checked:0, total});
    };
    return () => {
      live = false;
      window.clearTimeout(timer);
      stop?.();
      cancel.current = undefined;
    };
  }, [request, source, runtime, collision]);

  const state = scan && scan.request === request ? scan.state : undefined;
  const hit = state?.hit;
  const complete = state?.status === 'hit' || state?.status === 'clear';
  const display = collision === 'stop'
    ? (state?.lastClear ?? initial)
    : collision === 'path' ? (hit?.value ?? state?.lastClear ?? initial) : value;
  const canApply = collision === 'off' || (complete && (collision === 'warn' ||
    (collision === 'stop' && state?.lastClear !== undefined)));
  return {state, display, canApply, pair: collision === 'stop' ? undefined : hit?.ids,
    cancel: () => cancel.current?.()};
}
