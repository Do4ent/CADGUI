import type {FeatureHistoryNode} from './featureHistory';

interface HistoryIndex {
 nodes: FeatureHistoryNode[];
 indexById: Map<string, number>;
 labels: string[];
}

export function indexFeatureHistory(source: readonly FeatureHistoryNode[]): HistoryIndex {
 const nodes: FeatureHistoryNode[] = [];
 const indexById = new Map<string, number>();
 const labels: string[] = [];
 for (const node of source) {
  if (indexById.has(node.id)) continue;
  indexById.set(node.id, nodes.length);
  nodes.push(node);
  labels.push(node.label.trim().toLocaleLowerCase());
 }
 return {nodes, indexById, labels};
}

export interface HistoryTypeahead {
 text: string;
 time: number;
}

export function findHistoryTypeaheadMatch(
 labels: readonly string[],
 index: number,
 key: string,
 time: number,
 previous: HistoryTypeahead,
): {match: number; state: HistoryTypeahead} {
 const letter = key.toLocaleLowerCase();
 const prefix = time - previous.time < 500 ? previous.text : '';
 const text = prefix === letter ? letter : prefix + letter;
 const first = text === letter ? index + 1 : index;

 for (let offset = 0; offset < labels.length; offset++) {
  const match = (first + offset) % labels.length;
  if (labels[match].startsWith(text)) return {match, state: {text, time}};
 }
 return {match: -1, state: {text, time}};
}
