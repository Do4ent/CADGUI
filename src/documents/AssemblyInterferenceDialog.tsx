import {useState} from 'react';
import {Dialog} from '../components/dialog/Dialog';
import type {PatternCheck} from './patternInterference';
import './assemblyInterferenceDialog.css';

interface Props {
  total: number;
  skipped: number;
  candidates: number;
  check?: PatternCheck;
  hits: readonly {names: readonly [string, string]; volume: number}[];
  error?: string;
  onCheck: () => void;
  onStop: () => void;
  onCancel: () => void;
}

const volumeFormat = new Intl.NumberFormat('ru-RU', {maximumSignificantDigits: 6});
const pageSize = 100;

export function AssemblyInterferenceDialog({
  total, skipped, candidates, check, hits, error, onCheck, onStop, onCancel,
}: Props) {
  const [page, setPage] = useState(0);
  const running = check?.status === 'running';
  const failure = error || check?.error;
  const stopped = check?.status === 'done' && check.checked < check.total;
  const partial = skipped > 0 || stopped || check?.status === 'error' || Boolean(failure);
  const pageCount = Math.ceil(hits.length / pageSize);
  const firstHit = page * pageSize;
  const visibleHits = hits.slice(firstHit, firstHit + pageSize);

  return <Dialog open title="Проверка пересечений"
    onConfirm={running ? onStop : () => {
      setPage(0);
      onCheck();
    }} confirmLabel={running ? 'Остановить' : 'Проверить'} confirmDisabled={!running && Boolean(error)}
    onCancel={onCancel} cancelLabel="Закрыть">
    <div>
      <div>Всего пар, включая пары со скрытыми вхождениями: {total}.</div>
      <div>Пропущено пар без двух доступных объёмных тел и их положений: {skipped}.</div>
      <div>Пар для точной проверки: {candidates}.</div>
    </div>
    <div role="status" aria-atomic="true">
      {check ? <>
        <div>Проверено пар: {check.checked} из {check.total}.</div>
        {stopped && <div>Проверка остановлена.</div>}
        {!running && <div>Пересечений: {check.hits}</div>}
      </> : !failure && <div>Проверка ещё не выполнена.</div>}
      {partial && (!running && (check || failure)) && <div>Проверка частичная.</div>}
    </div>
    {failure && <div className="bc-parameter-error" role="alert">{failure}</div>}
    {hits.length > 0 && <div>
      <div className="assembly-interference-scroll" role="region"
        aria-label="Результаты проверки пересечений" tabIndex={0}>
        <table className="assembly-interference-table" aria-label="Пересекающиеся пары">
          <thead><tr>
            <th scope="col">Первое вхождение</th>
            <th scope="col">Второе вхождение</th>
            <th scope="col">Объём</th>
          </tr></thead>
          <tbody>{visibleHits.map(({names, volume}, index) => <tr key={firstHit + index}>
            <td>{names[0]}</td>
            <td>{names[1]}</td>
            <td>{volumeFormat.format(volume)} мм³</td>
          </tr>)}</tbody>
        </table>
      </div>
      {pageCount > 1 && <div className="assembly-interference-pagination">
        <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>Назад</button>
        <span aria-live="polite">Страница {page + 1} из {pageCount}</span>
        <button type="button" disabled={page >= pageCount - 1} onClick={() => setPage(page + 1)}>Далее</button>
      </div>}
    </div>}
  </Dialog>;
}
