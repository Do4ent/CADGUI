import {BufferGeometry, Float32BufferAttribute} from 'three';

/** Closed annular mesh on the local Y axis. Separate cap vertices preserve crisp rims. */
export function createPipeGeometry(outerRadius: number, innerRadius: number, length: number): BufferGeometry {
  const segments = 32;
  const half = length / 2;
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  const surface = (
    radii: [number, number],
    heights: [number, number],
    facing: 'outer' | 'inner' | 'bottom' | 'top',
  ) => {
    const start = positions.length / 3;
    const radial = facing === 'outer' ? 1 : facing === 'inner' ? -1 : 0;
    const vertical = facing === 'top' ? 1 : facing === 'bottom' ? -1 : 0;
    for (let segment = 0; segment < segments; segment++) {
      const angle = 2 * Math.PI * segment / segments;
      const x = Math.cos(angle);
      const z = Math.sin(angle);
      for (let row = 0; row < 2; row++) {
        positions.push(radii[row] * x, heights[row], radii[row] * z);
        normals.push(radial * x, vertical, radial * z);
      }
    }
    for (let segment = 0; segment < segments; segment++) {
      const a = start + 2 * segment;
      const c = start + 2 * ((segment + 1) % segments);
      if (facing === 'outer' || facing === 'bottom') {
        indices.push(a, a + 1, c, a + 1, c + 1, c);
      } else {
        indices.push(a, c, a + 1, a + 1, c, c + 1);
      }
    }
  };

  surface([outerRadius, outerRadius], [-half, half], 'outer');
  surface([innerRadius, innerRadius], [-half, half], 'inner');
  surface([innerRadius, outerRadius], [-half, -half], 'bottom');
  surface([innerRadius, outerRadius], [half, half], 'top');

  return new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(positions, 3))
    .setAttribute('normal', new Float32BufferAttribute(normals, 3))
    .setIndex(indices);
}
