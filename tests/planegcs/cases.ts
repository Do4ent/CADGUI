import type { Sketch } from '../../src/sketch/types';

function sketch(
  name: string,
  points: Sketch['points'],
  constraints: Sketch['constraints'],
): Sketch {
  return { id: name, name, plane: 'XY', origin: [0, 0, 0], closed: false, points, constraints };
}

function angleSketch(name: string, degrees: 60 | -60): Sketch {
  return sketch(name, [
    { id: 'a', x: 0, y: 0 },
    { id: 'b', x: 4, y: 0 },
    { id: 'd', x: 2, y: Math.sign(degrees) * 3 },
  ], [
    { id: 'anchor-a', kind: 'fixed', pointId: 'a', x: 0, y: 0 },
    { id: 'anchor-b', kind: 'fixed', pointId: 'b', x: 4, y: 0 },
    { id: 'angle', kind: 'angle', a: 'a', b: 'b', c: 'a', d: 'd', value: degrees },
    { id: 'arm-length', kind: 'distance', a: 'a', b: 'd', value: 4 },
  ]);
}

function widthSketch(name: string, secondWidth: number): Sketch {
  return sketch(name, [
    { id: 'a', x: 0, y: 0 },
    { id: 'b', x: 5, y: 2 },
  ], [
    { id: 'anchor', kind: 'fixed', pointId: 'a', x: 0, y: 0 },
    { id: 'width-a', kind: 'dx', a: 'a', b: 'b', value: 6 },
    { id: 'width-b', kind: 'dx', a: 'a', b: 'b', value: secondWidth },
  ]);
}

const signed = sketch('signed', [
  { id: 'a', x: 1, y: 2 },
  { id: 'b', x: -2, y: 1 },
], [
  { id: 'anchor', kind: 'fixed', pointId: 'a', x: 1, y: 2 },
  { id: 'signed-x', kind: 'dx', a: 'a', b: 'b', value: -4 },
  { id: 'signed-y', kind: 'dy', a: 'a', b: 'b', value: -3 },
]);

const tangentPoints = [
  { id: 'center', x: 0, y: 0 },
  { id: 'start', x: 0, y: -5 },
  { id: 'point', x: 5, y: 0 },
  { id: 'other', x: 5.25, y: 4 },
];

const tangent: Sketch = {
  ...sketch('tangent', tangentPoints, [
    { id: 'anchor-center', kind: 'fixed', pointId: 'center', x: 0, y: 0 },
    { id: 'anchor-start', kind: 'fixed', pointId: 'start', x: 0, y: -5 },
    { id: 'anchor-point', kind: 'fixed', pointId: 'point', x: 5, y: 0 },
    { id: 'tangent', kind: 'tangent', center: 'center', point: 'point', other: 'other' },
  ]),
  // BendCore validates tangency against the adjacent arc and line.
  geometry: {
    kind: 'mixed',
    segments: [
      { id: 'arc', kind: 'arc', center: 'center', start: 'start', end: 'point', ccw: true },
      { id: 'line', kind: 'line', start: 'point', end: 'other' },
    ],
  },
};

export const cases: { name: string; sketch: Sketch }[] = [
  signed,
  angleSketch('angle-positive', 60),
  angleSketch('angle-negative', -60),
  tangent,
  widthSketch('redundant', 6),
  widthSketch('conflict', 8),
].map((fixture) => ({ name: fixture.name, sketch: fixture }));
