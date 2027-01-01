import {useLayoutEffect, useMemo, useRef, useState} from 'react';
import {KernelClient} from '../kernel/client';
import type {ExactSelectionRuntime} from '../kernel/selection';
import type {KernelBodyResult} from '../kernel/types';
import {activeInterferenceInstances, planAssemblyInterference} from './assemblyInterference';
import {AssemblyInterferenceDialog} from './AssemblyInterferenceDialog';
import type {CadDocument} from './documentModel';
import {checkPatternPairs, type PatternCheck} from './patternInterference';

type Plan = ReturnType<typeof planAssemblyInterference>;
type PairIds = readonly [string, string];
type Highlight = {index: number; ids: PairIds};
type Session = {source: CadDocument; plan?: Plan; error?: string; highlight?: Highlight};
type Hit = NonNullable<PatternCheck['example']> & {ids: PairIds};

export function useAssemblyInterference(doc: CadDocument, inAssembly: boolean,
  blocked: boolean, runtime: ExactSelectionRuntime) {
  const [session, setSession] = useState<Session>();
  const count = useMemo(() => inAssembly && doc.assemblyInstances?.length
    ? activeInterferenceInstances(doc).length : 0, [doc, inAssembly]);
  const reason = blocked ? 'Завершите текущую команду сборки' :
    count < 2
      ? 'Добавьте не менее двух активных вхождений' : undefined;
  const active = inAssembly && !reason && session?.source === doc ? session : undefined;
  useLayoutEffect(() => {
    if (!active) setSession(undefined);
  }, [active]);

  function open() {
    if (!inAssembly || reason) return;
    try {
      // Freeze the broad phase for this document revision. A late inspection
      // can only save work on the next run, never invalidate a running check.
      const bounds = new Map<string, KernelBodyResult['bounds']>();
      for (const body of doc.exactModel.bodies) {
        const box = runtime.inspection(body)?.result?.bounds;
        if (box) bounds.set(body.id, box);
      }
      setSession({source: doc, plan: planAssemblyInterference(doc, bounds)});
    } catch (error) {
      setSession({source: doc, error: error instanceof Error ? error.message : String(error)});
    }
  }

  function highlight(pair?: Highlight) {
    setSession(current => current && current === active ? {...current, highlight: pair} : current);
  }
  return {reason, open, pair: active?.highlight?.ids, dialog: active ?
    <Analysis session={active} highlight={highlight} close={() => setSession(undefined)}/> : null};
}

function Analysis({session, highlight, close}: {
  session: Session;
  highlight: (pair?: Highlight) => void;
  close: () => void;
}) {
  const {plan, error} = session;
  const [check, setCheck] = useState<PatternCheck>();
  const [hits, setHits] = useState<Hit[]>([]);
  const stop = useRef<ReturnType<typeof checkPatternPairs>>();
  useLayoutEffect(() => () => stop.current?.(), []);

  function start() {
    if (!plan) return;
    stop.current?.();
    highlight();
    setHits([]);
    stop.current = checkPatternPairs(plan.pairs, plan.world, plan.bodies, new KernelClient(),
      setCheck, ([a, b], volume) => {
        setHits(previous => [...previous, {ids: [a.id, b.id], names: [a.name, b.name], volume}]);
      });
  }
  return <AssemblyInterferenceDialog total={plan?.total ?? 0} skipped={plan?.skipped ?? 0}
    candidates={plan?.pairs.length ?? 0} check={check} hits={hits} error={error}
    selectedIndex={session.highlight?.index ?? null}
    onSelect={index => highlight(index !== null && hits[index] ? {index, ids: hits[index].ids} : undefined)}
    onCheck={start} onStop={() => stop.current?.(true)} onCancel={close}/>;
}
