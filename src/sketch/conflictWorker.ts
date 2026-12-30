import {isolateConflict} from './coupledDiagnostics';
import {solveSketch} from './model';
import type {Sketch} from './types';

self.onmessage = ({data}: MessageEvent<Sketch>) => {
  self.postMessage(isolateConflict(data, solveSketch));
};
