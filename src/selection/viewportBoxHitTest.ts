import { Box3, Vector3, type Camera, type Scene } from 'three';

export type BoxPoint = { x: number; y: number };
export type BoxDrag = { start: BoxPoint; end: BoxPoint };
export type BoxSelectionMode = 'replace' | 'add' | 'toggle';

export function boxRect({ start, end }: BoxDrag) {
  return {
    left: Math.min(start.x, end.x),
    right: Math.max(start.x, end.x),
    top: Math.min(start.y, end.y),
    bottom: Math.max(start.y, end.y),
  };
}

export function hitTestViewportBox(
  scene: Scene, camera: Camera, width: number, height: number, drag: BoxDrag,
  section: string, offset: number,
): string[] {
  const box = boxRect(drag);
  const windowSelection = drag.end.x >= drag.start.x;
  const sectionAxis = section === 'XY' ? 'z' : section === 'XZ' ? 'y' : section === 'YZ' ? 'x' : null;
  const bounds = new Box3();
  const point = new Vector3();
  const hits: string[] = [];
  scene.updateMatrixWorld(true);
  camera.updateMatrixWorld();
  scene.traverseVisible(object => {
    const id = object.userData.viewportSelectionId;
    if (typeof id !== 'string') return;
    bounds.setFromObject(object);
    if (bounds.isEmpty()) return;
    if (sectionAxis) {
      bounds.max[sectionAxis] = Math.min(bounds.max[sectionAxis], offset);
      if (bounds.isEmpty()) return;
    }

    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const x of [bounds.min.x, bounds.max.x]) {
      for (const y of [bounds.min.y, bounds.max.y]) {
        for (const z of [bounds.min.z, bounds.max.z]) {
          point.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
          // Skip bounds behind the camera rather than projecting mirrored coordinates.
          if (point.z >= 0) continue;
          point.applyMatrix4(camera.projectionMatrix);
          const screenX = (point.x + 1) * width / 2;
          const screenY = (1 - point.y) * height / 2;
          left = Math.min(left, screenX);
          right = Math.max(right, screenX);
          top = Math.min(top, screenY);
          bottom = Math.max(bottom, screenY);
        }
      }
    }
    if (left > right) return;
    const hit = windowSelection
      ? box.left <= left && right <= box.right && box.top <= top && bottom <= box.bottom
      : box.left <= right && left <= box.right && box.top <= bottom && top <= box.bottom;
    if (hit) hits.push(id);
  });
  return hits;
}
