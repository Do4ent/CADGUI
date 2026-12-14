import {TechnicalIcon} from "../components/icons/TechnicalIcon";
import type {DraftFeature, ShellFeature} from "./types";
import {useEffect, useId, useRef, useState} from 'react';
import {Dialog} from '../components/dialog/Dialog';
import {ParameterField} from '../components/dialog/ParameterField';
import type {KernelBodyResult} from '../kernel/types';

interface ModifierOptions<T extends string> {
  initialOption: T;
  preview: (size: number, option: T) => Promise<KernelBodyResult>;
  onConfirm: (result: KernelBodyResult, size: number, option: T) => Promise<void>;
}

type ModifierDialogProps = {
  initialSize?: number;
  targetLabel: string;
  bodyName: string;
  onCancel: () => void;
} & (
  | ({kind: 'shell'} & ModifierOptions<ShellFeature['direction']>)
  | ({kind: 'draft'} & ModifierOptions<DraftFeature['neutralRole']>)
  | {kind: 'fillet' | 'chamfer';
     preview: (size: number) => Promise<KernelBodyResult>;
     onConfirm: (result: KernelBodyResult, size: number) => Promise<void>}
);

const fields = {
  shell: {title: 'Оболочка', label: 'Толщина, мм', icon: 'thickness', defaultSize: 1},
  draft: {title: 'Уклон', label: 'Угол, °', icon: 'angle', defaultSize: 5},
  fillet: {title: 'Скругление ребра', label: 'Радиус, мм', icon: 'length', defaultSize: 0.25},
  chamfer: {title: 'Фаска ребра', label: 'Размер фаски, мм', icon: 'length', defaultSize: 0.25},
} as const;

type Verification =
  | {status: 'idle'}
  | {status: 'pending'}
  | {status: 'verified'; size: number; result: KernelBodyResult}
  | {status: 'error'; message: string};

const measurement = new Intl.NumberFormat('ru-RU', {maximumSignificantDigits: 6});

export function ModifierDialog(props: ModifierDialogProps) {
  return <ModifierForm key={JSON.stringify([props.kind, props.bodyName, props.targetLabel])} {...props}/>;
}

function ModifierForm(props: ModifierDialogProps) {
  const {kind, initialSize, targetLabel, bodyName, onCancel} = props;
  const field = fields[kind];
  const optionId = useId();
  const [second, setSecond] = useState(
    (props.kind === 'shell' && props.initialOption === 'outward') ||
    (props.kind === 'draft' && props.initialOption === 'end-cap'));
  const direction = second ? 'outward' : 'inward';
  const neutralRole = second ? 'end-cap' : 'start-cap';
  const [value, setValue] = useState(String(initialSize ?? field.defaultSize));
  const [verification, setVerification] = useState<Verification>({status: 'idle'});
  const request = useRef(0);
  const size = Number(value.trim().replace(',', '.'));
  const valid = Number.isFinite(size) && (kind === 'draft' ? size !== 0 && Math.abs(size) < 90
    : kind === 'shell' ? size >= 1e-5 && size <= 1e6 : size > 0);
  const pending = verification.status === 'pending';
  const verified = verification.status === 'verified' && valid && verification.size === size ? verification : null;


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
      const result = await (props.kind === 'draft' ? props.preview(size, neutralRole)
        : props.kind === 'shell' ? props.preview(size, direction) : props.preview(size));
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

  return <Dialog open title={field.title}
    onCancel={cancel} confirmDisabled={!verified}
    onConfirm={async () => {
      if (!verified) return;
      try {
        if (props.kind === 'draft') await props.onConfirm(verified.result, verified.size, neutralRole);
        else if (props.kind === 'shell') await props.onConfirm(verified.result, verified.size, direction);
        else await props.onConfirm(verified.result, verified.size);
      } catch (error) {
        setVerification({status: 'error', message: error instanceof Error ? error.message : String(error)});
      }
    }}>
    <div>Тело «{bodyName}» · {targetLabel}</div>
    <div>{initialSize === undefined
      ? 'Операция появится в истории построения. Исходное тело будет скрыто.'
      : 'Изменение обновит существующую операцию и её результат.'}</div>
    {(kind === 'draft' || kind === 'shell') && <div className="bc-parameter">
      <label htmlFor={optionId} title={kind === 'draft' ? 'Сечение на этой грани останется неизменным'
        : 'С какой стороны от исходной поверхности строить стенки'}>
        <span aria-hidden="true"><TechnicalIcon kind="direction" size={18}/></span>
        {kind === 'draft' ? 'Нейтральная грань' : 'Направление'}
      </label>
      <select id={optionId} value={kind === 'draft' ? neutralRole : direction} onChange={event => {
        request.current++;
        setSecond(event.target.selectedIndex === 1);
        setVerification({status: 'idle'});
      }}>
        {kind === 'draft' ? <>
          <option value="start-cap">Начальная грань</option>
          <option value="end-cap">Конечная грань</option>
        </> : <>
          <option value="inward">Внутрь</option>
          <option value="outward">Наружу</option>
        </>}
      </select>
    </div>}
    <ParameterField label={field.label} icon={field.icon} value={value} onChange={changeValue}
      help={kind === 'draft' ? 'Положительный угол сужает тело от нейтральной грани, отрицательный расширяет.' : undefined}
      error={valid ? undefined : kind === 'draft' ? 'Введите ненулевой угол между −90° и 90°.'
        : kind === 'shell' ? 'Допустимая толщина от 0,00001 до 1 000 000 мм.' : 'Введите положительное конечное число.'}/>
    <div><button type="button" disabled={!valid || pending} onClick={verify}>Проверить</button></div>
    {pending && <div role="status">Выполняется проверка…</div>}
    {verified && <div role="status">
      Объём {measurement.format(verified.result.volume)} мм³ · Площадь {measurement.format(verified.result.area)} мм²
    </div>}
    {verification.status === 'error' && <div className="bc-parameter-error" role="alert">{verification.message}</div>}
  </Dialog>;
}
