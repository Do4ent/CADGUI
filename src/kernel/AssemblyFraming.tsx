import {createContext, useCallback, useContext, useLayoutEffect, useRef, type ReactNode} from 'react';
import {useBounds} from '@react-three/drei';
import {useFrame, useThree} from '@react-three/fiber';
import {OrthographicCamera, PerspectiveCamera} from 'three';
import type {OrbitControls} from 'three-stdlib';
import {frameAssembly, visibleModelBounds} from './cameraFit';

const FitContext = createContext<(() => void) | null>(null);

export function useModelFit() {
  const request = useContext(FitContext);
  const bounds = useBounds();
  return useCallback(() => {
    if (request) request();
    else bounds.refresh().clip().fit();
  }, [bounds, request]);
}

/** Batch mesh publications for one viewport. OrbitControls updates at -1,
 * and the temporary interference camera has final priority at -0.5. */
export function AssemblyFraming({count, suspended, children}: {
  count: number;
  suspended: boolean;
  children: ReactNode;
}) {
  const pending = useRef(false);
  const bounds = useBounds();
  const size = useThree(state => state.size);
  const invalidate = useThree(state => state.invalidate);
  const request = useCallback(() => {
    pending.current = true;
    invalidate();
  }, [invalidate]);

  useLayoutEffect(() => {
    if (count) request();
  }, [count, size.width, size.height, request]);

  useFrame(({camera, controls, scene}) => {
    if (!pending.current) return;
    pending.current = false;
    if (!count || suspended || !(camera instanceof OrthographicCamera || camera instanceof PerspectiveCamera)) return;
    const box = visibleModelBounds(scene);
    if (box.isEmpty()) return;
    // Cancel a pending Drei fit from the previous scene before placing the camera.
    bounds.refresh(box);
    const target = frameAssembly(camera, box);
    const orbit = controls as OrbitControls | null;
    if (orbit) {
      orbit.maxDistance = Infinity;
      orbit.target.copy(target);
      orbit.update();
    }
  }, -0.75);

  return <FitContext.Provider value={count ? request : null}>{children}</FitContext.Provider>;
}
