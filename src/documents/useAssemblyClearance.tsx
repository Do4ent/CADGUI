import {useLayoutEffect, useMemo, useRef, useState} from 'react';
import {KernelClient} from '../kernel/client';
import type {CadDocument} from './documentModel';
import type {AssemblyWorldPose} from './assemblyMates';
import {assemblySolids} from './assemblyInterference';
import {AssemblyClearanceDialog} from './AssemblyClearanceDialog';
import {checkClearances, type ClearanceResult, type ClearanceProgress, type ClearanceOptions} from './assemblyClearance';

type Session = {source: CadDocument; selected?: ClearanceResult};
type World = ReadonlyMap<string, AssemblyWorldPose>;

export function useAssemblyClearance(doc: CadDocument, inAssembly: boolean, blocked: boolean, world: World) {
  const [session, setSession] = useState<Session>();
  const model = useMemo(() => inAssembly ? assemblySolids(doc) : undefined, [doc, inAssembly]);
  const reason = blocked ? 'Завершите текущую команду сборки' :
    !model || model.solids.length < 2 ? 'Добавьте два вхождения объёмных тел' : undefined;
  const active = !reason && session?.source === doc ? session : undefined;
  useLayoutEffect(() => {
    if (!active) setSession(undefined);
  }, [active]);
  function select(selected?: ClearanceResult) {
    setSession(current => current?.source === doc ? {...current, selected} : current);
  }
  return {
    reason, open: () => {if (!reason) setSession({source: doc});},
    selected: active?.selected,
    dialog: active && model ? <Scan model={model} world={world} select={select}
      onCancel={() => setSession(undefined)}/> : null,
  };
}

function Scan({model, world, select, onCancel}: {
  model: ReturnType<typeof assemblySolids>;
  world: World;
  select: (result?: ClearanceResult) => void;
  onCancel: () => void;
}) {
  const [progress, setProgress] = useState<ClearanceProgress>();
  const [results, setResults] = useState<ClearanceResult[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const stop = useRef<ReturnType<typeof checkClearances>>();
  useLayoutEffect(() => () => stop.current?.(), []);
  function clear() {
    stop.current?.();
    setProgress(undefined);
    setResults([]);
    setSelectedIndex(null);
    select();
  }
  function start(options: ClearanceOptions) {
    clear();
    stop.current = checkClearances(model.solids, world, model.bodies, options, new KernelClient(),
      (next, rows) => {
        setProgress(next);
        if (next.status === 'running') return;
        setResults(rows);
        if (rows.length) {
          setSelectedIndex(0);
          select(rows[0]);
        }
      });
  }
  return <AssemblyClearanceDialog instances={model.solids} skipped={model.active.length - model.solids.length}
    progress={progress} results={results} selectedIndex={selectedIndex}
    onSelect={index => {setSelectedIndex(index); select(index === null ? undefined : results[index]);}}
    onStart={start} onClear={clear} onStop={() => stop.current?.(true)} onCancel={onCancel}/>;
}
