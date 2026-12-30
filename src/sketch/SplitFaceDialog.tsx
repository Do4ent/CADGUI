import {useId, useState} from 'react';
import {Dialog} from '../components/dialog/Dialog';
import {TechnicalIcon} from '../components/icons/TechnicalIcon';
import type {CylinderFaceDescriptor, PlanarFaceDescriptor, Vec3} from '../kernel/types';
import './split-face-dialog.css';

interface SplitFaceDialogProps {
  occurrence: string;
  partner: string;
  body: string;
  originalIndex: number;
  faces: readonly PlanarFaceDescriptor[];
  cylinders?: readonly CylinderFaceDescriptor[];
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

export function SplitFaceDialog({occurrence, partner, body, originalIndex, faces, cylinders, onChoose, onCancel}: SplitFaceDialogProps) {
  const id = useId();
  const [choice, setChoice] = useState('');
  const candidates = cylinders ?? faces;
  const selected = candidates.find(face => String(face.faceIndex) === choice);

  return <Dialog open title={cylinders ? 'Заменить потерянную грань' : 'Выбор опорной грани'} onCancel={onCancel}
    confirmDisabled={!selected} onConfirm={() => { if (selected) onChoose(selected.faceIndex); }}>
    <div className="split-face-dialog">
      <p>Сопряжение с «{partner}». Вхождение «{occurrence}», тело «{body}», исходная грань №{originalIndex + 1}.</p>
      <p id={`${id}-help`}>{cylinders
        ? 'Выберите новую цилиндрическую грань по номеру, радиусу, координатам центра и направлению оси.'
        : 'Грань разделилась. Выберите новую опору по координатам центра.'}</p>
      <label htmlFor={id}>
        <span aria-hidden="true"><TechnicalIcon kind="profile" size={18}/></span>
        Новая опорная грань
      </label>
      <select id={id} value={selected ? choice : ''} onChange={event => setChoice(event.target.value)}
        aria-describedby={`${id}-help`} disabled={!candidates.length}>
        <option value="">{candidates.length ? 'Выберите грань' : 'Нет доступных граней'}</option>
        {candidates.map(face => <option key={face.faceIndex} value={face.faceIndex}>
          Грань №{face.faceIndex + 1} · {'radius' in face
            ? `Радиус ${coordinate.format(face.radius)} мм · Центр ${formatVector(face.origin)} мм · Направление ${formatVector(face.direction)}`
            : `${formatVector(face.origin)} мм`}
        </option>)}
      </select>
      <div aria-live="polite">
        {selected && 'radius' in selected && <p>
          Радиус {coordinate.format(selected.radius)} мм · Центр {formatVector(selected.origin)} мм
        </p>}
        <p className="split-face-normal">
          <span aria-hidden="true"><TechnicalIcon kind="direction" size={18}/></span>
          {cylinders ? 'Направление оси' : 'Нормаль'} {selected ? formatVector('direction' in selected ? selected.direction : selected.normal) : '—'}
        </p>
      </div>
    </div>
  </Dialog>;
}
