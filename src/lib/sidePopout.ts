// Presence tracking for the global singleton side-chat popout window.
// The popout window heartbeats to localStorage; the main dashboard hides
// its embedded side panel while the popout is alive.

import { useEffect, useState } from 'react';

const KEY = 'seven.sidePopout.v1';
const ALIVE_MS = 6000;
const HEARTBEAT_MS = 2000;

export interface SidePopoutState {
  sessionId: string;
  ts: number;
}

export function readSidePopout(): SidePopoutState | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SidePopoutState>;
    if (typeof parsed.sessionId !== 'string' || typeof parsed.ts !== 'number') return null;
    return { sessionId: parsed.sessionId, ts: parsed.ts };
  } catch {
    return null;
  }
}

export function isSidePopoutAlive(state: SidePopoutState | null = readSidePopout()): boolean {
  return !!state && Date.now() - state.ts < ALIVE_MS;
}

/** Mark this window as the side-chat popout; returns a release cleanup. */
export function claimSidePopout(sessionId: string): () => void {
  const write = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ sessionId, ts: Date.now() }));
    } catch {
      // storage unavailable — no presence tracking
    }
  };
  write();
  const timer = window.setInterval(write, HEARTBEAT_MS);
  const cleanup = () => {
    window.clearInterval(timer);
    try {
      const current = readSidePopout();
      if (current?.sessionId === sessionId) localStorage.removeItem(KEY);
    } catch {
      // ignore
    }
  };
  window.addEventListener('beforeunload', cleanup);
  return () => {
    window.removeEventListener('beforeunload', cleanup);
    cleanup();
  };
}

export function useSidePopout(): SidePopoutState | null {
  const [state, setState] = useState<SidePopoutState | null>(() => {
    const current = readSidePopout();
    return isSidePopoutAlive(current) ? current : null;
  });
  useEffect(() => {
    function refresh() {
      const current = readSidePopout();
      setState((prev) => {
        const next = isSidePopoutAlive(current) ? current : null;
        if (prev?.sessionId === next?.sessionId && prev?.ts === next?.ts) return prev;
        return next;
      });
    }
    function onStorage(event: StorageEvent) {
      if (event.key === KEY) refresh();
    }
    const timer = window.setInterval(refresh, 2000);
    window.addEventListener('storage', onStorage);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  return state;
}
