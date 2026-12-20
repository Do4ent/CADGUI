import {useCallback,useEffect,useImperativeHandle,type ComponentPropsWithRef,type ReactNode,type Ref,type RefObject} from 'react';
import {defaultRangeExtractor,useVirtualizer,type Range} from '@tanstack/react-virtual';
import './virtual-feature-history.css';

export const VIRTUAL_HISTORY_THRESHOLD = 200;
const ROW_HEIGHT = 44;
const VIEWPORT_HEIGHT = 360;

interface VirtualFeatureHistoryProps {
 count: number;
 focusedIndex: number;
 treeRef: RefObject<HTMLDivElement>;
 scrollRef: Ref<(index: number) => void>;
 treeProps: ComponentPropsWithRef<'div'>;
 renderRow: (index: number) => ReactNode;
}

export function VirtualFeatureHistory({
 count, focusedIndex, treeRef, scrollRef, treeProps, renderRow,
}: VirtualFeatureHistoryProps) {
 const rangeExtractor = useCallback((range: Range) => {
  const indices = defaultRangeExtractor(range);
  // aria-activedescendant must reference a mounted row even after pointer scrolling.
  if (focusedIndex >= 0 && !indices.includes(focusedIndex)) {
   indices.push(focusedIndex);
   indices.sort((a, b) => a - b);
  }
  return indices;
 }, [focusedIndex]);
 const virtualizer = useVirtualizer({
  count,
  getScrollElement: () => treeRef.current,
  initialRect: {height: VIEWPORT_HEIGHT, width: 0},
  estimateSize: () => ROW_HEIGHT,
  overscan: 6,
  rangeExtractor,
 });

 useImperativeHandle(scrollRef, () => index => virtualizer.scrollToIndex(index));
 useEffect(() => {
  if (focusedIndex >= 0) virtualizer.scrollToIndex(focusedIndex);
 }, [focusedIndex, virtualizer]);

 return <div {...treeProps} ref={treeRef} data-history-virtualized="" style={{maxHeight: VIEWPORT_HEIGHT}}>
  <div role="presentation" className="feature-history-virtual-space" style={{height: virtualizer.getTotalSize()}}>
   {virtualizer.getVirtualItems().map(item => (
    <div key={item.key} role="presentation" className="feature-history-virtual-row" style={{top: item.start, height: item.size}}>
     {renderRow(item.index)}
    </div>
   ))}
  </div>
 </div>;
}
