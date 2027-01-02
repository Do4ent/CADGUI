import {useRef, useState} from 'react';
import {Dialog} from '../components/dialog/Dialog';
import {ParameterField} from '../components/dialog/ParameterField';
import {ParameterSelect} from '../components/dialog/ParameterSelect';
import {validateNumber} from '../components/dialog/validation';
import type {AssemblyInstance} from './assemblyInstances';
import './assemblyClearanceDialog.css';

type Mode = 'pair' | 'all' | 'limit';

interface Props {
  exports?: React.ReactNode;
  instances: readonly AssemblyInstance[];
  skipped: number;
  progress?: {checked: number; total: number; status: 'running' | 'done' | 'stopped' | 'error'; error?: string};
  results: readonly {names: readonly [string, string]; distance: number}[];
  selectedIndex: number | null;
  onSelect: (index: number | null) => void;
  onStart: (options: {mode: Mode; a: string; b: string; limit: number}) => void;
  onClear: () => void;
  onStop: () => void;
  onCancel: () => void;
}

const pageSize = 50;
const distanceFormat = new Intl.NumberFormat('ru-RU', {maximumSignificantDigits: 12});

export function AssemblyClearanceDialog({
  exports, instances, skipped, progress, results, selectedIndex, onSelect, onStart, onClear, onStop, onCancel,
}: Props) {
  const [mode, setMode] = useState<Mode>('pair');
  const [first, setFirst] = useState(instances[0]?.id ?? '');
  const [second, setSecond] = useState(instances[1]?.id ?? '');
  const [threshold, setThreshold] = useState('1');
  const [page, setPage] = useState(0);
  const resultsRef = useRef<HTMLDivElement>(null);

  const running = progress?.status === 'running';
  const excluded = mode !== 'pair' && skipped > 0;
  const partial = excluded || progress?.status === 'stopped' || progress?.status === 'error';
  const a = instances.some(instance => instance.id === first) ? first : '';
  const b = instances.some(instance => instance.id === second) ? second : '';
  const normalized = threshold.replace(',', '.');
  const thresholdError = mode === 'limit' ? validateNumber(normalized, {min: 0, exclusiveMin: true}) : undefined;
  const canStart = instances.length >= 2 && !thresholdError && (mode !== 'pair' || Boolean(a && b && a !== b));
  const pageCount = Math.ceil(results.length / pageSize);
  const currentPage = Math.min(page, Math.max(0, pageCount - 1));
  const firstResult = currentPage * pageSize;
  const resultRows = results.slice(firstResult, firstResult + pageSize);
  const optionLabels = instances.map(({id, name}) => (
    <option key={id} value={id}>
      {instances.some(instance => instance.name === name && instance.id !== id) ? `${name} (${id})` : name}
    </option>
  ));

  function clearResults() {
    setPage(0);
    onClear();
  }

  function changePage(nextPage: number) {
    onSelect(null);
    setPage(nextPage);
    const region = resultsRef.current;
    if (region) {
      region.scrollTop = 0;
      if (nextPage === 0 || nextPage === pageCount - 1) region.focus({preventScroll: true});
    }
  }

  function confirm() {
    if (running) {
      onStop();
      return;
    }
    setPage(0);
    onStart({mode, a, b, limit: mode === 'limit' ? Number(normalized) : 0});
  }

  return <Dialog open title="Проверка зазоров" onConfirm={confirm}
    confirmLabel={running ? 'Остановить' : 'Проверить'} confirmDisabled={!running && !canStart}
    onCancel={onCancel} cancelLabel="Закрыть">
    <fieldset className="assembly-clearance-settings" disabled={running} aria-label="Параметры проверки зазоров">
      <ParameterSelect label="Режим проверки" icon="preview" value={mode} onChange={event => {
        setMode(event.target.value as Mode);
        clearResults();
      }}>
        <option value="pair">Выбранная пара</option>
        <option value="all">Все зазоры</option>
        <option value="limit">Зазоры ниже минимума</option>
      </ParameterSelect>
      {mode === 'pair' && <>
        <ParameterSelect label="Первое вхождение" icon="profile" value={a} onChange={event => {
          setFirst(event.target.value);
          clearResults();
        }}>
          <option value="">Выберите вхождение</option>
          {optionLabels}
        </ParameterSelect>
        <ParameterSelect label="Второе вхождение" icon="profile" value={b}
          error={a && a === b ? 'Выберите два разных вхождения.' : undefined} onChange={event => {
            setSecond(event.target.value);
            clearResults();
          }}>
          <option value="">Выберите вхождение</option>
          {optionLabels}
        </ParameterSelect>
      </>}
      {mode === 'limit' && <ParameterField label="Минимальный зазор" icon="length" unit="мм" value={threshold}
        error={thresholdError} onChange={value => {
          setThreshold(value);
          clearResults();
        }}/>}
    </fieldset>
    <div role="status" aria-atomic="true">
      {instances.length < 2 && <div>Для проверки нужны два доступных вхождения.</div>}
      {excluded && <div>Пропущено вхождений: {skipped}.</div>}
      {!progress && instances.length >= 2 && <div>Проверка ещё не выполнена.</div>}
      {progress && <div>Проверено пар: {progress.checked} из {progress.total}.</div>}
      {mode === 'all' && results.length > 0 &&
        <div>Наименьший зазор среди проверенных пар: <strong>{distanceFormat.format(results[0].distance)} мм</strong></div>}
      {mode === 'limit' && results.length > 0 && <div>Пар ниже минимума: <strong>{results.length}</strong></div>}
      {progress?.status === 'stopped' && <div>Проверка остановлена.</div>}
      {partial && <div>Проверка частичная.</div>}
      {progress?.status === 'done' && mode === 'limit' && results.length === 0 &&
        <div>Зазоров ниже минимума среди проверенных пар нет.</div>}
    </div>
    {progress?.status === 'error' && <div className="bc-parameter-error" role="alert">
      {progress.error || 'Не удалось завершить проверку зазоров.'}
    </div>}
    {exports}
    {results.length > 0 && <div className="assembly-clearance-results">
      <p className="assembly-clearance-note">
        Значение зазора вычислено точным ядром. Концы размерной линии определены приближённо по сетке отображения.
        Нулевой зазор возможен при касании или пересечении тел.
      </p>
      <div ref={resultsRef} className="assembly-clearance-scroll" role="region"
        aria-label="Результаты проверки зазоров" tabIndex={0}>
        <table className="assembly-clearance-table" aria-label="Зазоры между вхождениями">
          <thead><tr>
            <th scope="col">Первое вхождение</th>
            <th scope="col">Второе вхождение</th>
            <th scope="col">Зазор</th>
            <th scope="col">Подсветка</th>
          </tr></thead>
          <tbody>{resultRows.map(({names, distance}, index) => {
            const resultIndex = firstResult + index;
            const selected = selectedIndex === resultIndex;
            return <tr key={resultIndex}>
              <td>{names[0]}</td>
              <td>{names[1]}</td>
              <td className={mode === 'limit' ? 'assembly-clearance-violation' : undefined}>
                {distanceFormat.format(distance)} мм
                {mode === 'limit' && <small>Ниже минимума</small>}
              </td>
              <td><button type="button" aria-label={`Подсветить пару ${resultIndex + 1}`} aria-pressed={selected}
                onClick={() => onSelect(selected ? null : resultIndex)}>Подсветить</button></td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      {pageCount > 1 && <div className="assembly-clearance-pagination">
        <button type="button" disabled={currentPage === 0} onClick={() => changePage(currentPage - 1)}>Назад</button>
        <span aria-live="polite">Страница {currentPage + 1} из {pageCount}</span>
        <button type="button" disabled={currentPage === pageCount - 1} onClick={() => changePage(currentPage + 1)}>Далее</button>
      </div>}
    </div>}
  </Dialog>;
}
