import {useEffect, useRef, useState} from 'react';
import {Dialog} from '../components/dialog/Dialog';
import {ParameterField} from '../components/dialog/ParameterField';
import type {KernelBodyResult} from '../kernel/types';

interface EdgeModifierDialogProps {
  kind: 'fillet' | 'chamfer';
  initialSize?: number;
  edgeLabel: string;
  bodyName: string;
  preview: (size: number) => Promise<KernelBodyResult>;
  onConfirm: (result: KernelBodyResult, size: number) => Promise<void>;
  onCancel: () => void;
}

type Verification =
  | {status: 'idle'}
  | {status: 'pending'}
  | {status: 'verified'; size: number; result: KernelBodyResult}
  | {status: 'error'; message: string};

const measurement = new Intl.NumberFormat('ru-RU', {maximumSignificantDigits: 6});

export function EdgeModifierDialog(props: EdgeModifierDialogProps) {
  return <EdgeModifierForm key={JSON.stringify([props.kind, props.bodyName, props.edgeLabel])} {...props}/>;
}

function EdgeModifierForm({kind, initialSize, edgeLabel, bodyName, preview, onConfirm, onCancel}: EdgeModifierDialogProps) {
  const [value, setValue] = useState(String(initialSize ?? 0.25));
  const [verification, setVerification] = useState<Verification>({status: 'idle'});
  const request = useRef(0);
  const size = Number(value.trim().replace(',', '.'));
  const valid = Number.isFinite(size) && size > 0;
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
      const result = await preview(size);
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

  return <Dialog open title={fillet ? 'Скругление ребра' : 'Фаска ребра'}
    onCancel={cancel} confirmDisabled={!verified}
    onConfirm={async () => {
      if (!verified) return;
      try {
        await onConfirm(verified.result, verified.size);
      } catch (error) {
        setVerification({status: 'error', message: error instanceof Error ? error.message : String(error)});
      }
    }}>
    <div>Тело «{bodyName}» · {edgeLabel}</div>
    <div>{initialSize === undefined
      ? 'Операция появится в истории построения. Исходное тело будет скрыто.'
      : 'Изменение обновит существующую операцию и её результат.'}</div>
    <ParameterField label={fillet ? 'Радиус, мм' : 'Размер фаски, мм'} icon="length"
      value={value} onChange={changeValue} error={valid ? undefined : 'Введите положительное конечное число.'}/>
    <div><button type="button" disabled={!valid || pending} onClick={verify}>Проверить</button></div>
    {pending && <div role="status">Выполняется проверка…</div>}
    {verified && <div role="status">
      Объём {measurement.format(verified.result.volume)} мм³ · Площадь {measurement.format(verified.result.area)} мм²
    </div>}
    {verification.status === 'error' && <div className="bc-parameter-error" role="alert">{verification.message}</div>}
  </Dialog>;
}
