// Alert utilities: WebAudio beep, desktop notifications, and title flashing.

export interface DesktopNotificationOptions {
  tag?: string;
  requireInteraction?: boolean;
  onClick?: () => void;
}

let audioContext: AudioContext | null = null;

type AudioContextCtor = typeof AudioContext;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const windowWithWebkit = window as Window & { webkitAudioContext?: AudioContextCtor };
  const Ctor = window.AudioContext ?? windowWithWebkit.webkitAudioContext;
  if (!Ctor) return null;
  if (!audioContext) {
    try {
      audioContext = new Ctor();
    } catch {
      return null;
    }
  }
  return audioContext;
}

export function playAlertBeep(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
      return;
    }
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const tones: [number, number][] = [
      [880, 0],
      [660, 0.14],
    ];
    for (const [frequency, offset] of tones) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(frequency, now + offset);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.15, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.13);
    }
  } catch {
    // Audio unavailable — silently skip the beep.
  }
}

export function canDesktopNotify(): boolean {
  return typeof Notification !== 'undefined' && Notification.permission === 'granted';
}

export function showDesktopNotification(
  title: string,
  body: string,
  opts: DesktopNotificationOptions = {},
): Notification | null {
  try {
    if (!canDesktopNotify()) return null;
    const notification = new Notification(title, {
      body,
      tag: opts.tag,
      requireInteraction: opts.requireInteraction,
    });
    notification.onclick = () => {
      try {
        opts.onClick?.();
        window.focus();
        notification.close();
      } catch {
        // Focus/close failures are non-fatal.
      }
    };
    return notification;
  } catch {
    return null;
  }
}

let flashTimer: number | null = null;
let flashTimeout: number | null = null;
let flashOriginalTitle: string | null = null;
let flashMessage = '';
let flashOn = false;
let flashVisibilityHandler: (() => void) | null = null;

function clearTitleFlash(restore: boolean): void {
  if (flashTimer !== null) {
    window.clearInterval(flashTimer);
    flashTimer = null;
  }
  if (flashTimeout !== null) {
    window.clearTimeout(flashTimeout);
    flashTimeout = null;
  }
  if (flashVisibilityHandler) {
    document.removeEventListener('visibilitychange', flashVisibilityHandler);
    flashVisibilityHandler = null;
  }
  if (restore && flashOriginalTitle !== null) {
    document.title = flashOriginalTitle;
  }
  flashOriginalTitle = null;
  flashMessage = '';
  flashOn = false;
}

export function stopTitleFlash(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  clearTitleFlash(true);
}

export function startTitleFlash(message: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (!message) return;
  clearTitleFlash(true);
  const original = document.title;
  flashOriginalTitle = original;
  flashMessage = message;
  flashOn = false;
  flashTimer = window.setInterval(() => {
    if (!document.hidden) return;
    flashOn = !flashOn;
    document.title = flashOn ? flashMessage : original;
  }, 1000);
  flashTimeout = window.setTimeout(() => {
    stopTitleFlash();
  }, 20000);
  flashVisibilityHandler = () => {
    if (!document.hidden) stopTitleFlash();
  };
  document.addEventListener('visibilitychange', flashVisibilityHandler);
}
