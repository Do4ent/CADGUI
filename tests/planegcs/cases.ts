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

const equalLength = sketch('equal-length', [
  { id: 'a', x: 0, y: 0 },
  { id: 'b', x: 3, y: 4 },
  { id: 'c', x: 8, y: 0 },
  { id: 'd', x: 12, y: 1 },
], [
  { id: 'anchor-a', kind: 'fixed', pointId: 'a', x: 0, y: 0 },
  { id: 'anchor-b', kind: 'fixed', pointId: 'b', x: 3, y: 4 },
  { id: 'anchor-c', kind: 'fixed', pointId: 'c', x: 8, y: 0 },
  { id: 'level', kind: 'horizontal', a: 'c', b: 'd' },
  { id: 'equal', kind: 'equal-length', a: 'a', b: 'b', c: 'c', d: 'd' },
]);

const movableArc: Sketch = {
  ...sketch('movable-arc', [
    { id: 'center', x: 0, y: 0 },
    { id: 'start', x: 0, y: -5 },
    { id: 'end', x: 5, y: 0 },
  ], [
    { id: 'anchor-center', kind: 'fixed', pointId: 'center', x: 0, y: 0 },
    { id: 'start-axis', kind: 'vertical', a: 'center', b: 'start' },
    { id: 'start-offset', kind: 'dy', a: 'center', b: 'start', value: -6 },
    { id: 'end-axis', kind: 'horizontal', a: 'center', b: 'end' },
  ]),
  // The signed offset moves the start, and implicit radius equality moves the end.
  geometry: {
    kind: 'mixed',
    segments: [{ id: 'arc', kind: 'arc', center: 'center', start: 'start', end: 'end', ccw: true }],
  },
};

const distanceConflict = sketch('distance-conflict', [
  { id: 'a', x: 0, y: 0 },
  { id: 'b', x: 5, y: 0 },
], [
  { id: 'anchor', kind: 'fixed', pointId: 'a', x: 0, y: 0 },
  { id: 'length-a', kind: 'distance', a: 'a', b: 'b', value: 5 },
  { id: 'length-b', kind: 'distance', a: 'b', b: 'a', value: 7 },
]);

export const cases: { name: string; sketch: Sketch }[] = [
  signed,
  angleSketch('angle-positive', 60),
  angleSketch('angle-negative', -60),
  tangent,
  widthSketch('redundant', 6),
  widthSketch('conflict', 8),
  equalLength,
  movableArc,
  distanceConflict,
].map((fixture) => ({ name: fixture.name, sketch: fixture }));
