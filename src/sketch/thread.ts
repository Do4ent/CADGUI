export type HoleThread = {size: string; depth: number; hand: 'left' | 'right'};

export const metricThreads: readonly {size: string; pitch: number; drill: number}[] = [
  {size: 'M3', pitch: 0.5, drill: 2.5},
  {size: 'M4', pitch: 0.7, drill: 3.3},
  {size: 'M5', pitch: 0.8, drill: 4.2},
  {size: 'M6', pitch: 1, drill: 5},
  {size: 'M8', pitch: 1.25, drill: 6.8},
  {size: 'M10', pitch: 1.5, drill: 8.5},
  {size: 'M12', pitch: 1.75, drill: 10.2},
];

export function threadLabel(t: HoleThread): string {
  const metric = metricThreads.find(item => item.size === t.size);
  return `${t.size}${metric ? `×${metric.pitch}` : ''}${t.hand === 'left' ? ' LH' : ''} · ${t.depth} мм`;
}
