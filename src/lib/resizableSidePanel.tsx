// Resizable side panel with a persisted width and a 1px drag handle.
import {
  useCallback,
  useEffect,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type ReactNode,
} from 'react';

export const SIDE_PANEL_MIN_WIDTH = 260;
export const SIDE_PANEL_MAX_WIDTH = 720;

export function usePersistedWidth(
  storageKey: string,
  initial: number,
  min = SIDE_PANEL_MIN_WIDTH,
  max = SIDE_PANEL_MAX_WIDTH,
): { width: number; setWidth: (w: number) => void; reset: () => void } {
  const clamp = useCallback(
    (value: number) => Math.min(max, Math.max(min, Math.round(value))),
    [min, max],
  );

  const readStored = useCallback((): number => {
    try {
      const raw = globalThis.localStorage?.getItem(storageKey);
      if (raw !== null && raw !== undefined && raw !== '') {
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) return clamp(parsed);
      }
    } catch {
      // storage unavailable — fall back to the initial width
    }
    return clamp(initial);
  }, [storageKey, initial, clamp]);

  const [width, setWidthState] = useState<number>(readStored);

  useEffect(() => {
    setWidthState(readStored());
  }, [readStored]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    function onStorage(event: StorageEvent) {
      if (event.key !== storageKey) return;
      setWidthState(readStored());
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [storageKey, readStored]);

  const setWidth = useCallback(
    (next: number) => {
      const clamped = clamp(next);
      setWidthState(clamped);
      try {
        globalThis.localStorage?.setItem(storageKey, String(clamped));
      } catch {
        // storage unavailable — width lives for this window only
      }
    },
    [storageKey, clamp],
  );

  const reset = useCallback(() => {
    const value = clamp(initial);
    setWidthState(value);
    try {
      globalThis.localStorage?.removeItem(storageKey);
    } catch {
      // ignore
    }
  }, [storageKey, initial, clamp]);

  return { width, setWidth, reset };
}

export interface ResizableSidePanelProps {
  width: number;
  onWidthChange: (w: number) => void;
  onReset?: () => void;
  minWidth?: number;
  maxWidth?: number;
  storageKey?: string;
  ariaLabel?: string;
  header?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function ResizableSidePanel({
  width,
  onWidthChange,
  onReset,
  minWidth = SIDE_PANEL_MIN_WIDTH,
  maxWidth = SIDE_PANEL_MAX_WIDTH,
  storageKey,
  ariaLabel,
  header,
  children,
  className = '',
}: ResizableSidePanelProps): ReactElement {
  useEffect(() => {
    if (!storageKey) return;
    try {
      globalThis.localStorage?.setItem(storageKey, String(Math.round(width)));
    } catch {
      // ignore
    }
  }, [storageKey, width]);

  useEffect(() => {
    if (!storageKey || typeof window === 'undefined') return;
    function onStorage(event: StorageEvent) {
      if (event.key !== storageKey) return;
      const parsed = Number(event.newValue);
      if (!Number.isFinite(parsed)) return;
      onWidthChange(Math.min(maxWidth, Math.max(minWidth, Math.round(parsed))));
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [storageKey, minWidth, maxWidth, onWidthChange]);

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget;
    const startX = event.clientX;
    const startWidth = width;
    const pointerId = event.pointerId;
    try {
      handle.setPointerCapture(pointerId);
    } catch {
      // ignore if capture is unavailable
    }

    function clampWidth(value: number): number {
      return Math.min(maxWidth, Math.max(minWidth, Math.round(value)));
    }

    function onMove(e: PointerEvent) {
      onWidthChange(clampWidth(startWidth + (startX - e.clientX)));
    }

    function cleanup() {
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
      try {
        if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
      } catch {
        // ignore
      }
    }

    function onUp() {
      cleanup();
    }

    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  }

  return (
    <div className="flex min-h-0 min-w-0">
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={ariaLabel}
        title={ariaLabel}
        data-testid="side-resizer"
        onPointerDown={handlePointerDown}
        onDoubleClick={() => onReset?.()}
        className="w-px shrink-0 cursor-col-resize bg-neutral-800 bg-clip-content px-[3px] hover:bg-neutral-600"
      />
      <div
        style={{ width }}
        className={`flex min-h-0 shrink-0 flex-col ${className}`}
      >
        {header && <div className="shrink-0">{header}</div>}
        {children}
      </div>
    </div>
  );
}
