import {TechnicalIcon} from "../components/icons/TechnicalIcon";
import type {ShellFeature} from "./types";
import {useEffect, useId, useRef, useState} from 'react';
import {Dialog} from '../components/dialog/Dialog';
import {ParameterField} from '../components/dialog/ParameterField';
import type {KernelBodyResult} from '../kernel/types';

interface ModifierDialogProps {
  kind: 'fillet' | 'chamfer' | 'shell';
  initialDirection?: ShellFeature['direction'];
  initialSize?: number;
  targetLabel: string;
  bodyName: string;
  preview: (size: number, direction: ShellFeature['direction']) => Promise<KernelBodyResult>;
  onConfirm: (result: KernelBodyResult, size: number, direction: ShellFeature['direction']) => Promise<void>;
  onCancel: () => void;
}

type Verification =
  | {status: 'idle'}
  | {status: 'pending'}
  | {status: 'verified'; size: number; result: KernelBodyResult}
  | {status: 'error'; message: string};

const measurement = new Intl.NumberFormat('ru-RU', {maximumSignificantDigits: 6});

export function ModifierDialog(props: ModifierDialogProps) {
  return <ModifierForm key={JSON.stringify([props.kind, props.bodyName, props.targetLabel])} {...props}/>;
}

function ModifierForm({kind, initialDirection = 'inward', initialSize, targetLabel, bodyName, preview, onConfirm, onCancel}: ModifierDialogProps) {
  const shell = kind === 'shell';
  const directionId = useId();
  const [direction, setDirection] = useState(initialDirection);
  const [value, setValue] = useState(String(initialSize ?? (shell ? 1 : 0.25)));
  const [verification, setVerification] = useState<Verification>({status: 'idle'});
  const request = useRef(0);
  const size = Number(value.trim().replace(',', '.'));
  const valid = Number.isFinite(size) && (shell ? size >= 1e-5 && size <= 1e6 : size > 0);
  const pending = verification.status === 'pending';
  const verified = verification.status === 'verified' && valid && verification.size === size ? verification : null;
  const fillet = kind === 'fillet';

  useEffect(() => () => { request.current++; }, []);

  function changeValue(next: string) {
    request.current++;
    setValue(next);
    setVerification({status: 'idle'});
  }

  async function verify() {
    if (!valid || pending) return;
    const current = ++request.current;
    setVerification({status: 'pending'});
    try {
      const result = await preview(size, direction);
      if (request.current === current) setVerification({status: 'verified', size, result});
    } catch (error) {
      if (request.current === current) {
        setVerification({
          status: 'error',
          message: error instanceof Error && error.message ? error.message : 'Не удалось проверить операцию.',
        });
      }
    }
  }

  function cancel() {
    request.current++;
    setVerification({status: 'idle'});
    onCancel();
  }

  return <Dialog open title={shell ? 'Оболочка' : fillet ? 'Скругление ребра' : 'Фаска ребра'}
    onCancel={cancel} confirmDisabled={!verified}
    onConfirm={async () => {
      if (!verified) return;
      try {
        await onConfirm(verified.result, verified.size, direction);
      } catch (error) {
        setVerification({status: 'error', message: error instanceof Error ? error.message : String(error)});
      }
    }}>
    <div>Тело «{bodyName}» · {targetLabel}</div>
    <div>{initialSize === undefined
      ? 'Операция появится в истории построения. Исходное тело будет скрыто.'
      : 'Изменение обновит существующую операцию и её результат.'}</div>
    {shell && <div className="bc-parameter">
      <label htmlFor={directionId} title="С какой стороны от исходной поверхности строить стенки">
        <span aria-hidden="true"><TechnicalIcon kind="direction" size={18}/></span>Направление
      </label>
      <select id={directionId} value={direction} onChange={event => {
        request.current++;
        setDirection(event.target.value === 'outward' ? 'outward' : 'inward');
        setVerification({status: 'idle'});
      }}>
        <option value="inward">Внутрь</option>
        <option value="outward">Наружу</option>
      </select>
    </div>}
    <ParameterField label={shell ? 'Толщина, мм' : fillet ? 'Радиус, мм' : 'Размер фаски, мм'} icon={shell ? 'thickness' : 'length'}
      value={value} onChange={changeValue} error={valid ? undefined : shell ? 'Допустимая толщина от 0,00001 до 1 000 000 мм.' : 'Введите положительное конечное число.'}/>
    <div><button type="button" disabled={!valid || pending} onClick={verify}>Проверить</button></div>
    {pending && <div role="status">Выполняется проверка…</div>}
    {verified && <div role="status">
      Объём {measurement.format(verified.result.volume)} мм³ · Площадь {measurement.format(verified.result.area)} мм²
    </div>}
    {verification.status === 'error' && <div className="bc-parameter-error" role="alert">{verification.message}</div>}
  </Dialog>;
}
