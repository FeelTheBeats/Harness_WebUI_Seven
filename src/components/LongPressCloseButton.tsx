// Card close button that only fires on long-press (~600ms hold), so a
// stray single click can never close a session by accident. The click
// that ends a long-press is swallowed.
import { useRef, useState } from 'react';

const LONG_PRESS_MS = 600;

export function LongPressCloseButton({
  onLongPress,
  title,
  className = '',
  testId,
}: {
  onLongPress: () => void;
  title: string;
  className?: string;
  testId?: string;
}) {
  const [pressing, setPressing] = useState(false);
  const timerRef = useRef<number | null>(null);
  const firedRef = useRef(false);

  function clearTimer() {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }

  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={title}
      title={title}
      className={`${className} ${pressing ? 'scale-125 text-red-400' : ''}`}
      onPointerDown={() => {
        firedRef.current = false;
        setPressing(true);
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          firedRef.current = true;
          setPressing(false);
          onLongPress();
        }, LONG_PRESS_MS);
      }}
      onPointerUp={() => {
        clearTimer();
        setPressing(false);
      }}
      onPointerLeave={() => {
        clearTimer();
        setPressing(false);
      }}
      onPointerCancel={() => {
        clearTimer();
        setPressing(false);
      }}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        if (firedRef.current) {
          firedRef.current = false;
          e.preventDefault();
        }
      }}
    >
      ✕
    </button>
  );
}
