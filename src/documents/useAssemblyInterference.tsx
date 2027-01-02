import {AssemblyReportActions} from './AssemblyReportActions';
import {interferenceReport} from './assemblyReport';
import {useLayoutEffect, useMemo, useRef, useState} from 'react';
import {KernelClient} from '../kernel/client';
import type {ExactSelectionRuntime} from '../kernel/selection';
import type {KernelBodyResult} from '../kernel/types';
import {activeInterferenceInstances, planAssemblyInterference} from './assemblyInterference';
import {AssemblyInterferenceDialog} from './AssemblyInterferenceDialog';
import type {CadDocument} from './documentModel';
import {checkPatternPairs, interferenceOperand, type PatternCheck, type PatternPair} from './patternInterference';

type Plan = ReturnType<typeof planAssemblyInterference>;
type PairIds = readonly [string, string];
type Highlight = {index: number; ids: PairIds; pair: PatternPair};
type Session = {source: CadDocument; plan?: Plan; error?: string; highlight?: Highlight};
type Hit = NonNullable<PatternCheck['example']> & {pair: PatternPair};

type Detail = {
  owner?: PatternPair;
  isolated?: boolean;
  showVolume?: boolean;
  zoom?: boolean;
  shape?: KernelBodyResult;
  error?: string;
};

function usePairDetail(session?: Session) {
  const [detail, setDetail] = useState<Detail>({});
  const pair = session?.highlight?.pair;
  const plan = session?.plan;
  // Never reuse a previous pair's shape, even when both hits share a source body.
  if (detail.owner !== pair) setDetail({owner: pair});
  const loading = !!(detail.showVolume || detail.zoom) && !detail.shape;
  useLayoutEffect(() => {
    if (!loading || !pair || !plan) return;
    const client = new KernelClient();
    let current = true;
    const build = async () => {
      const [a, b] = pair.map(item => interferenceOperand(item, plan.world, plan.bodies));
      if (!a || !b) throw Error('Нет данных для построения пересечения.');
      return client.interferencePreview(a, b);
    };
    void build().then(shape => {
      if (current) setDetail(previous => ({...previous, shape}));
    }, error => {
      if (current) setDetail(previous => ({owner: pair, isolated: previous.isolated,
        error: error instanceof Error ? error.message : String(error)}));
    });
    return () => {current = false; client.reset();};
  }, [pair, plan, loading]);

  function toggle(key: 'isolated' | 'showVolume' | 'zoom') {
    setDetail(previous => ({...previous, [key]: !previous[key], error: undefined}));
  }
  return {
    controls: {isolated: !!detail.isolated, showVolume: !!detail.showVolume,
      zoom: !!detail.zoom, loading, error: detail.error, toggle},
    view: {
      interferenceIsolated: !!detail.isolated,
      interferencePreview: detail.showVolume ? detail.shape : undefined,
      interferenceZoom: detail.zoom ? detail.shape : undefined,
    },
  };
}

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
  const detail = usePairDetail(active);
  return {reason, open, view: {...detail.view, interferencePair: active?.highlight?.ids}, dialog: active ?
    <Analysis runtime={runtime} controls={detail.controls} session={active} highlight={highlight} close={() => setSession(undefined)}/> : null};
}

function Analysis({session, highlight, close, controls, runtime}: {
  runtime: ExactSelectionRuntime;
  controls: ReturnType<typeof usePairDetail>['controls'];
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
      setCheck, (pair, volume) => {
        const [a, b] = pair;
        setHits(previous => [...previous, {pair, names: [a.name, b.name], volume}]);
      });
  }
  const report = useMemo(() => plan && check && check.status !== 'running'
    ? interferenceReport(session.source.name, plan.total, plan.skipped, check, hits) : undefined,
    [session.source.name, plan, check, hits]);
  return <AssemblyInterferenceDialog
    exports={report && plan && <AssemblyReportActions report={report} source={session.source}
      runtime={runtime} world={plan.world}/>}
    total={plan?.total ?? 0} skipped={plan?.skipped ?? 0}
    candidates={plan?.pairs.length ?? 0} check={check} hits={hits} error={error}
    controls={controls} selectedIndex={session.highlight?.index ?? null}
    onSelect={index => {
      if (index === null || !hits[index]) return highlight();
      const {pair} = hits[index];
      highlight({index, pair, ids: [pair[0].id, pair[1].id]});
    }}
    onCheck={start} onStop={() => stop.current?.(true)} onCancel={close}/>;
}
