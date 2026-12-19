import {GcsWrapper, init_planegcs_module, SolveStatus} from '@salusoft89/planegcs';
import wasmUrl from '@salusoft89/planegcs/dist/planegcs_dist/planegcs.wasm?url';
import {createDocument, parseDocument, serializeDocument} from '../../src/documents/documentModel';
import {dimensionConflicts} from '../../src/sketch/dimensionConflicts';
import {linearDiagnostics} from '../../src/sketch/linearDiagnostics';
import {solveSketch} from '../../src/sketch/model';
import type {Sketch} from '../../src/sketch/types';
import {toPrimitives} from './adapter';
import type {cases} from './cases';

function solve(w: GcsWrapper, sketch: Sketch) {
  w.push_primitives_and_params(toPrimitives(sketch));
  const status = w.solve();
  const conflicts = w.get_gcs_conflicting_constraints();
  const accepted = !conflicts.length && (status === SolveStatus.Success || status === SolveStatus.Converged);
  if (accepted) w.apply_solution();
  return {
    status, conflicts, dof: w.gcs.dof(),
    redundant: w.get_gcs_redundant_constraints(),
    partial: w.get_gcs_partially_redundant_constraints(),
    points: accepted ? sketch.points.map(({id}) => {
      const {x, y} = w.sketch_index.get_sketch_point(id);
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('Non-finite point ' + id);
      return {id, x, y};
    }) : null,
  };
}

self.onmessage = async ({data}: MessageEvent<typeof cases>) => {
  try {
    const module = await init_planegcs_module({locateFile: () => wasmUrl});
    const inputs = data.flatMap(({name, sketch}) => {
      const current = {name, sketch};
      // Inconsistent drafts cannot be committed to a native document.
      if (name === 'conflict' || name === 'distance-conflict') return [current];
      const document = createDocument(name);
      document.sketchModel.sketches.push(sketch);
      const reopened = parseDocument(serializeDocument(document));
      return [current, {name: name + '-reopened', sketch: reopened.sketchModel.sketches[0]}];
    });
    const results = inputs.map(({name, sketch}) => {
      const original = JSON.stringify(sketch);
      const bendcore = solveSketch(sketch);
      const w = new GcsWrapper(new module.GcsSystem(), module);
      try {
        const candidate = solve(w, sketch);
        if (JSON.stringify(sketch) !== original) throw new Error('Solver mutated ' + name);
        const diagnostics = linearDiagnostics(sketch);
        diagnostics.conflicts.push(...dimensionConflicts(sketch.constraints));
        return {name, sketch, bendcore, candidate, diagnostics};
      } finally {
        w.destroy_gcs_module();
      }
    });
    self.postMessage({results});
  } catch (error) {
    self.postMessage({error: String(error)});
  }
};
