// Pointer long-press helper for session cards: fires after holding still for
// the delay, cancels on movement / release / leave so scrolling stays usable.

import { useCallback, useEffect, useRef } from 'react';
import type { MouseEvent, PointerEvent } from 'react';

interface UseLongPressOptions {
  delayMs?: number;
  moveTolerancePx?: number;
  ignoreInteractive?: boolean;
}

export function useLongPress(
  onLongPress: () => void,
  { delayMs = 650, moveTolerancePx = 10, ignoreInteractive = false }: UseLongPressOptions = {},
) {
  const timerRef = useRef<number | undefined>(undefined);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const longPressRef = useRef(false);
  const suppressClickRef = useRef(false);
  const suppressTimerRef = useRef<number | undefined>(undefined);
  const callbackRef = useRef(onLongPress);

  useEffect(() => {
    callbackRef.current = onLongPress;
  }, [onLongPress]);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== undefined) {
      window.clearTimeout(timerRef.current);
      timerRef.current = undefined;
    }
    startRef.current = null;
  }, []);

  useEffect(
    () => () => {
      clearTimer();
      if (suppressTimerRef.current !== undefined) window.clearTimeout(suppressTimerRef.current);
    },
    [clearTimer],
  );

  const onPointerDown = useCallback(
    (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (
        ignoreInteractive &&
        event.target instanceof Element &&
        event.target.closest('button, input, textarea, select, a')
      ) {
        return;
      }
      clearTimer();
      longPressRef.current = false;
      startRef.current = { x: event.clientX, y: event.clientY };
      timerRef.current = window.setTimeout(() => {
        timerRef.current = undefined;
        startRef.current = null;
        longPressRef.current = true;
        callbackRef.current();
      }, delayMs);
    },
    [clearTimer, delayMs, ignoreInteractive],
  );

  const onPointerMove = useCallback(
    (event: PointerEvent) => {
      const start = startRef.current;
      if (!start) return;
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > moveTolerancePx) {
        clearTimer();
      }
    },
    [clearTimer, moveTolerancePx],
  );

  const finishPointer = useCallback(() => {
    const fired = longPressRef.current;
    clearTimer();
    if (fired) {
      suppressClickRef.current = true;
      if (suppressTimerRef.current !== undefined) window.clearTimeout(suppressTimerRef.current);
      suppressTimerRef.current = window.setTimeout(() => {
        suppressClickRef.current = false;
        longPressRef.current = false;
        suppressTimerRef.current = undefined;
      }, 350);
    } else {
      longPressRef.current = false;
    }
  }, [clearTimer]);

  const onClickCapture = useCallback((event: MouseEvent) => {
    if (longPressRef.current || suppressClickRef.current) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, []);

  const onContextMenu = useCallback((event: MouseEvent) => {
    if (longPressRef.current || suppressClickRef.current) event.preventDefault();
  }, []);

  return {
    longPressProps: {
      onPointerDown,
      onPointerMove,
      onPointerUp: finishPointer,
      onPointerCancel: finishPointer,
      onPointerLeave: finishPointer,
      onClickCapture,
      onContextMenu,
    },
    cancelLongPress: clearTimer,
  };
}
