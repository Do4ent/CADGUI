import type {KernelBodyResult} from '../kernel/types';
import {suppressedOutputIds} from '../sketch/suppressionValidation';
import {resolveAssemblyHierarchy} from './assemblyHierarchy';
import {assessPatternOverlap} from './assemblyPattern';
import type {CadDocument} from './documentModel';
import type {PatternPair} from './patternInterference';

function pairCount(count: number) {
  return count < 2 ? 0 : count * (count - 1) / 2;
}

export function activeInterferenceInstances(doc: CadDocument) {
  const suppressed = suppressedOutputIds(doc.sketchModel);
  return (doc.assemblyInstances ?? []).filter(instance => !suppressed.has(instance.sourceBodyId));
}

export function assemblySolids(doc: CadDocument) {
  const active = activeInterferenceInstances(doc);
  const bodies = new Map(doc.exactModel.bodies.map(body => [body.id, body]));
  const solids = active.filter(instance => {
    const body = bodies.get(instance.sourceBodyId);
    return body && !body.surface;
  });
  return {active, bodies, solids};
}

/** Plan exact checks for every solid pair whose world bounds overlap or are unavailable. */
export function planAssemblyInterference(doc: CadDocument, bounds: ReadonlyMap<string, KernelBodyResult['bounds']>) {
  const {world} = resolveAssemblyHierarchy(doc.assemblyInstances ?? [], doc.assemblyGroups ?? [], doc.assemblyFixedMates ?? []);
  const {active, bodies, solids} = assemblySolids(doc);
  const total = pairCount(active.length);
  const skipped = total - pairCount(solids.length);
  const pairs: PatternPair[] = [];
  assessPatternOverlap(solids, 0, world, bounds, (a, b) => pairs.push([a, b]), {
    overlapToleranceMm: 0,
    includeUnchecked: true,
  });
  return {pairs, world, bodies, total, skipped};
}
