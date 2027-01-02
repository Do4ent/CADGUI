import {useLayoutEffect, useRef, useState} from 'react';
import {KernelClient} from '../kernel/client';
import type {ExactSelectionRuntime} from '../kernel/selection';
import type {AssemblyWorldPose} from './assemblyMates';
import type {CadDocument} from './documentModel';
import type {AssemblyReport} from './assemblyReportTypes';
import {assemblyReportCsv} from './assemblyReportCsv';

interface Props {
  report: AssemblyReport;
  source: CadDocument;
  runtime: ExactSelectionRuntime;
  world: ReadonlyMap<string, AssemblyWorldPose>;
}

function save(blob: Blob, name: string) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = name;
  try { link.click(); }
  finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}

export function AssemblyReportActions({report, source, runtime, world}: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<KernelClient>();
  useLayoutEffect(() => {
    setBusy(false);
    setError('');
    return () => {
      pending.current?.reset();
      pending.current = undefined;
    };
  }, [report]);
  const name = report.mode === 'interference' ? 'assembly-interference' : 'assembly-clearance';
  async function exportPdf() {
    if (pending.current) return;
    const client = new KernelClient();
    pending.current = client;
    setError('');
    setBusy(true);
    try {
      const [{assemblyReportPdf}, {renderReportPair}] = await Promise.all([
        import('./assemblyReportPdf'), import('./assemblyReportImage'),
      ]);
      async function placed(id: string) {
        const part = source.assemblyInstances?.find(instance => instance.id === id);
        const body = source.exactModel.bodies.find(item => item.id === part?.sourceBodyId);
        const pose = world.get(id);
        if (!body || !pose || body.surface) return;
        const result = runtime.inspection(body)?.result ?? await client.execute({op: 'inspect', brep: body.brep});
        if (typeof result !== 'string') return {pose, mesh: result.mesh};
      }
      if (pending.current !== client) return;
      const pdf = await assemblyReportPdf(report, async ({ids}) => {
        if (pending.current !== client) return;
        try {
          const [a, b] = await Promise.all(ids.map(placed));
          if (a && b && pending.current === client) return renderReportPair(a, b);
        } catch {
          // A missing illustration is identified in the PDF. Keep the measurements.
          return undefined;
        }
      });
      if (pending.current === client) save(pdf, name + '.pdf');
    } catch (reason) {
      if (pending.current === client) setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      client.reset();
      if (pending.current === client) {
        pending.current = undefined;
        setBusy(false);
      }
    }
  }
  return <div role="group" aria-label="Экспорт результатов" style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:6}}>
    <button type="button" onClick={() => save(new Blob([assemblyReportCsv(report)],
      {type: 'text/csv;charset=utf-8'}), name + '.csv')}>Скачать CSV</button>
    <button type="button" disabled={busy} onClick={exportPdf}>Скачать PDF</button>
    {busy && <span role="status">Подготовка PDF…</span>}
    {error && <span className="bc-parameter-error" role="alert">{error}</span>}
  </div>;
}
