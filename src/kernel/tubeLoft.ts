import type {OcctKernel, ShapeHandle} from 'occt-wasm';
import type {TubeReducer} from './tubeParameters';

// The backend owns an OCCT checkpoint for the duration of the request.
function skin(k: OcctKernel, p: TubeReducer, inset: number, solid: boolean) {
  function section(z: number, diameter: number) {
    const edge = k.makeCircleEdge({x: 0, y: 0, z}, {x: 0, y: 0, z: 1}, diameter / 2 - inset);
    try {
      return k.makeWire([edge]);
    } finally {
      k.release(edge);
    }
  }
  const first = section(0, p.diameter);
  const last = section(p.length, p.endDiameter);
  try {
    return k.loft([first, last], solid, true);
  } finally {
    k.release(last);
    k.release(first);
  }
}

/** Build only the open outer surface for downstream STEP workflows. */
export function reducerSurface(k: OcctKernel, p: TubeReducer): ShapeHandle {
  return skin(k, p, 0, false);
}

/** Build a concentric reducer with a constant radial wall along +Z. */
export function tubeLoft(k: OcctKernel, p: TubeReducer): ShapeHandle {
  const outer = skin(k, p, 0, true);
  try {
    const bore = skin(k, p, p.wall, true);
    try {
      return k.cut(outer, bore);
    } finally {
      k.release(bore);
    }
  } finally {
    k.release(outer);
  }
}
