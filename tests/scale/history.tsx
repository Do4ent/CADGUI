import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {FeatureHistoryTree} from '../../src/sketch/FeatureHistoryTree';
import type {FeatureHistory} from '../../src/sketch/featureHistory';

// Exercise the real component without raising any stored-document limits.
const history:FeatureHistory = {
  nodes: Array.from({length: 10000}, (_, i) => ({
    id: 'body:' + i, sourceId: String(i), kind: 'body', status: 'ready',
    label: i === 7123 ? 'Zinc bracket' : 'Деталь ' + (i + 1),
    upstream: i === 9999 ? ['body:0'] : [],
    downstream: i === 0 ? ['body:9999'] : [],
  })),
  diagnostics: [],
};
function Fixture() {
  const [selectedId, select] = useState<string>();
  return <FeatureHistoryTree history={history} selectedId={selectedId} onSelect={select}/>;
}
performance.mark('mount');
createRoot(document.getElementById('root')!).render(<Fixture/>);
