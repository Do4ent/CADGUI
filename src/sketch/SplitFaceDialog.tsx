import {useId, useState} from 'react';
import {Dialog} from '../components/dialog/Dialog';
import {TechnicalIcon} from '../components/icons/TechnicalIcon';
import type {PlanarFaceDescriptor, Vec3} from '../kernel/types';
import './split-face-dialog.css';

interface SplitFaceDialogProps {
  occurrence: string;
  partner: string;
  body: string;
  originalIndex: number;
  faces: readonly PlanarFaceDescriptor[];
  onChoose: (index: number) => void;
  onCancel: () => void;
}

const axes = ['X', 'Y', 'Z'];
const coordinate = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 6,
  useGrouping: false,
});

function formatVector(vector: Vec3) {
  return vector.map((value, index) => `${axes[index]} ${coordinate.format(Math.abs(value) < 0.0000005 ? 0 : value)}`).join(' · ');
}

export function SplitFaceDialog({occurrence, partner, body, originalIndex, faces, onChoose, onCancel}: SplitFaceDialogProps) {
  const id = useId();
  const [choice, setChoice] = useState('');
  const selected = faces.find(face => String(face.faceIndex) === choice);

  return <Dialog open title="Выбор опорной грани" onCancel={onCancel}
    confirmDisabled={!selected} onConfirm={() => { if (selected) onChoose(selected.faceIndex); }}>
    <div className="split-face-dialog">
      <p>Сопряжение с «{partner}». Вхождение «{occurrence}», тело «{body}», исходная грань №{originalIndex + 1}.</p>
      <p id={`${id}-help`}>Грань разделилась. Выберите новую опору по координатам центра.</p>
      <label htmlFor={id}>
        <span aria-hidden="true"><TechnicalIcon kind="profile" size={18}/></span>
        Новая опорная грань
      </label>
      <select id={id} value={selected ? choice : ''} onChange={event => setChoice(event.target.value)}
        aria-describedby={`${id}-help`} disabled={!faces.length}>
        <option value="">{faces.length ? 'Выберите грань' : 'Нет доступных граней'}</option>
        {faces.map(face => <option key={face.faceIndex} value={face.faceIndex}>
          Грань №{face.faceIndex + 1} · {formatVector(face.origin)} мм
        </option>)}
      </select>
      <p className="split-face-normal" aria-live="polite">
        <span aria-hidden="true"><TechnicalIcon kind="direction" size={18}/></span>
        Нормаль {selected ? formatVector(selected.normal) : '—'}
      </p>
    </div>
  </Dialog>;
}
