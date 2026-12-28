// Recursive binary-split layout renderer.
// direction: 'horizontal' = side-by-side (left/right), 'vertical' = stacked.
// Dragging writes grid templates directly to the DOM (rAF-throttled) and only
// commits the ratio to the store on pointerup, so React does not re-render
// the whole tree at pointer-move frequency.

import { useRef, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';

import { useLanguage } from '../../lib/LanguageContext';
import { findLeaf, type PaneLeaf, type PaneNode, type PaneSplit } from '../../store/paneLayoutStore';

interface SplitContainerProps {
  node: PaneNode;
  renderLeaf: (leaf: PaneLeaf) => ReactNode;
  fullscreenPaneId: string | null;
  onRatioChange: (splitId: string, ratio: number) => void;
}

export function SplitContainer({ node, renderLeaf, fullscreenPaneId, onRatioChange }: SplitContainerProps) {
  const fullscreenLeaf = fullscreenPaneId ? findLeaf(node, fullscreenPaneId) : null;

  return (
    <div className="relative h-full w-full">
      <div className={fullscreenLeaf ? 'invisible h-full w-full' : 'h-full w-full'}>
        <SplitNode node={node} renderLeaf={renderLeaf} onRatioChange={onRatioChange} />
      </div>
      {fullscreenLeaf && (
        <div className="absolute inset-0 z-10 bg-neutral-950">
          {renderLeaf(fullscreenLeaf)}
        </div>
      )}
    </div>
  );
}

function SplitNode({
  node,
  renderLeaf,
  onRatioChange,
}: {
  node: PaneNode;
  renderLeaf: (leaf: PaneLeaf) => ReactNode;
  onRatioChange: (splitId: string, ratio: number) => void;
}) {
  if (node.type === 'leaf') {
    return <div className="h-full w-full overflow-hidden">{renderLeaf(node)}</div>;
  }
  return <SplitPair split={node} renderLeaf={renderLeaf} onRatioChange={onRatioChange} />;
}

function SplitPair({
  split,
  renderLeaf,
  onRatioChange,
}: {
  split: PaneSplit;
  renderLeaf: (leaf: PaneLeaf) => ReactNode;
  onRatioChange: (splitId: string, ratio: number) => void;
}) {
  const { t } = useLanguage();
  const containerRef = useRef<HTMLDivElement>(null);
  const horizontal = split.direction === 'horizontal';

  function startDrag(event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const total = horizontal ? rect.width : rect.height;
    if (total <= 0) return;
    let raf = 0;
    let latestRatio = split.ratio;

    function ratioFromPointer(e: PointerEvent): number {
      const pos = horizontal ? e.clientX - rect.left : e.clientY - rect.top;
      return Math.min(0.85, Math.max(0.15, pos / total));
    }

    function onMove(e: PointerEvent) {
      latestRatio = ratioFromPointer(e);
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (horizontal) {
          container!.style.gridTemplateColumns = `${latestRatio}fr 6px ${1 - latestRatio}fr`;
        } else {
          container!.style.gridTemplateRows = `${latestRatio}fr 6px ${1 - latestRatio}fr`;
        }
      });
    }

    function onUp(e: PointerEvent) {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      onRatioChange(split.id, ratioFromPointer(e));
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  const style: CSSProperties = horizontal
    ? { gridTemplateColumns: `${split.ratio}fr 6px ${1 - split.ratio}fr` }
    : { gridTemplateRows: `${split.ratio}fr 6px ${1 - split.ratio}fr` };

  return (
    <div
      ref={containerRef}
      className="grid h-full w-full"
      style={style}
    >
      <div className="h-full w-full overflow-hidden">
        <SplitNode node={split.first} renderLeaf={renderLeaf} onRatioChange={onRatioChange} />
      </div>
      <div
        role="separator"
        aria-orientation={horizontal ? 'vertical' : 'horizontal'}
        aria-label={horizontal ? t('split.resizeH') : t('split.resizeV')}
        onPointerDown={startDrag}
        className={
          horizontal
            ? 'h-full w-full cursor-col-resize bg-neutral-800 hover:bg-neutral-600'
            : 'h-full w-full cursor-row-resize bg-neutral-800 hover:bg-neutral-600'
        }
      />
      <div className="h-full w-full overflow-hidden">
        <SplitNode node={split.second} renderLeaf={renderLeaf} onRatioChange={onRatioChange} />
      </div>
    </div>
  );
}
