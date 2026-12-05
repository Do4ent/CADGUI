import { useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { useThree } from '@react-three/fiber';
import { boxRect, hitTestViewportBox, type BoxDrag, type BoxSelectionMode } from './viewportBoxHitTest';
import './viewportBoxSelection.css';

type BoxHitTest = (width: number, height: number, drag: BoxDrag) => string[];

export function ViewportBoxHitTest({ hitTest, section, offset }: {
  hitTest: React.MutableRefObject<BoxHitTest | null>;
  section: string;
  offset: number;
}) {
  const { scene, camera } = useThree();
  useLayoutEffect(() => {
    hitTest.current = (width, height, drag) => hitTestViewportBox(scene, camera, width, height, drag, section, offset);
    return () => { hitTest.current = null; };
  }, [hitTest, scene, camera, section, offset]);
  return null;
}

function relativePoint(event: PointerEvent<HTMLDivElement>, rect: DOMRect) {
  return {
    x: Math.max(0, Math.min(rect.width, event.clientX - rect.left)),
    y: Math.max(0, Math.min(rect.height, event.clientY - rect.top)),
  };
}

export function ViewportBoxSelection({ hitTest, onSelect, onClose }: {
  hitTest: RefObject<BoxHitTest | null>;
  onSelect: (ids: string[], mode: BoxSelectionMode) => void;
  onClose: () => void;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ pointerId: number; start: BoxDrag['start']; mode: BoxSelectionMode } | null>(null);
  const [drag, setDrag] = useState<BoxDrag | null>(null);
  useLayoutEffect(() => { surface.current?.focus(); }, []);

  function start(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || gesture.current) return;
    const start = relativePoint(event, event.currentTarget.getBoundingClientRect());
    const mode = event.ctrlKey || event.metaKey ? 'toggle' : event.shiftKey ? 'add' : 'replace';
    gesture.current = { pointerId: event.pointerId, start, mode };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const active = gesture.current;
    if (active?.pointerId !== event.pointerId) return;
    const end = relativePoint(event, event.currentTarget.getBoundingClientRect());
    setDrag({ start: active.start, end });
  }
  function finish(event: PointerEvent<HTMLDivElement>) {
    const active = gesture.current;
    if (active?.pointerId !== event.pointerId) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const end = relativePoint(event, rect);
    cancelDrag();
    if (Math.abs(end.x - active.start.x) < 4 || Math.abs(end.y - active.start.y) < 4) return;
    const ids = hitTest.current?.(rect.width, rect.height, { start: active.start, end });
    if (ids) onSelect(ids, active.mode);
    onClose();
  }
  function cancelDrag() {
    gesture.current = null;
    setDrag(null);
  }

  const rect = drag && boxRect(drag);
  return <div ref={surface} className="viewport-box-selection" tabIndex={0} role="group"
    aria-label="Область рамочного выделения"
    onPointerDown={start} onPointerMove={move} onPointerUp={finish}
    onLostPointerCapture={cancelDrag} onPointerCancel={cancelDrag}
    onKeyDown={event => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onClose();
    }}>
    {rect && <div className={'viewport-box-selection-rect' + (drag.end.x < drag.start.x ? ' crossing' : '')}
      style={{ left: rect.left, top: rect.top, width: rect.right - rect.left, height: rect.bottom - rect.top }} />}
  </div>;
}
