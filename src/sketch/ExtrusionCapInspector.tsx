import {useEffect, useState} from 'react';
import {kernelClient} from '../kernel/client';
import type {ExactModelState} from '../kernel/types';
import {resolveExtrusionCapReference} from './extrusionCapReferences';
import type {SketchModelState} from './types';

type Role = Parameters<typeof resolveExtrusionCapReference>[2]['role'];
type Resolution = Awaited<ReturnType<typeof resolveExtrusionCapReference>>;

interface Props {
  featureId: string;
  state: SketchModelState;
  exact: ExactModelState;
}

const descriptions: Record<Extract<Resolution, {status: 'unresolved'}>['reason'], string> = {
  'invalid-reference': 'Недопустимая ссылка на грань.',
  'missing-extrusion': 'Операция выдавливания удалена.',
  suppressed: 'Операция выдавливания подавлена.',
  'missing-sketch': 'Исходный эскиз отсутствует.',
  'missing-body': 'Результат выдавливания отсутствует.',
  'invalid-source': 'Не удалось подтвердить связь тела с выдавливанием.',
  'inspection-failed': 'Ядро не смогло проверить грани тела.',
  'missing-cap': 'Плоская грань в ожидаемом положении отсутствует.',
  'ambiguous-cap': 'В ожидаемом положении найдено несколько граней.',
};

export function ExtrusionCapInspector({featureId, state, exact}: Props) {
  const [role, setRole] = useState<Role | null>(null);
  const [result, setResult] = useState<{
    state: SketchModelState;
    exact: ExactModelState;
    role: Role;
    resolution: Resolution;
  } | null>(null);

  useEffect(() => {
    if (!role) return;
    let active = true;
    void resolveExtrusionCapReference(state, exact, {featureId, role}, brep =>
      kernelClient.inspectPlanarFaces(brep)
    ).then(resolution => {
      if (active) setResult({state, exact, role, resolution});
    });
    return () => {active = false;};
  }, [featureId, role, state, exact]);

  const resolution = result?.state === state && result.exact === exact && result.role === role
    ? result.resolution
    : null;

  return <section className="feature-suppression-controls" aria-label="Грани выдавливания">
    <button type="button" aria-pressed={role === 'start-cap'} onClick={() => setRole('start-cap')}>
      Начальная грань
    </button>
    <button type="button" aria-pressed={role === 'end-cap'} onClick={() => setRole('end-cap')}>
      Конечная грань
    </button>
    {role && <div role="status">
      <code>{featureId}/{role}</code>
      <p>{!resolution ? 'Проверка грани…'
        : resolution.status === 'resolved' ? `Грань №${resolution.face.faceIndex} в текущем теле.`
        : descriptions[resolution.reason]}</p>
    </div>}
  </section>;
}
