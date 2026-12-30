import {stripRoute, type StripParameters} from './sheetStrip';
import {inspectRoute} from './tubeRouteGeometry';

/** Check the formed cross-section even when creating or editing a flat blank. */
export function checkStripClearance(p: StripParameters): void {
  // The planar route's rectangular and annular footprints describe the
  // strip cross-section when the path follows the geometric mid-thickness.
  const {conflict} = inspectRoute(stripRoute(p));
  if (conflict) {
    const [a, b] = conflict;
    throw Error(`Самопересечение листовой полосы на участках ${a + 1} и ${b + 1}`);
  }
}
