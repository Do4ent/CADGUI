import type {AssemblyReport} from './assemblyReportTypes';
import type {ClearanceOptions, ClearanceProgress, ClearanceResult} from './assemblyClearance';
import type {PatternCheck, PatternPair} from './patternInterference';

export function interferenceReport(documentName: string, total: number, skipped: number,
  check: PatternCheck, hits: readonly {pair: PatternPair; volume: number}[]): AssemblyReport {
  const stopped = check.status === 'done' && check.checked < check.total;
  const screened = total - skipped - check.total;
  return {
    documentName, mode: 'interference', total, checked: screened + check.checked,
    partial: skipped > 0 || check.status !== 'done' || stopped,
    note: [
      `Исключено по габаритам: ${screened}. Проверено ядром: ${check.checked} из ${check.total}.`,
      skipped ? `Пропущено пар: ${skipped}.` : '',
      stopped ? 'Проверка остановлена.' : '', check.error,
    ].filter(Boolean).join(' '),
    rows: hits.map(({pair: [a, b], volume}) => ({
      ids: [a.id, b.id], names: [a.name, b.name], value: volume, violation: true,
    })),
  };
}

export function clearanceReport(documentName: string, skipped: number, options: ClearanceOptions,
  progress: ClearanceProgress, results: readonly ClearanceResult[]): AssemblyReport {
  const excluded = options.mode === 'pair' ? 0 : skipped;
  return {
    documentName, mode: options.mode, limit: options.mode === 'limit' ? options.limit : undefined,
    checked: progress.checked, total: progress.total,
    partial: excluded > 0 || progress.status !== 'done',
    note: [
      excluded ? `Пропущено вхождений: ${excluded}.` : '',
      progress.status === 'stopped' ? 'Проверка остановлена.' : '', progress.error,
      options.mode === 'limit' ? 'В таблице только зазоры строго ниже минимума.' : 'Допустимый минимум не задан.',
      'Нулевой зазор возможен при касании или пересечении.',
    ].filter(Boolean).join(' '),
    rows: results.map(({ids, names, distance, violation}) => ({ids, names, value: distance, violation})),
  };
}
