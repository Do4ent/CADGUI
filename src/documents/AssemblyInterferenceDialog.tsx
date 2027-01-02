import {useRef, useState} from 'react';
import {Dialog} from '../components/dialog/Dialog';
import type {PatternCheck} from './patternInterference';
import './assemblyInterferenceDialog.css';

interface Props {
  exports?: React.ReactNode;
  controls: {
    isolated: boolean;
    showVolume: boolean;
    zoom: boolean;
    loading: boolean;
    error?: string;
    toggle: (key: 'isolated' | 'showVolume' | 'zoom') => void;
  };
  total: number;
  skipped: number;
  candidates: number;
  check?: PatternCheck;
  hits: readonly {names: readonly [string, string]; volume: number}[];
  selectedIndex: number | null;
  error?: string;
  onCheck: () => void;
  onStop: () => void;
  onSelect: (index: number | null) => void;
  onCancel: () => void;
}

const volumeFormat = new Intl.NumberFormat('ru-RU', {maximumSignificantDigits: 6});
const pageSize = 100;

export function AssemblyInterferenceDialog({
  exports, total, skipped, candidates, check, hits, selectedIndex, controls, error, onCheck, onStop, onSelect, onCancel,
}: Props) {
  const [page, setPage] = useState(0);
  const resultsRef = useRef<HTMLDivElement>(null);
  const running = check?.status === 'running';
  const failure = error || check?.error;
  const stopped = check?.status === 'done' && check.checked < check.total;
  const partial = skipped > 0 || stopped || check?.status === 'error' || Boolean(failure);
  const pageCount = Math.ceil(hits.length / pageSize);
  const firstHit = page * pageSize;
  const visibleHits = hits.slice(firstHit, firstHit + pageSize);

  function changePage(nextPage: number) {
    onSelect(null);
    setPage(nextPage);
    const results = resultsRef.current;
    if (results) {
      results.scrollTop = 0;
      if (nextPage === 0 || nextPage === pageCount - 1) results.focus({preventScroll: true});
    }
  }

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
    {exports}
    {hits.length > 0 && <div className="assembly-interference-results">
      <div className="assembly-interference-legend" aria-label="Цвета подсветки">
        <span><i aria-hidden="true" /> Первое вхождение — голубое</span>
        <span><i aria-hidden="true" /> Второе вхождение — оранжевое</span>
      </div>
      {selectedIndex !== null && <div className="assembly-pair-controls" role="group" aria-label="Просмотр выбранной пары">
        <button type="button" aria-pressed={controls.isolated}
          onClick={() => controls.toggle('isolated')}>Изолировать пару</button>
        <button type="button" aria-pressed={controls.zoom}
          onClick={() => controls.toggle('zoom')}>Приблизить к пересечению</button>
        <button type="button" aria-pressed={controls.showVolume}
          onClick={() => controls.toggle('showVolume')}>
          <span aria-hidden="true"/>Показать объём пересечения
        </button>
        {controls.loading && <div role="status">Построение общего объёма…</div>}
        {controls.error && <div className="bc-parameter-error" role="alert">{controls.error}</div>}
      </div>}
      <div ref={resultsRef} className="assembly-interference-scroll" role="region"
        aria-label="Результаты проверки пересечений" tabIndex={0}>
        <table className="assembly-interference-table" aria-label="Пересекающиеся пары">
          <thead><tr>
            <th scope="col">Первое вхождение</th>
            <th scope="col">Второе вхождение</th>
            <th scope="col">Объём</th>
            <th scope="col">Подсветка</th>
          </tr></thead>
          <tbody>{visibleHits.map(({names, volume}, index) => {
            const hitIndex = firstHit + index;
            const selected = selectedIndex === hitIndex;
            return <tr key={hitIndex} onClick={() => onSelect(selected ? null : hitIndex)}>
              <td>{names[0]}</td>
              <td>{names[1]}</td>
              <td>{volumeFormat.format(volume)} мм³</td>
              <td><button type="button" aria-label={`Подсветить пару ${hitIndex + 1}`} aria-pressed={selected}>
                Подсветить
              </button></td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      {pageCount > 1 && <div className="assembly-interference-pagination">
        <button type="button" disabled={page === 0} onClick={() => changePage(page - 1)}>Назад</button>
        <span aria-live="polite">Страница {page + 1} из {pageCount}</span>
        <button type="button" disabled={page >= pageCount - 1} onClick={() => changePage(page + 1)}>Далее</button>
      </div>}
    </div>}
  </Dialog>;
}
